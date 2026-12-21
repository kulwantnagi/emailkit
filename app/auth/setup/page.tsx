import Link from 'next/link';
import { db } from '@/lib/db';
import { BrandLogo } from '@/components/BrandLogo';
import { SetupForm } from './SetupForm';

export const dynamic = 'force-dynamic';

export default async function SetupPage() {
  const open = (await db.user.count()) === 0;

  return (
    <div className="min-h-screen w-full flex items-center justify-center p-4 sm:p-6 lg:p-8 bg-[#F7F5F2]">
      <div className="w-full max-w-md bg-white border border-[#E9E4DD] rounded-2xl p-8 sm:p-10 shadow-[0_20px_50px_rgba(0,0,0,0.06)]">
        <div className="flex items-center justify-center mb-6">
          <BrandLogo />
        </div>
        {open ? (
          <>
            <h1 className="text-2xl font-medium tracking-tight text-[#1A1A1A] mb-2 text-center">Create the owner account</h1>
            <p className="text-xs text-stone-600 leading-relaxed mb-6 text-center">
              This is a new install. Create the Super Admin with the owner email set on the server
              (<code>NEXT_PUBLIC_PRIMARY_OWNER_EMAIL</code>). The setup key is the server&apos;s{' '}
              <code>CRON_SECRET</code>.
            </p>
            <SetupForm />
          </>
        ) : (
          <div className="text-center">
            <h1 className="text-2xl font-medium tracking-tight text-[#1A1A1A] mb-2">Setup is complete</h1>
            <p className="text-xs text-stone-600 mb-6">The owner account already exists.</p>
            <Link
              href="/auth/sign-in"
              className="w-full inline-flex items-center justify-center py-3 px-4 rounded-2xl bg-[#1A1A1A] hover:bg-black text-white font-medium text-xs"
            >
              Go to sign in
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
