import { APP_URL } from '@/lib/config/app';
import { emailHeaderLogo, getBrand } from '@/lib/brand/brand';
import { headerLogoBlock, insertAfterBodyOpen } from '@/lib/email/render';

/** Adds the brand logo to the top of an email sent outside the outbox (opt-in, test email). */
export async function withBrandHeader(html: string, alt: string): Promise<string> {
  const logo = emailHeaderLogo(APP_URL, await getBrand(), alt);
  return logo ? insertAfterBodyOpen(html, headerLogoBlock(logo)) : html;
}
