'use client';

import type { HeaderLogo } from '@/lib/email/render';
import { useBrand } from '@/components/brand/useBrand';

/** The logo that heads every email, so previews show what subscribers get. Undefined until loaded or when off. */
export function useBrandHeaderLogo(): HeaderLogo | undefined {
  const brand = useBrand();
  return brand?.logoUrl && brand.logoInEmails
    ? { src: brand.logoUrl, alt: 'Logo', width: Number(brand.logoWidth) || 160 }
    : undefined;
}
