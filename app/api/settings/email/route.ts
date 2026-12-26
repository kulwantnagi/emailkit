import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getEmailSettings } from '@/lib/email/delivery';
import { route } from '@/lib/http/route';
import { leadsWebhookToken, webhookToken } from '@/lib/email/links';
import { encryptSecret } from '@/lib/crypto/vault';
import { APP_URL } from '@/lib/config/app';
import {
  SECRET_FIELDS,
  isProviderId,
  secretHint,
  toSettingsForm,
  validateSettings,
  type SavedSecrets,
} from '@/lib/email/settings';

type StoredSettings = Awaited<ReturnType<typeof getEmailSettings>>;

/** Read-only facts about this installation, shown on the Settings page. */
function systemInfo() {
  const appUrl = APP_URL;
  let token = '';
  let leadsToken = '';
  try {
    token = webhookToken();
    leadsToken = leadsWebhookToken();
  } catch {
    // no AUTH_SECRET: webhooks cannot be verified, so no address is offered
  }
  return {
    appUrl,
    scheduledJobsSecured: Boolean(process.env.CRON_SECRET),
    // How each provider is told to call us. Only Amazon needs the token inside the address.
    webhook: token
      ? {
          token,
          urls: {
            BREVO: `${appUrl}/api/webhooks/brevo`,
            SES: `${appUrl}/api/webhooks/ses?token=${token}`,
            RESEND: `${appUrl}/api/webhooks/resend`,
          },
        }
      : null,
    leadsWebhook: leadsToken
      ? {
          token: leadsToken,
          url: `${appUrl}/api/webhooks/leads?token=${leadsToken}`,
        }
      : null,
  };
}

function savedSecrets(settings: StoredSettings): SavedSecrets {
  const saved: SavedSecrets = {};
  for (const field of SECRET_FIELDS) {
    const hint = secretHint(settings[field]);
    if (hint !== undefined) saved[field] = hint;
  }
  return saved;
}

/** What the browser gets: everything except credentials, which are reduced to "saved, ends in …". */
function present(settings: StoredSettings) {
  const { smtpPass, sendgridApiKey, resendApiKey, resendWebhookSecret, brevoApiKey, sesSecretAccessKey, turnstileSecret, ...rest } = settings;
  return {
    success: true,
    data: { ...rest, resendApiKey: '', resendWebhookSecret: '', brevoApiKey: '', sesSecretAccessKey: '', turnstileSecret: '' },
    savedSecrets: savedSecrets(settings),
    // The saved provider may be one the app no longer offers (SMTP, SendGrid).
    providerSupported: isProviderId(settings.provider),
    system: systemInfo(),
  };
}

async function handleGET() {
  return NextResponse.json(present(await getEmailSettings()));
}

async function handlePOST(req: NextRequest) {
  const form = toSettingsForm(await req.json());
  const current = await getEmailSettings();

  const fieldErrors = validateSettings(form, savedSecrets(current));
  if (Object.keys(fieldErrors).length > 0) {
    return NextResponse.json(
      { success: false, error: 'Some settings need attention before they can be saved.', fieldErrors },
      { status: 400 }
    );
  }

  // Legacy SMTP and SendGrid columns are left exactly as they are.
  // A secret left blank keeps the saved value: the browser never has it to send back.
  const data = {
    provider: form.provider,
    fromName: form.fromName,
    fromEmail: form.fromEmail,
    replyTo: form.replyTo || null,
    resendApiKey: form.resendApiKey ? encryptSecret(form.resendApiKey) : undefined,
    resendWebhookSecret: form.resendWebhookSecret ? encryptSecret(form.resendWebhookSecret) : undefined,
    brevoApiKey: form.brevoApiKey ? encryptSecret(form.brevoApiKey) : undefined,
    sesAccessKeyId: form.sesAccessKeyId || null,
    sesSecretAccessKey: form.sesSecretAccessKey ? encryptSecret(form.sesSecretAccessKey) : undefined,
    sesRegion: form.sesRegion || null,
    sesConfigurationSet: form.sesConfigurationSet || null,
    companyName: form.companyName || null,
    companyAddress: form.companyAddress || null,
    trackOpens: form.trackOpens,
    trackClicks: form.trackClicks,
    sendBatchSize: form.sendBatchSize,
    cleanupEnabled: form.cleanupEnabled,
    cleanupIssues: form.cleanupIssues,
    cleanupDays: form.cleanupDays,
    optInTemplateId: form.optInTemplateId || null,
    optInSubject: form.optInSubject || null,
    optInHeading: form.optInHeading || null,
    optInMessage: form.optInMessage || null,
    optInButtonText: form.optInButtonText || null,
    turnstileSiteKey: form.turnstileSiteKey || null,
    turnstileSecret: form.turnstileSecret ? encryptSecret(form.turnstileSecret) : undefined,
  };

  const updated = await db.emailSetting.update({ where: { id: 'default' }, data });
  return NextResponse.json(present(updated));
}

export const GET = route('settings:manage', handleGET);
export const POST = route('settings:manage', handlePOST);
