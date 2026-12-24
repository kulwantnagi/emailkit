import { describe, expect, it } from 'vitest';
import { SETTINGS_PAGES, pagesWithProblems } from './pages';

const slugs = (provider: string, problems: Record<string, string>) =>
  pagesWithProblems(SETTINGS_PAGES, problems, provider).map((p) => p.slug);

describe('pagesWithProblems', () => {
  it('sends a batch size error to Delivery for SES', () => {
    expect(slugs('SES', { sendBatchSize: 'x' })).toEqual(['delivery']);
  });
  it('sends a batch size error to Sender for other providers', () => {
    expect(slugs('RESEND', { sendBatchSize: 'x' })).toEqual(['sender']);
  });
  it('still maps other fields to their own page', () => {
    expect(slugs('SES', { fromName: 'x', sesRegion: 'y' })).toEqual(['delivery', 'sender']);
  });
});
