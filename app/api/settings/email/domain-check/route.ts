import { NextResponse } from 'next/server';
import { getEmailSettings } from '@/lib/email/delivery';
import { HttpError, route } from '@/lib/http/route';
import { checkSenderDomain, domainOf } from '@/lib/email/domain-check';

/** SPF, DKIM and DMARC status for the domain of the saved From email. */
async function handleGET() {
  const settings = await getEmailSettings();
  const domain = domainOf(settings.fromEmail || '');
  if (!domain) throw new HttpError(400, 'Save a valid From email first.');

  return NextResponse.json({
    success: true,
    domain,
    checks: await checkSenderDomain(domain, settings.provider),
  });
}

export const GET = route('settings:manage', handleGET);
