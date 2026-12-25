import { NextResponse } from 'next/server';
import { getEmailSettings } from '@/lib/email/delivery';
import { getSesAccount } from '@/lib/email/ses-account';
import { planBatch, sesLimitsFrom } from '@/lib/deliverability/pace';
import { route } from '@/lib/http/route';

export const dynamic = 'force-dynamic';

/** What Automatic would send per minute right now, from the saved SES settings. Read only. */
async function handleGET() {
  const settings = await getEmailSettings();
  if (settings.provider !== 'SES') return NextResponse.json({ success: true, data: { applies: false } });

  const account = await getSesAccount({
    accessKeyId: settings.sesAccessKeyId || '',
    secretAccessKey: settings.sesSecretAccessKey || '',
    region: settings.sesRegion || '',
    configurationSet: settings.sesConfigurationSet,
  });
  if ('error' in account) {
    return NextResponse.json({ success: true, data: { applies: true, error: account.error, perMinute: 40 } });
  }

  const limits = sesLimitsFrom(account);
  // The batch is what one 40-second tick sends; the rate is what SES allows per minute.
  const plan = planBatch({ configured: 0, provider: 'SES', ses: limits, windowSeconds: 40 });
  const remaining = 'error' in limits || !Number.isFinite(limits.remaining24h) ? null : limits.remaining24h;
  return NextResponse.json({
    success: true,
    data: {
      applies: true,
      perMinute: plan.size,
      maxSendRate: account.maxSendRate,
      remaining24h: remaining, // null: no daily cap
      ...(plan.reason ? { reason: plan.reason } : {}), // e.g. the daily quota is used up
    },
  });
}

export const GET = route('settings:manage', handleGET);
