import { NextRequest, NextResponse } from 'next/server';
import { route } from '@/lib/http/route';
import { getEmailSettings } from '@/lib/email/delivery';
import { checkDraft } from '@/lib/deliverability/presend-context';

/** Pre-send checklist for a draft that has not been saved yet. Sends nothing. */
async function handlePOST(req: NextRequest) {
  const body = await req.json();
  const checks = await checkDraft(
    {
      subject: String(body.subject || ''),
      previewText: body.previewText ? String(body.previewText) : null,
      html: String(body.html || ''),
      fromEmail: body.fromEmail ? String(body.fromEmail) : null,
    },
    await getEmailSettings()
  );
  return NextResponse.json({ success: true, checks });
}

export const POST = route('campaigns:send', handlePOST);
