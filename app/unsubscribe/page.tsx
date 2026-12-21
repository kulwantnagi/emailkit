import type { Metadata } from 'next';
import { Check, MailX } from 'lucide-react';
import { normalizeEmail } from '@/lib/contacts/unsubscribe-feedback';
import { UnsubscribeFeedbackForm } from './UnsubscribeFeedbackForm';
import { DpoGrievanceNotice } from '@/components/DpoGrievanceNotice';
import { APP_DOMAIN, APP_NAME, APP_URL } from '@/lib/config/app';

export const metadata: Metadata = {
  title: 'Unsubscribed | AI Growth Skool',
  robots: { index: false, follow: false },
};

/**
 * Public page a reader lands on after clicking "Unsubscribe" in an email.
 * The unsubscribe itself already happened in /api/unsubscribe; this confirms it and asks why.
 */
export default async function UnsubscribePage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string | string[]; t?: string | string[]; s?: string | string[]; unverified?: string | string[] }>;
}) {
  const params = await searchParams;
  const email = normalizeEmail(Array.isArray(params.email) ? params.email[0] : params.email);
  // Proof that this visitor came through the unsubscribe link; without it the survey is not offered.
  const token = Array.isArray(params.t) ? params.t[0] : params.t;
  const signature = Array.isArray(params.s) ? params.s[0] : params.s;
  const isUnverified = Boolean(Array.isArray(params.unverified) ? params.unverified[0] : params.unverified);

  return (
    <div className="min-h-screen w-full flex flex-col items-center px-4 py-10 sm:py-16 bg-[#F7F5F2] relative overflow-hidden">
      <div className="hidden absolute top-[-12%] left-[-10%] w-[480px] h-[480px] rounded-full bg-[#E9F4EC] blur-[120px] pointer-events-none" />
      <div className="hidden absolute bottom-[-12%] right-[-10%] w-[480px] h-[480px] rounded-full bg-[#E9F4EC] blur-[140px] pointer-events-none" />

      <div className="relative w-full max-w-lg">
        <div className="flex justify-center mb-7">
          <img src="/logo.png" alt="AI Growth Skool" className="h-12 w-auto object-contain" />
        </div>

        <div className="bg-white border border-[#E9E4DD] rounded-2xl shadow-[0_20px_50px_rgba(0,0,0,0.06)] overflow-hidden">
          {email && !isUnverified ? (
            <>
              <div className="px-6 sm:px-10 pt-9 pb-8 text-center">
                <div className="mx-auto mb-5 w-14 h-14 rounded-full bg-[#1A1A1A] flex items-center justify-center">
                  <Check className="w-7 h-7 text-[#1A1A1A]" strokeWidth={3} />
                </div>
                <h1 className="text-2xl sm:text-[28px] font-medium tracking-[-0.02em] tracking-tight text-[#1A1A1A]">
                  You&rsquo;re unsubscribed
                </h1>
                <p className="mt-3 text-sm text-stone-600 leading-relaxed">
                  We won&rsquo;t send any more emails to
                </p>
                <p className="mt-2 inline-block max-w-full break-all rounded-full bg-[#F7F5F2] border border-[#E9E4DD] px-4 py-1.5 text-sm font-semibold text-[#1A1A1A]">
                  {email}
                </p>
                {signature && (
                  <p className="mt-4 text-xs text-stone-500">
                    Unsubscribed by mistake?{' '}
                    <a
                      href={`/preferences?email=${encodeURIComponent(email)}&s=${encodeURIComponent(signature)}`}
                      className="font-semibold text-[#1A1A1A] underline underline-offset-2"
                    >
                      Resubscribe
                    </a>
                  </p>
                )}
              </div>

              {token && (
                <div className="border-t border-[#E9E4DD] px-6 sm:px-10 py-8">
                  <UnsubscribeFeedbackForm token={token} />
                </div>
              )}
            </>
          ) : email && isUnverified ? (
            <div className="px-6 sm:px-10 py-10 text-center">
              <div className="mx-auto mb-5 w-14 h-14 rounded-full bg-amber-100 flex items-center justify-center">
                <MailX className="w-7 h-7 text-amber-600" />
              </div>
              <h1 className="text-2xl font-medium tracking-[-0.02em] tracking-tight text-[#1A1A1A]">
                Verification Required
              </h1>
              <p className="mt-3 text-sm text-stone-600 leading-relaxed">
                To protect your privacy and avoid accidental or automated unsubscriptions, please use the direct unsubscribe link sent to your inbox:
              </p>
              <p className="mt-3 inline-block max-w-full break-all rounded-full bg-[#F7F5F2] border border-[#E9E4DD] px-4 py-1.5 text-sm font-semibold text-[#1A1A1A]">
                {email}
              </p>
              <p className="mt-4 text-xs text-stone-500">
                You can also manage your email preferences anytime from the link in our recent emails.
              </p>
            </div>
          ) : (
            <div className="px-6 sm:px-10 py-10 text-center">
              <div className="mx-auto mb-5 w-14 h-14 rounded-full bg-stone-100 flex items-center justify-center">
                <MailX className="w-7 h-7 text-stone-500" />
              </div>
              <h1 className="text-2xl font-medium tracking-[-0.02em] tracking-tight text-[#1A1A1A]">
                This link isn&rsquo;t complete
              </h1>
              <p className="mt-3 text-sm text-stone-600 leading-relaxed">
                We couldn&rsquo;t tell which email address to unsubscribe. Please use the
                Unsubscribe link at the bottom of any email we sent you.
              </p>
            </div>
          )}
        </div>

        <DpoGrievanceNotice />

        <p className="mt-6 text-center text-xs text-stone-500">
          {APP_NAME} &middot;{' '}
          <a href={APP_URL} className="underline underline-offset-2 hover:text-[#1A1A1A]">
            {APP_DOMAIN}
          </a>
        </p>
      </div>
    </div>
  );
}
