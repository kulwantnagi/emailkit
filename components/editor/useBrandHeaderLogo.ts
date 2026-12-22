'use client';

import { useEffect, useState } from 'react';
import type { HeaderLogo } from '@/lib/email/render';

// One request per page load, shared by every preview on the page.
let pending: Promise<HeaderLogo | undefined> | null = null;

function load(): Promise<HeaderLogo | undefined> {
  pending ??= fetch('/api/settings/brand')
    .then((res) => (res.ok ? res.json() : null))
    .then((data) => {
      const brand = data?.success ? data.data : null;
      return brand?.logoUrl && brand.logoInEmails
        ? { src: brand.logoUrl as string, alt: 'Logo', width: Number(brand.logoWidth) || 160 }
        : undefined;
    })
    .catch(() => undefined);
  return pending;
}

/** The logo that heads every email, so previews show what subscribers get. Undefined until loaded or when off. */
export function useBrandHeaderLogo(): HeaderLogo | undefined {
  const [logo, setLogo] = useState<HeaderLogo | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    load().then((value) => alive && setLogo(value));
    return () => {
      alive = false;
    };
  }, []);
  return logo;
}
