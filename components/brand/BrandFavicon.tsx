'use client';

import { useEffect } from 'react';
import { useBrand } from './useBrand';

/**
 * Points the browser tab icon at the uploaded favicon's current version. The page's
 * own icon link (/api/brand/favicon) can stay cached for a while after an upload;
 * the versioned address changes with every upload, so the tab updates at once.
 */
export function BrandFavicon() {
  const brand = useBrand();
  const href = brand ? brand.faviconUrl ?? '/favicon.png' : null;

  useEffect(() => {
    if (!href) return;
    const links = document.querySelectorAll<HTMLLinkElement>('link[rel="icon"], link[rel="shortcut icon"]');
    if (links.length === 0) {
      const link = document.createElement('link');
      link.rel = 'icon';
      document.head.appendChild(link);
      link.href = href;
      return;
    }
    links.forEach((link) => {
      link.removeAttribute('type');
      link.removeAttribute('sizes');
      link.href = href;
    });
  }, [href]);

  return null;
}
