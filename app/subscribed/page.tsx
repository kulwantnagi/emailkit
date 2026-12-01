import type { Metadata } from 'next';
import { Check, MailX } from 'lucide-react';
import { PublicCard } from '@/components/PublicCard';

export const metadata: Metadata = {
  title: 'Subscription confirmed | AI Growth Skool',
  robots: { index: false, follow: false },
};

/** Where a reader lands after clicking the link in a double opt-in confirmation email. */
export default async function SubscribedPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status } = await searchParams;
  const ok = !status;

  return (
    <PublicCard>
      <div className="px-6 sm:px-10 py-10 text-center">
        <div
          className={`mx-auto mb-5 w-14 h-14 rounded-full flex items-center justify-center ${
            ok ? 'bg-[#8BE600] shadow-[0_8px_20px_rgba(139,230,0,0.35)]' : 'bg-slate-100'
          }`}
        >
          {ok ? <Check className="w-7 h-7 text-[#0B0B0B]" strokeWidth={3} /> : <MailX className="w-7 h-7 text-slate-500" />}
        </div>
        <h1 className="text-2xl font-extrabold tracking-tight text-[#111111]">
          {ok ? 'You’re subscribed' : status === 'error' ? 'Something went wrong' : 'This link isn’t valid'}
        </h1>
        <p className="mt-3 text-sm text-slate-600 leading-relaxed">
          {ok
            ? 'Thanks for confirming. You’ll start receiving our emails from now on.'
            : status === 'error'
              ? 'We couldn’t confirm your subscription just now. Please click the link in the email again in a moment.'
              : 'The confirmation link is incomplete or has already been replaced. Sign up again to get a new one.'}
        </p>
      </div>
    </PublicCard>
  );
}
