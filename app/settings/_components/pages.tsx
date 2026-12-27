import React from 'react';
import {
  Ban,
  Building2,
  Globe,
  ImageIcon,
  MailCheck,
  MousePointerClick,
  Server,
  ShieldCheck,
  UserRound,
  Webhook,
} from 'lucide-react';
import type { SettingsField } from '@/lib/email/settings';

/** One settings subpage. `fields` are the saved settings edited on it, so errors can point to it. */
export interface SettingsPage {
  slug: string;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  fields: SettingsField[];
}

/** sendBatchSize is on the Delivery page for SES (Automatic lives there) and on the Sender page otherwise. */
export function pagesWithProblems(pages: SettingsPage[], problems: Partial<Record<string, string>>, provider: string): SettingsPage[] {
  const home = provider === 'SES' ? 'delivery' : 'sender';
  return pages.filter((page) =>
    page.fields.some((field) => problems[field] && (field !== 'sendBatchSize' || page.slug === home))
  );
}

export interface SettingsGroup {
  label: string;
  pages: SettingsPage[];
}

export const SETTINGS_GROUPS: SettingsGroup[] = [
  {
    label: 'Sending',
    pages: [
      {
        slug: 'delivery',
        label: 'Delivery provider',
        description: 'The service that sends your email, and a test send to check it works.',
        icon: Server,
        fields: ['provider', 'sesAccessKeyId', 'sesSecretAccessKey', 'sesRegion', 'sesConfigurationSet', 'resendApiKey', 'brevoApiKey', 'sendBatchSize', 'cleanupEnabled', 'cleanupIssues', 'cleanupDays'],
      },
      {
        slug: 'sender',
        label: 'Sender & speed',
        description: 'Who your emails come from, and how many go out each minute.',
        icon: UserRound,
        fields: ['fromName', 'fromEmail', 'replyTo', 'sendBatchSize'],
      },
    ],
  },
  {
    label: 'Emails',
    pages: [
      {
        slug: 'branding',
        label: 'Logo & favicon',
        description: 'The logo at the top of your emails and the icon in browser tabs.',
        icon: ImageIcon,
        fields: [],
      },
      {
        slug: 'footer',
        label: 'Footer & address',
        description: 'Your company name and the postal address anti-spam laws require.',
        icon: Building2,
        fields: ['companyName', 'companyAddress'],
      },
      {
        slug: 'tracking',
        label: 'Tracking',
        description: 'Whether opens and link clicks are measured.',
        icon: MousePointerClick,
        fields: ['trackOpens', 'trackClicks'],
      },
      {
        slug: 'opt-in',
        label: 'Double opt-in',
        description: 'The confirmation email new subscribers get from double opt-in forms.',
        icon: MailCheck,
        fields: ['optInTemplateId', 'optInSubject', 'optInHeading', 'optInMessage', 'optInButtonText'],
      },
    ],
  },
  {
    label: 'Deliverability',
    pages: [
      {
        slug: 'domain',
        label: 'Domain & bounces',
        description: 'Your domain records, and automatic handling of bounces and spam complaints.',
        icon: Globe,
        fields: ['resendWebhookSecret'],
      },
      {
        slug: 'suppression',
        label: 'Suppression list',
        description: 'Addresses that are never emailed again.',
        icon: Ban,
        fields: [],
      },
    ],
  },
  {
    label: 'More',
    pages: [
      {
        slug: 'integrations',
        label: 'Integrations',
        description: 'Add subscribers from Zapier, Pabbly, Make and other tools, and protect signup forms.',
        icon: Webhook,
        fields: ['turnstileSiteKey', 'turnstileSecret'],
      },
      {
        slug: 'system',
        label: 'System & team',
        description: 'Installation details, and who has access.',
        icon: ShieldCheck,
        fields: [],
      },
    ],
  },
];

export const SETTINGS_PAGES: SettingsPage[] = SETTINGS_GROUPS.flatMap((group) => group.pages);

export const settingsHref = (slug: string) => `/settings/${slug}`;

/** The subpage a settings address belongs to, if any. */
export function pageForPath(pathname: string): SettingsPage | undefined {
  const slug = pathname.replace(/^\/settings\/?/, '').split('/')[0];
  return SETTINGS_PAGES.find((page) => page.slug === slug);
}

/** Where each setup checklist item is fixed. */
export const CHECKLIST_PAGE: Record<string, string> = {
  provider: 'delivery',
  sender: 'sender',
  address: 'footer',
};

/** The old single page used #tabs; send those links to the matching subpage. */
export const LEGACY_HASH_PAGE: Record<string, string> = {
  sending: 'delivery',
  content: 'footer',
  deliverability: 'domain',
  system: 'system',
};
