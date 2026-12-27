/** Where an admin goes to act on an alert. Shared by the email and the dashboard banner. */
export function alertPath(kind: string, key: string): string {
  if (kind === 'sending_stopped' || kind === 'postmaster_spam') return '/settings/delivery';
  if (kind === 'campaign_paused') {
    const id = key.split(':')[1];
    if (id) return `/campaigns/${encodeURIComponent(id)}`;
  }
  if (kind === 'signup_hold' || kind === 'confirmation_rate') return '/forms';
  return '/';
}
