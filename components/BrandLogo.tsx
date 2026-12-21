import { APP_NAME } from '@/lib/config/app';

/** Set NEXT_PUBLIC_LOGO_URL (e.g. "/logo.png") to show your own logo instead of the EmailKit one. */
const LOGO_URL = (process.env.NEXT_PUBLIC_LOGO_URL || '').trim();

/* The EmailKit mark: an envelope on a near-black tile, with a green "healthy" dot. */
export function EmailKitMark({ size = 40, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true" className={className}>
      <rect width="40" height="40" rx="11" fill="#1A1A1A" />
      <rect x="10" y="13" width="20" height="15" rx="3" stroke="#FFFFFF" strokeWidth="2" />
      <path d="M11 15.5 20 21.5 29 15.5" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="31" cy="10" r="5" fill="#2E9E5B" stroke="#FFFFFF" strokeWidth="2" />
    </svg>
  );
}

/* "Email" in ink and "Kit" in warm grey; any other app name is shown as is. */
function Wordmark() {
  const name = APP_NAME || 'EmailKit';
  const split = /^(Email)(Kit)$/i.exec(name);
  return (
    <span className="text-[22px] font-medium leading-none tracking-[-0.02em] text-[#1A1A1A]">
      {split ? (
        <>
          {split[1]}
          <span className="text-[#8C877F]">{split[2]}</span>
        </>
      ) : (
        name
      )}
    </span>
  );
}

/** Small square mark for the sidebar: your /mark.png when you use your own logo, else the EmailKit mark. */
export function BrandMark({ size }: { size: number }) {
  if (LOGO_URL) return <img src="/mark.png" alt="" style={{ width: size, height: size }} className="object-contain" />;
  return <EmailKitMark size={size} />;
}

/** Logo for the sign-in and other account pages. */
export function BrandLogo({ className = '' }: { className?: string }) {
  if (LOGO_URL) {
    return <img src={LOGO_URL} alt={APP_NAME} className={`h-14 w-auto object-contain ${className}`} />;
  }
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`} role="img" aria-label={APP_NAME}>
      <EmailKitMark />
      <Wordmark />
    </span>
  );
}
