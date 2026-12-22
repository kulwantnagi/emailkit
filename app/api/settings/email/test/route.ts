import { NextRequest, NextResponse } from 'next/server';
import { getEmailSettings, sendEmail } from '@/lib/email/delivery';
import { withBrandHeader } from '@/lib/brand/email';
import { route } from '@/lib/http/route';
import { APP_NAME } from '@/lib/config/app';

async function handlePOST(req: NextRequest) {
  const { toEmail, subject: customSubject, html: customHtml } = await req.json();

  if (!toEmail) {
    return NextResponse.json({ success: false, error: 'Recipient test email is required' }, { status: 400 });
  }

  const defaultHtml = `
    <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px;">
      <h2 style="color: #4f46e5; margin-bottom: 8px;">${APP_NAME} Email Delivery Test ✅</h2>
      <p style="color: #334155; font-size: 15px; line-height: 1.6;">
        Congratulations! Your email integration with <strong>${APP_NAME}</strong> is configured correctly and successfully delivering messages.
      </p>
      <div style="background-color: #f8fafc; border-left: 4px solid #6366f1; padding: 12px; margin: 20px 0; font-size: 13px; color: #64748b;">
        <strong>Sent At:</strong> ${new Date().toISOString()}<br/>
        <strong>Platform:</strong> ${APP_NAME} Email Marketing & Automations
      </div>
    </div>
  `;

  const subject = customSubject ? `[TEST] ${customSubject}` : `✅ ${APP_NAME} Email Test Message`;
  const html = customHtml || defaultHtml;

  const settings = await getEmailSettings();
  const result = await sendEmail({
    to: toEmail,
    subject,
    html: await withBrandHeader(html, settings.companyName || settings.fromName || APP_NAME),
    text: `Test email from ${APP_NAME}: ${subject}`,
  });

  if (!result.ok) {
    return NextResponse.json({ success: false, error: result.error, provider: result.provider }, { status: 500 });
  }

  return NextResponse.json({ success: true, message: `Test email sent successfully via ${result.provider}!` });
}

export const POST = route('settings:manage', handlePOST);
