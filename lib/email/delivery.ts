import nodemailer from 'nodemailer';
import { db } from '@/lib/db';
import { isValidSesRegion, sendViaSes, SEND_TIMEOUT_MS } from './ses';
import { isRetryableSendError } from '@/lib/deliverability/transient';
import { decryptSecret } from '@/lib/crypto/vault';
import { DEFAULT_FROM_EMAIL, DEFAULT_FROM_NAME } from '@/lib/config/app';

export interface SendEmailOptions {
  to: string;
  subject: string;
  html: string;
  text?: string;
  fromName?: string;
  fromEmail?: string;
  replyTo?: string;
  /** Recorded on the email log, so bounces and replies can be traced back. */
  origin?: string;
  originId?: string;
}

export interface SendEmailResult {
  ok: boolean;
  provider: string;
  messageId?: string;
  error?: string;
  /** HTTP status of the provider's reply, when there was one. */
  status?: number;
  /** Provider error type (SES), e.g. Throttling. */
  errorType?: string;
  /** True only when the provider throttled us or refused the connection: safe to try again. */
  retryable?: boolean;
  /** True when the email definitely did not go out: rejected by the provider, or it is not set up. */
  notSent?: boolean;
}

/** A failed provider reply, with the retry decision made in one place. */
function failure(provider: string, status: number, error: string, errorType?: string): SendEmailResult {
  return {
    ok: false,
    provider,
    error,
    status,
    errorType,
    retryable: isRetryableSendError({ status, type: errorType, message: error }),
    notSent: isRejection(status),
  };
}

const isRejection = (status: number | undefined) => status !== undefined && status >= 400 && status < 500;

/** Nothing was attempted because the provider is not set up. */
const unconfigured = (provider: string, error: string): SendEmailResult => ({ ok: false, provider, error, notSent: true });

export async function getEmailSettings() {
  let settings = await db.emailSetting.findUnique({
    where: { id: 'default' },
  });

  if (!settings) {
    settings = await db.emailSetting.create({
      data: {
        id: 'default',
        provider: 'SMTP',
        fromName: DEFAULT_FROM_NAME,
        fromEmail: DEFAULT_FROM_EMAIL,
        smtpHost: process.env.SMTP_HOST || 'smtp.hostinger.com',
        smtpPort: process.env.SMTP_PORT ? parseInt(process.env.SMTP_PORT, 10) : 587,
        smtpUser: process.env.SMTP_USER || '',
        smtpPass: process.env.SMTP_PASS || '',
        smtpSecure: false,
      },
    });
  }

  return {
    ...settings,
    resendApiKey: settings.resendApiKey ? decryptSecret(settings.resendApiKey) : settings.resendApiKey,
    resendWebhookSecret: settings.resendWebhookSecret ? decryptSecret(settings.resendWebhookSecret) : settings.resendWebhookSecret,
    brevoApiKey: settings.brevoApiKey ? decryptSecret(settings.brevoApiKey) : settings.brevoApiKey,
    sesSecretAccessKey: settings.sesSecretAccessKey ? decryptSecret(settings.sesSecretAccessKey) : settings.sesSecretAccessKey,
    smtpPass: settings.smtpPass ? decryptSecret(settings.smtpPass) : settings.smtpPass,
    sendgridApiKey: settings.sendgridApiKey ? decryptSecret(settings.sendgridApiKey) : settings.sendgridApiKey,
    turnstileSecret: settings.turnstileSecret ? decryptSecret(settings.turnstileSecret) : settings.turnstileSecret,
  };
}

export interface Envelope {
  to: string;
  subject: string;
  html: string;
  text?: string;
  fromName?: string | null;
  fromEmail?: string | null;
  replyTo?: string | null;
  /** Extra message headers, e.g. List-Unsubscribe. */
  headers?: Record<string, string>;
}

/**
 * The seam between outbound mail and the provider that carries it.
 * Production adapters are built from EmailSetting; tests pass an in-memory one.
 */
export interface Transport {
  provider: string;
  send(envelope: Envelope): Promise<SendEmailResult>;
}

type EmailSettings = Awaited<ReturnType<typeof getEmailSettings>>;

export function createTransport(settings: EmailSettings): Transport {
  const provider = settings.provider || 'SMTP';

  const resolveFrom = (envelope: Envelope) => {
    const fromName = envelope.fromName || settings.fromName || DEFAULT_FROM_NAME;
    const fromEmail = envelope.fromEmail || settings.fromEmail || DEFAULT_FROM_EMAIL;
    const replyTo = envelope.replyTo || settings.replyTo || undefined;
    return { fromName, fromEmail, formattedFrom: `"${fromName}" <${fromEmail}>`, replyTo };
  };

  const guard = (fn: (envelope: Envelope) => Promise<SendEmailResult>): Transport => ({
    provider,
    async send(envelope) {
      try {
        return await fn(envelope);
      } catch (error: any) {
        console.error('Email delivery error:', error);
        // Only a refused connection, or an SMTP 4xx reply, can say "throttled"; a timeout or other
        // thrown error may have been accepted and is never retried.
        const reply = typeof error.responseCode === 'number' && error.responseCode >= 400 && error.responseCode < 500;
        const retryable = isRetryableSendError({
          code: error.code ?? error.cause?.code,
          status: reply ? error.responseCode : undefined,
          message: reply ? error.message : undefined,
        });
        // Any SMTP error reply is a definite rejection; a silent failure is not.
        const notSent = typeof error.responseCode === 'number' && error.responseCode >= 400;
        return { ok: false, provider, error: error.message || 'Failed to send email', retryable, notSent };
      }
    },
  });

  switch (provider) {
    case 'RESEND':
      return guard(async (envelope) => {
        if (!settings.resendApiKey) {
          return unconfigured(provider, 'Resend API key is not configured in settings.');
        }
        const { formattedFrom, replyTo } = resolveFrom(envelope);
        const res = await fetch('https://api.resend.com/emails', {
          signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
          method: 'POST',
          headers: {
            Authorization: `Bearer ${settings.resendApiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: formattedFrom,
            to: [envelope.to],
            subject: envelope.subject,
            html: envelope.html,
            text: envelope.text,
            reply_to: replyTo,
            headers: envelope.headers,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) return failure(provider, res.status, data.message || 'Resend delivery failed');
        return { ok: true, provider, messageId: data.id };
      });

    case 'BREVO':
      return guard(async (envelope) => {
        if (!settings.brevoApiKey) {
          return unconfigured(provider, 'Brevo API key is not configured.');
        }
        const { fromName, fromEmail, replyTo } = resolveFrom(envelope);
        const res = await fetch('https://api.brevo.com/v3/smtp/email', {
          signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
          method: 'POST',
          headers: {
            'api-key': settings.brevoApiKey,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            sender: { name: fromName, email: fromEmail },
            to: [{ email: envelope.to }],
            subject: envelope.subject,
            htmlContent: envelope.html,
            textContent: envelope.text,
            replyTo: replyTo ? { email: replyTo } : undefined,
            headers: envelope.headers,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) return failure(provider, res.status, data.message || 'Brevo delivery failed');
        return { ok: true, provider, messageId: data.messageId };
      });

    case 'SENDGRID':
      return guard(async (envelope) => {
        if (!settings.sendgridApiKey) {
          return unconfigured(provider, 'SendGrid API key is not configured.');
        }
        const { fromName, fromEmail, replyTo } = resolveFrom(envelope);
        const res = await fetch('https://api.sendgrid.com/v3/mail/send', {
          signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
          method: 'POST',
          headers: {
            Authorization: `Bearer ${settings.sendgridApiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            personalizations: [{ to: [{ email: envelope.to }] }],
            from: { email: fromEmail, name: fromName },
            subject: envelope.subject,
            content: [
              { type: 'text/html', value: envelope.html },
              ...(envelope.text ? [{ type: 'text/plain', value: envelope.text }] : []),
            ],
            ...(replyTo ? { reply_to: { email: replyTo } } : {}),
            ...(envelope.headers ? { headers: envelope.headers } : {}),
          }),
        });
        if (!res.ok) {
          const errText = await res.text();
          return failure(provider, res.status, errText || 'SendGrid delivery failed');
        }
        return { ok: true, provider };
      });

    case 'SES':
      return guard(async (envelope) => {
        if (!settings.sesAccessKeyId || !settings.sesSecretAccessKey || !settings.sesRegion) {
          return unconfigured(provider, 'Amazon SES access key, secret key and region are not all configured.');
        }
        const { fromName, fromEmail, replyTo } = resolveFrom(envelope);
        const result = await sendViaSes(
          {
            accessKeyId: settings.sesAccessKeyId,
            secretAccessKey: settings.sesSecretAccessKey,
            region: settings.sesRegion,
            configurationSet: settings.sesConfigurationSet,
          },
          {
            fromName,
            fromEmail,
            to: envelope.to,
            subject: envelope.subject,
            html: envelope.html,
            text: envelope.text,
            replyTo,
            headers: envelope.headers,
          }
        );
        // An invalid region is refused before any request is made.
        const notSent = !result.ok && (!isValidSesRegion(settings.sesRegion) || isRejection(result.status));
        return { ...result, provider, notSent };
      });

    case 'SMTP':
    default: {
      // One transporter per Transport, so a broadcast loop reuses the connection.
      const transporter = settings.smtpHost
        ? nodemailer.createTransport({
            host: settings.smtpHost,
            port: settings.smtpPort || 587,
            secure: Boolean(settings.smtpSecure),
            auth:
              settings.smtpUser && settings.smtpPass
                ? { user: settings.smtpUser, pass: settings.smtpPass }
                : undefined,
            tls: {
              rejectUnauthorized: false,
            },
            // A silent server must not hold a send past the campaign lock; a timeout is final.
            connectionTimeout: SEND_TIMEOUT_MS,
            greetingTimeout: SEND_TIMEOUT_MS,
            socketTimeout: SEND_TIMEOUT_MS,
          })
        : null;

      return guard(async (envelope) => {
          if (!transporter) {
            return unconfigured('SMTP', 'SMTP host is not configured in settings.');
          }
          const { formattedFrom, replyTo } = resolveFrom(envelope);
          const info = await transporter.sendMail({
            from: formattedFrom,
            to: envelope.to,
            subject: envelope.subject,
            html: envelope.html,
            text: envelope.text,
            replyTo,
            headers: envelope.headers,
          });
          return { ok: true, provider: 'SMTP', messageId: info.messageId };
        });
    }
  }
}

export async function loadTransport(): Promise<Transport> {
  return createTransport(await getEmailSettings());
}

/**
 * One-off send with logging (used for the settings test email).
 * Subscriber-facing mail goes through lib/email/outbound.ts instead.
 */
export async function sendEmail(options: SendEmailOptions): Promise<SendEmailResult> {
  const transport = await loadTransport();
  const result = await transport.send(options);
  await recordEmailLog(options, result);
  return result;
}

async function recordEmailLog(options: SendEmailOptions, result: SendEmailResult) {
  try {
    await db.emailLog.create({
      data: {
        toEmail: options.to,
        subject: options.subject,
        status: result.ok ? 'SENT' : 'FAILED',
        error: result.error || null,
        messageId: result.messageId || null,
        origin: options.origin || null,
        originId: options.originId || null,
      },
    });
  } catch (e) {
    console.error('Failed to write email log:', e);
  }
}
