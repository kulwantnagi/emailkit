import type { Metadata } from 'next';
import { MailX } from 'lucide-react';
import { db } from '@/lib/db';
import { PublicCard } from '@/components/PublicCard';
import { normalizeEmail } from '@/lib/contacts/unsubscribe-feedback';
import { verifyLink } from '@/lib/email/links';
import { PreferencesForm } from './PreferencesForm';
import { APP_NAME } from '@/lib/config/app';

export const metadata: Metadata = {
  title: `Email preferences | ${APP_NAME}`,
  robots: { index: false, follow: false },
};

/**
 * Public page reached from the "Preferences" link in an email. The signature in the
 * link proves the visitor received that email, so they may see and change that
 * address's subscription.
 */
export default async function PreferencesPage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string | string[]; s?: string | string[] }>;
}) {
  const params = await searchParams;
  const email = normalizeEmail(Array.isArray(params.email) ? params.email[0] : params.email);
  const signature = Array.isArray(params.s) ? params.s[0] : params.s;

  const contact =
    email && verifyLink(signature, 'unsubscribe', email)
      ? await db.contact.findUnique({ where: { email }, select: { status: true } })
      : null;

  if (!email || !signature || !contact) {
    return (
      <PublicCard>
        <div className="px-6 sm:px-10 py-10 text-center">
          <div className="mx-auto mb-5 w-14 h-14 rounded-full bg-stone-100 flex items-center justify-center">
            <MailX className="w-7 h-7 text-stone-500" />
          </div>
          <h1 className="text-2xl font-medium tracking-[-0.02em] tracking-tight text-[#1A1A1A]">This link isn&rsquo;t valid</h1>
          <p className="mt-3 text-sm text-stone-600 leading-relaxed">
            To manage your subscription, use the Preferences link at the bottom of a recent email from us.
          </p>
        </div>
      </PublicCard>
    );
  }

  return (
    <PublicCard>
      <div className="px-6 sm:px-10 py-9">
        <h1 className="text-2xl font-medium tracking-[-0.02em] tracking-tight text-[#1A1A1A] text-center">Email preferences</h1>
        <p className="mt-3 text-center">
          <span className="inline-block max-w-full break-all rounded-full bg-[#F7F5F2] border border-[#E9E4DD] px-4 py-1.5 text-sm font-semibold text-[#1A1A1A]">
            {email}
          </span>
        </p>
        <PreferencesForm email={email} signature={signature} initialStatus={contact.status} />
      </div>
    </PublicCard>
  );
}
