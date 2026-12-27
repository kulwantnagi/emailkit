import type { Metadata } from 'next';
import { Check, MailX } from 'lucide-react';
import { PublicCard } from '@/components/PublicCard';
import { APP_NAME } from '@/lib/config/app';

export const metadata: Metadata = {
  title: `Thank you | ${APP_NAME}`,
  robots: { index: false, follow: false },
};

/** Where a reader lands after pressing "Yes, keep sending them". */
export default async function KeptPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const off = (await searchParams).status === 'off';

  return (
    <PublicCard>
      <div className="px-6 sm:px-10 py-10 text-center">
        <div className="mx-auto mb-5 w-14 h-14 rounded-full flex items-center justify-center bg-stone-100">
          {off ? <MailX className="w-7 h-7 text-stone-500" /> : <Check className="w-7 h-7 text-[#1F7A43]" strokeWidth={3} />}
        </div>
        <h1 className="text-2xl font-medium tracking-tight text-[#1A1A1A]">
          {off ? 'You are not subscribed' : 'Thank you'}
        </h1>
        <p className="mt-3 text-sm text-stone-600 leading-relaxed">
          {off ? 'Sign up again if you want to receive our emails.' : 'You’ll keep receiving our emails.'}
        </p>
      </div>
    </PublicCard>
  );
}
