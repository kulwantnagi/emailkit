import { CLEANUP_DEFAULTS } from '@/lib/deliverability/limits';

/**
 * What the Settings page can change, and the rules a saved configuration must meet.
 * Shared by the page (to show what is missing) and the API (to refuse a broken save).
 */

export const PROVIDERS = [
  { id: 'SES', name: 'Amazon SES', description: 'AWS SES API v2' },
  { id: 'RESEND', name: 'Resend', description: 'Resend email API' },
  { id: 'BREVO', name: 'Brevo', description: 'Brevo transactional API' },
] as const;

export type ProviderId = (typeof PROVIDERS)[number]['id'];

export interface EmailSettingsForm {
  provider: ProviderId;
  fromName: string;
  fromEmail: string;
  replyTo: string;
  resendApiKey: string;
  resendWebhookSecret: string;
  brevoApiKey: string;
  sesAccessKeyId: string;
  sesSecretAccessKey: string;
  sesRegion: string;
  sesConfigurationSet: string;
  companyName: string;
  companyAddress: string;
  trackOpens: boolean;
  trackClicks: boolean;
  sendBatchSize: number;
  optInTemplateId: string;
  optInSubject: string;
  optInHeading: string;
  optInMessage: string;
  optInButtonText: string;
  turnstileSiteKey: string;
  turnstileSecret: string;
  cleanupEnabled: boolean;
  cleanupIssues: number;
  cleanupDays: number;
}

export type SettingsField = keyof EmailSettingsForm;
export type SettingsErrors = Partial<Record<SettingsField, string>>;

export const EMPTY_SETTINGS: EmailSettingsForm = {
  provider: 'SES',
  fromName: '',
  fromEmail: '',
  replyTo: '',
  resendApiKey: '',
  resendWebhookSecret: '',
  brevoApiKey: '',
  sesAccessKeyId: '',
  sesSecretAccessKey: '',
  sesRegion: 'us-east-1',
  sesConfigurationSet: '',
  companyName: '',
  companyAddress: '',
  trackOpens: true,
  trackClicks: true,
  sendBatchSize: 40,
  optInTemplateId: '',
  optInSubject: '',
  optInHeading: '',
  optInMessage: '',
  optInButtonText: '',
  turnstileSiteKey: '',
  turnstileSecret: '',
  cleanupEnabled: true,
  cleanupIssues: CLEANUP_DEFAULTS.issues,
  cleanupDays: CLEANUP_DEFAULTS.days,
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const REGION_PATTERN = /^[a-z]{2}(-[a-z]+)+-\d$/;

export function isProviderId(value: unknown): value is ProviderId {
  return PROVIDERS.some((p) => p.id === value);
}

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/** A number typed into a form; an empty or unreadable one stays 0 so validation can say so. */
const wholeNumber = (value: unknown, fallback: number): number =>
  value === undefined || value === null ? fallback : Math.floor(Number(value)) || 0;

/** Builds a clean form from a database row or a request body; unknown or missing values become defaults. */
export function toSettingsForm(source: unknown): EmailSettingsForm {
  const data = (source && typeof source === 'object' ? source : {}) as Record<string, unknown>;
  return {
    provider: isProviderId(data.provider) ? data.provider : EMPTY_SETTINGS.provider,
    fromName: text(data.fromName),
    fromEmail: text(data.fromEmail).toLowerCase(),
    replyTo: text(data.replyTo).toLowerCase(),
    resendApiKey: text(data.resendApiKey),
    resendWebhookSecret: text(data.resendWebhookSecret),
    brevoApiKey: text(data.brevoApiKey),
    sesAccessKeyId: text(data.sesAccessKeyId),
    sesSecretAccessKey: text(data.sesSecretAccessKey),
    sesRegion: text(data.sesRegion).toLowerCase() || EMPTY_SETTINGS.sesRegion,
    sesConfigurationSet: text(data.sesConfigurationSet),
    companyName: text(data.companyName),
    companyAddress: text(data.companyAddress),
    trackOpens: data.trackOpens !== false,
    trackClicks: data.trackClicks !== false,
    sendBatchSize: Number.isFinite(Number(data.sendBatchSize)) && Number(data.sendBatchSize) >= 0
      ? Math.floor(Number(data.sendBatchSize))
      : EMPTY_SETTINGS.sendBatchSize,
    optInTemplateId: text(data.optInTemplateId),
    optInSubject: text(data.optInSubject),
    optInHeading: text(data.optInHeading),
    optInMessage: text(data.optInMessage),
    optInButtonText: text(data.optInButtonText),
    turnstileSiteKey: text(data.turnstileSiteKey),
    turnstileSecret: text(data.turnstileSecret),
    cleanupEnabled: data.cleanupEnabled !== false,
    cleanupIssues: wholeNumber(data.cleanupIssues, EMPTY_SETTINGS.cleanupIssues),
    cleanupDays: wholeNumber(data.cleanupDays, EMPTY_SETTINGS.cleanupDays),
  };
}

/** Credentials that are never sent back to the browser once saved. */
export const SECRET_FIELDS = ['resendApiKey', 'resendWebhookSecret', 'brevoApiKey', 'sesSecretAccessKey', 'turnstileSecret'] as const;
export type SecretField = (typeof SECRET_FIELDS)[number];
/** Which secrets already have a saved value, and the last characters of each to recognise it by. */
export type SavedSecrets = Partial<Record<SecretField, string>>;

/** What the browser is told about a stored secret: only that it exists and how it ends. */
export function secretHint(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  return value.length > 8 ? value.slice(-4) : '';
}

/**
 * Problems that would stop email from sending. An empty result means the settings can be saved.
 * A secret left blank is fine when one is already saved: blank means "keep it".
 */
export function validateSettings(form: EmailSettingsForm, saved: SavedSecrets = {}): SettingsErrors {
  const errors: SettingsErrors = {};
  const has = (field: SecretField) => Boolean(form[field]) || saved[field] !== undefined;

  if (!form.fromName) errors.fromName = 'Enter the name readers see in their inbox.';
  if (!form.fromEmail) errors.fromEmail = 'Enter the address emails are sent from.';
  else if (!EMAIL_PATTERN.test(form.fromEmail)) errors.fromEmail = 'This is not a valid email address.';
  if (form.replyTo && !EMAIL_PATTERN.test(form.replyTo)) errors.replyTo = 'This is not a valid email address.';

  if (form.provider === 'SES') {
    if (!form.sesAccessKeyId) errors.sesAccessKeyId = 'Enter the access key ID.';
    if (!has('sesSecretAccessKey')) errors.sesSecretAccessKey = 'Enter the secret access key.';
    if (!REGION_PATTERN.test(form.sesRegion)) errors.sesRegion = 'Use a region code such as us-east-1.';
  }
  if (form.provider === 'RESEND' && !has('resendApiKey')) errors.resendApiKey = 'Enter the Resend API key.';
  if (form.provider === 'BREVO' && !has('brevoApiKey')) errors.brevoApiKey = 'Enter the Brevo API key.';

  if (form.resendWebhookSecret && !/^whsec_[A-Za-z0-9+/=]+$/.test(form.resendWebhookSecret)) {
    errors.resendWebhookSecret = 'A Resend signing secret starts with whsec_.';
  }

  // The bot check needs both keys. Clearing the site key turns it off.
  if (form.turnstileSiteKey && !has('turnstileSecret')) errors.turnstileSecret = 'Enter the secret key too.';
  if (form.turnstileSecret && !form.turnstileSiteKey) errors.turnstileSiteKey = 'Enter the site key too.';
  if (form.turnstileSiteKey && !/^[A-Za-z0-9_.-]{1,100}$/.test(form.turnstileSiteKey)) {
    errors.turnstileSiteKey = 'This is not a Turnstile site key.';
  }

  // 0 is Automatic, sized from the Amazon SES limits. Other providers treat it as 40.
  if (form.sendBatchSize < 0 || form.sendBatchSize > 500) errors.sendBatchSize = 'Choose Automatic or a number from 1 to 500.';

  if (form.cleanupIssues < 1 || form.cleanupIssues > 100) errors.cleanupIssues = 'Enter a number from 1 to 100.';
  if (form.cleanupDays < 30 || form.cleanupDays > 3650) errors.cleanupDays = 'Enter a number of days from 30 to 3650.';

  if (form.companyName.length > 120) errors.companyName = 'Keep this under 120 characters.';
  if (form.companyAddress.length > 300) errors.companyAddress = 'Keep this under 300 characters.';
  if (form.optInSubject.length > 200) errors.optInSubject = 'Keep this under 200 characters.';
  if (form.optInHeading.length > 200) errors.optInHeading = 'Keep this under 200 characters.';
  if (form.optInMessage.length > 2000) errors.optInMessage = 'Keep this under 2000 characters.';
  if (form.optInButtonText.length > 100) errors.optInButtonText = 'Keep this under 100 characters.';

  return errors;
}

export interface SetupItem {
  key: 'provider' | 'sender' | 'address';
  label: string;
  detail: string;
  done: boolean;
  /** Email cannot send without it. The rest is strongly recommended. */
  required: boolean;
}

/** The checklist at the top of the Settings page. */
export function setupChecklist(form: EmailSettingsForm, saved: SavedSecrets = {}): SetupItem[] {
  const errors = validateSettings(form, saved);
  const providerFields: SettingsField[] = [
    'sesAccessKeyId',
    'sesSecretAccessKey',
    'sesRegion',
    'resendApiKey',
    'brevoApiKey',
  ];
  const providerName = PROVIDERS.find((p) => p.id === form.provider)?.name ?? form.provider;

  return [
    {
      key: 'provider',
      label: 'Delivery provider connected',
      detail: `${providerName} credentials`,
      done: !providerFields.some((field) => errors[field]),
      required: true,
    },
    {
      key: 'sender',
      label: 'Sender identity set',
      detail: 'From name and From email',
      done: !errors.fromName && !errors.fromEmail && !errors.replyTo,
      required: true,
    },
    {
      key: 'address',
      label: 'Postal address in the footer',
      detail: 'Required before sending campaigns, by anti-spam laws such as CAN-SPAM',
      done: Boolean(form.companyName && form.companyAddress),
      required: false,
    },
  ];
}

/** Shown when a campaign is refused because no postal address is saved. */
export const SENDER_ADDRESS_MISSING =
  'Add your postal address in Settings → Footer & address before sending a campaign. Anti-spam laws such as CAN-SPAM require one in every marketing email.';

/** Campaigns need a postal address in their footer; one that is blank or only spaces does not count. */
export function senderAddressMissing(settings: { companyAddress?: string | null }): boolean {
  return !(settings.companyAddress || '').trim();
}
