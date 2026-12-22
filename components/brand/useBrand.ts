'use client';

import { useEffect, useState } from 'react';

/** What /api/settings/brand returns: versioned URLs of the uploaded files, or null when none. */
export interface BrandInfo {
  logoUrl: string | null;
  faviconUrl: string | null;
  logoInEmails: boolean;
  logoWidth: number;
}

// One request per page load, shared by the sidebar, the tab icon and email previews.
let current: BrandInfo | null = null;
let pending: Promise<BrandInfo | null> | null = null;
const listeners = new Set<(brand: BrandInfo | null) => void>();

function load(): Promise<BrandInfo | null> {
  pending ??= fetch('/api/settings/brand')
    .then((res) => (res.ok ? res.json() : null))
    .then((data) => {
      if (data?.success && !current) current = data.data;
      return current;
    })
    .catch(() => current);
  return pending;
}

/** Call after an upload, change or removal so everything showing the brand updates at once. */
export function publishBrand(brand: BrandInfo) {
  current = brand;
  pending = Promise.resolve(brand);
  listeners.forEach((listener) => listener(brand));
}

/** The uploaded logo and favicon. Null while loading, or when signed out. */
export function useBrand(): BrandInfo | null {
  const [brand, setBrand] = useState<BrandInfo | null>(current);
  useEffect(() => {
    let alive = true;
    listeners.add(setBrand);
    load().then((value) => alive && setBrand(value));
    return () => {
      alive = false;
      listeners.delete(setBrand);
    };
  }, []);
  return brand;
}
