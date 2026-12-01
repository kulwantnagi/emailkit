/**
 * Centralized application branding & URL configuration.
 * All values fall back to open-source EmailKit defaults when env vars are unset.
 */

const rawUrl = (process.env.NEXT_PUBLIC_APP_URL || 'https://emailkit.online').trim().replace(/\/+$/, '');

export const APP_NAME = (process.env.NEXT_PUBLIC_APP_NAME || 'EmailKit').trim();
export const APP_URL = rawUrl;

export const APP_DOMAIN = (() => {
  try {
    return new URL(rawUrl).hostname;
  } catch {
    return 'emailkit.online';
  }
})();

export const DEFAULT_FROM_EMAIL = (process.env.DEFAULT_FROM_EMAIL || `mail@${APP_DOMAIN}`).trim();
export const DEFAULT_FROM_NAME = (process.env.DEFAULT_FROM_NAME || APP_NAME).trim();
export const PRIVACY_EMAIL = (process.env.NEXT_PUBLIC_PRIVACY_EMAIL || `privacy@${APP_DOMAIN}`).trim();
