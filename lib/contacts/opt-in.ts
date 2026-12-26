import { db } from '@/lib/db';
import { withBrandHeader } from '@/lib/brand/email';
import { contactIntake } from '@/lib/contacts/intake';
import { getSuppression, isHardSuppression, liftForOptIn } from '@/lib/contacts/suppression';
import { sendEmail, type SendEmailResult } from '@/lib/email/delivery';
import { signLink } from '@/lib/email/links';
import { APP_NAME } from '@/lib/config/app';

/**
 * Double opt-in: a form can hold a new signup as PENDING until the person clicks
 * the link in a confirmation email. Nothing else (tags, sequences, automations,
 * campaigns) touches a PENDING contact; it all happens when they confirm.
 */

const escapeHtml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function confirmationUrl(baseUrl: string, contactId: string): string {
  const url = new URL('/api/confirm', baseUrl);
  url.searchParams.set('c', contactId);
  url.searchParams.set('s', signLink('confirm', contactId));
  return url.toString();
}

export function renderOptInTemplate(
  template: string,
  vars: { senderName: string; firstName?: string | null; confirmUrl?: string }
): string {
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key) => {
    if (key === 'senderName') return vars.senderName;
    if (key === 'firstName') return vars.firstName || '';
    if (key === 'confirmUrl') return vars.confirmUrl || '';
    return '';
  });
}

export function confirmationEmailHtml(opts: {
  firstName?: string | null;
  confirmUrl: string;
  senderName: string;
  heading?: string | null;
  message?: string | null;
  buttonText?: string | null;
}): string {
  const sender = escapeHtml(opts.senderName);
  const link = escapeHtml(opts.confirmUrl);
  const heading = escapeHtml(opts.heading || 'Confirm your subscription');
  const buttonText = escapeHtml(opts.buttonText || 'Yes, subscribe me');

  let bodyHtml: string;
  if (opts.message) {
    bodyHtml = escapeHtml(opts.message)
      .split(/\n\s*\n/)
      .map((p) => `<p style="font-size: 15px; line-height: 1.6; margin: 0 0 16px;">${p.replace(/\n/g, '<br />')}</p>`)
      .join('');
  } else {
    const greeting = opts.firstName ? `Hi ${escapeHtml(opts.firstName)},` : 'Hi,';
    bodyHtml = `<p style="font-size: 15px; line-height: 1.6; margin: 0 0 12px;">${greeting}</p>
  <p style="font-size: 15px; line-height: 1.6; margin: 0 0 24px;">Please confirm that you want to receive emails from ${sender}.</p>`;
  }

  return `<div style="max-width: 560px; margin: 0 auto; padding: 32px 24px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #334155;">
  <h1 style="font-size: 20px; color: #111111; margin: 0 0 16px;">${heading}</h1>
  ${bodyHtml}
  <p style="margin: 0 0 24px;"><a href="${link}" style="display: inline-block; background: #8BE600; color: #0B0B0B; font-weight: 700; font-size: 15px; text-decoration: none; padding: 12px 28px; border-radius: 10px;">${buttonText}</a></p>
  <p style="font-size: 13px; line-height: 1.6; color: #64748b; margin: 0;">If you did not ask for this, ignore this email and you will not hear from us again.</p>
</div>`;
}

export type PendingOutcome = 'pending' | 'held' | 'already_subscribed' | 'blocked';

export interface OptInForm {
  id: string;
  optInTemplateId?: string | null;
  optInSubject?: string | null;
  optInHeading?: string | null;
  optInMessage?: string | null;
  optInButtonText?: string | null;
  emailsHeldAt?: Date | null;
}

/**
 * Holds a form signup until it is confirmed. Someone already subscribed is not
 * asked again. An address that bounced, complained or was suppressed by hand cannot be re-added.
 */
export async function startDoubleOptIn(
  input: { email: string; firstName?: string | null; lastName?: string | null; customFields?: Record<string, any> | null },
  form: OptInForm,
  baseUrl: string
): Promise<PendingOutcome> {
  const existing = await db.contact.findUnique({ where: { email: input.email }, select: { status: true } });
  if (existing?.status === 'SUBSCRIBED') return 'already_subscribed';

  const suppression = await getSuppression(input.email);
  // No confirmation email, and no change to the contact, for an address that must not be emailed.
  if (existing?.status === 'BOUNCED' || isHardSuppression(suppression?.reason)) {
    return 'blocked';
  }

  // Not a form capture yet: no tag, no events, until the link is clicked.
  const { contact } = await contactIntake.capture(
    { email: input.email, firstName: input.firstName, lastName: input.lastName, status: 'PENDING', customFields: input.customFields },
    { kind: 'API' },
    { ignoreSuppression: true }
  );
  // While the form is on hold the signup is kept and the tick sends the email after a release.
  // Otherwise any earlier held mark is cleared here, so the tick cannot send a second copy.
  await db.contact.update({
    where: { id: contact.id },
    data: { pendingFormId: form.id, optInHeldAt: form.emailsHeldAt ? new Date() : null, optInHeldAttempts: 0, optInHeldDeferrals: 0 },
  });
  if (form.emailsHeldAt) return 'held';

  const result = await sendConfirmation(contact, form, baseUrl);
  if (!result.ok) throw new Error('We could not send the confirmation email. Please try again in a moment.');
  return 'pending';
}

/** Builds and sends the confirmation email for a PENDING contact. */
export async function sendConfirmation(
  contact: { id: string; email: string; firstName?: string | null },
  form: OptInForm,
  baseUrl: string
): Promise<SendEmailResult> {

  const settings = await db.emailSetting.findUnique({
    where: { id: 'default' },
    select: {
      fromName: true,
      optInTemplateId: true,
      optInSubject: true,
      optInHeading: true,
      optInMessage: true,
      optInButtonText: true,
    },
  });
  const senderName = settings?.fromName || APP_NAME;
  const confirmUrl = confirmationUrl(baseUrl, contact.id);
  const vars = { senderName, firstName: contact.firstName, confirmUrl };

  const templateId = form.optInTemplateId || settings?.optInTemplateId;
  const template = templateId ? await db.emailTemplate.findUnique({ where: { id: templateId } }) : null;

  const rawSubject = form.optInSubject || template?.subject || settings?.optInSubject || 'Please confirm your subscription to {{senderName}}';
  const subject = renderOptInTemplate(rawSubject, vars);

  const rawHeading = form.optInHeading || settings?.optInHeading || 'Confirm your subscription';
  const heading = renderOptInTemplate(rawHeading, vars);

  const rawMessage = form.optInMessage || settings?.optInMessage;
  const message = rawMessage ? renderOptInTemplate(rawMessage, vars) : null;

  const rawButtonText = form.optInButtonText || settings?.optInButtonText || 'Yes, subscribe me';
  const buttonText = renderOptInTemplate(rawButtonText, vars);

  let html: string;
  let textBody: string;

  if (template?.htmlContent) {
    html = renderOptInTemplate(template.htmlContent, vars);
    // If the pre-created template does not include {{confirmUrl}}, inject a confirmation button
    if (!template.htmlContent.includes('{{confirmUrl}}') && !html.includes(confirmUrl)) {
      const buttonHtml = `<div style="text-align: center; margin: 28px 0;"><a href="${escapeHtml(confirmUrl)}" style="display: inline-block; background: #8BE600; color: #0B0B0B; font-weight: 700; font-size: 15px; text-decoration: none; padding: 12px 28px; border-radius: 10px;">${escapeHtml(buttonText)}</a></div>`;
      if (html.includes('</body>')) {
        html = html.replace('</body>', `${buttonHtml}</body>`);
      } else {
        html += buttonHtml;
      }
    }
    textBody = message
      ? `${message}\n\n${buttonText}: ${confirmUrl}\n\nIf you did not ask for this, ignore this email.`
      : `${subject}\n\n${buttonText}: ${confirmUrl}\n\nIf you did not ask for this, ignore this email.`;
  } else {
    html = confirmationEmailHtml({
      firstName: contact.firstName,
      confirmUrl,
      senderName,
      heading,
      message,
      buttonText,
    });
    textBody = message
      ? `${message}\n\n${buttonText}: ${confirmUrl}\n\nIf you did not ask for this, ignore this email.`
      : `Please confirm your subscription to ${senderName}: ${confirmUrl}\n\nIf you did not ask for this, ignore this email.`;
  }

  return sendEmail({
    to: contact.email,
    subject,
    html: await withBrandHeader(html, senderName),
    text: textBody,
    origin: 'OPT_IN',
    originId: form.id,
  });
}

/** The confirmation link was clicked: subscribe for real and run everything the form does. */
export async function confirmOptIn(contactId: string): Promise<{ confirmed: boolean; redirectUrl: string | null }> {
  const contact = await db.contact.findUnique({ where: { id: contactId } });
  if (!contact) return { confirmed: false, redirectUrl: null };

  const form = contact.pendingFormId ? await db.form.findUnique({ where: { id: contact.pendingFormId } }) : null;
  if (contact.status !== 'PENDING') {
    return { confirmed: contact.status === 'SUBSCRIBED', redirectUrl: form?.redirectUrl || null };
  }

  // Confirming is the person's own opt-in, so it lifts their earlier unsubscribe.
  // Anything stronger (added since the email was sent) still wins.
  if (!(await liftForOptIn(contact.email))) {
    return { confirmed: false, redirectUrl: null };
  }

  const existingCustomFields = (contact.customFields as Record<string, any>) || {};
  const updatedCustomFields = {
    ...existingCustomFields,
    dpdpaConsent: {
      ...(existingCustomFields.dpdpaConsent || {}),
      status: 'GRANTED',
      confirmedAt: new Date().toISOString(),
      confirmationMethod: 'DOUBLE_OPT_IN_EMAIL_LINK',
    },
  };

  await contactIntake.capture(
    { email: contact.email, status: 'SUBSCRIBED', tagIds: form?.tagId ? [form.tagId] : [], customFields: updatedCustomFields },
    form ? { kind: 'FORM', formId: form.id } : { kind: 'API' },
    { ignoreSuppression: true }
  );
  await db.contact.update({ where: { id: contact.id }, data: { pendingFormId: null } });
  return { confirmed: true, redirectUrl: form?.redirectUrl || null };
}
