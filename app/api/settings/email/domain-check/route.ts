import { NextResponse } from 'next/server';
import { getEmailSettings } from '@/lib/email/delivery';
import { HttpError, route } from '@/lib/http/route';
import { checkSenderDomain, domainOf } from '@/lib/email/domain-check';
import { getSesAccount, getSesIdentity } from '@/lib/email/ses-account';

/** SPF, DKIM and DMARC status for the domain of the saved From email; on SES, also MAIL FROM and the account. */
async function handleGET() {
  const settings = await getEmailSettings();
  const domain = domainOf(settings.fromEmail || '');
  if (!domain) throw new HttpError(400, 'Save a valid From email first.');

  let ses;
  if (settings.provider === 'SES') {
    const credentials = {
      accessKeyId: settings.sesAccessKeyId || '',
      secretAccessKey: settings.sesSecretAccessKey || '',
      region: settings.sesRegion || '',
    };
    const [identity, account] = await Promise.all([getSesIdentity(credentials, domain), getSesAccount(credentials)]);
    ses = { identity, account };
  }

  return NextResponse.json({
    success: true,
    domain,
    checks: await checkSenderDomain(domain, settings.provider, undefined, ses),
  });
}

export const GET = route('settings:manage', handleGET);
