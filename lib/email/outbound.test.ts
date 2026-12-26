import { describe, it, expect } from 'vitest';
import { createOutbox, type DeliveryLog, type DeliveryOrigin } from './outbound';
import type { Envelope, Transport } from './delivery';

function memoryOutbox(opts: { failWith?: string; trackOpens?: boolean; trackClicks?: boolean; provider?: string; companyName?: string } = {}) {
  const sent: Envelope[] = [];
  const logs = new Map<string, { origin: DeliveryOrigin; contactId: string | null; status: string; error?: string }>();
  let seq = 0;

  const transport: Transport = {
    provider: 'MEMORY',
    async send(envelope) {
      sent.push(envelope);
      return opts.failWith
        ? { ok: false, provider: 'MEMORY', error: opts.failWith }
        : { ok: true, provider: 'MEMORY', messageId: `m${sent.length}` };
    },
  };
  const log: DeliveryLog = {
    async open({ origin, contactId }) {
      const id = `log${++seq}`;
      logs.set(id, { origin, contactId, status: 'PENDING' });
      return id;
    },
    async close(id, outcome) {
      const row = logs.get(id)!;
      row.status = outcome.ok ? 'SENT' : 'FAILED';
      row.error = outcome.error;
    },
  };

  const outbox = createOutbox({
    transport,
    log,
    baseUrl: 'https://mail.test',
    companyName: opts.companyName,
    trackOpens: opts.trackOpens ?? true,
    trackClicks: opts.trackClicks ?? false,
  });
  return { outbox, sent, logs };
}

const alex = { contactId: 'c1', email: 'alex@example.com', firstName: 'Alex', customFields: { plan: 'pro' } };
const sequence: DeliveryOrigin = { kind: 'SEQUENCE', sequenceEmailId: 'se1', sequenceId: 'seq1' };

describe('Outbound Email module', () => {
  it('personalizes subject and body', async () => {
    const { outbox, sent } = memoryOutbox();
    await outbox.deliver(alex, { subject: 'Hi {{firstName}}', html: '<p>Plan: {{plan}}</p>' }, sequence);
    expect(sent[0].subject).toBe('Hi Alex');
    expect(sent[0].html).toContain('Plan: pro');
  });

  it('adds an unsubscribe footer when the body has none', async () => {
    const { outbox, sent } = memoryOutbox();
    await outbox.deliver(alex, { subject: 's', html: '<html><body><p>raw</p></body></html>' }, sequence);
    expect(sent[0].html).toContain('/api/unsubscribe?email=alex%40example.com');
    expect(sent[0].html.indexOf('Unsubscribe')).toBeLessThan(sent[0].html.indexOf('</body>'));
  });

  it('sends a plain-text part with the personalized body and the same unsubscribe link as the HTML', async () => {
    const { outbox, sent } = memoryOutbox();
    await outbox.deliver(alex, { subject: 's', html: '<html><body><p>Plan: {{plan}}</p></body></html>' }, sequence);
    const htmlLink = sent[0].html.match(/href="([^"]*\/api\/unsubscribe[^"]*)"/)?.[1].replace(/&amp;/g, '&');
    expect(htmlLink).toBeTruthy();
    expect(sent[0].text).toContain('Plan: pro');
    expect(sent[0].text).toContain(`Unsubscribe (${htmlLink})`);
    expect(sent[0].text).not.toContain('<');
  });

  it('does not add a second footer when the body already links unsubscribe', async () => {
    const { outbox, sent } = memoryOutbox();
    await outbox.deliver(alex, { subject: 's', html: '<a href="{{unsubscribeUrl}}">Leave</a>' }, sequence);
    expect(sent[0].html.match(/api\/unsubscribe/g)).toHaveLength(1);
  });

  it('tracks opens for every origin with the log id', async () => {
    const { outbox, sent } = memoryOutbox();
    const res = await outbox.deliver(alex, { subject: 's', html: '<p>x</p>' }, { kind: 'WORKFLOW', workflowRunId: 'r1', workflowId: 'w1' });
    expect(sent[0].html).toContain(`https://mail.test/api/track/open/${res.trackingId}`);
  });

  it('omits the pixel when open tracking is off', async () => {
    const { outbox, sent } = memoryOutbox({ trackOpens: false });
    await outbox.deliver(alex, { subject: 's', html: '<p>x</p>' }, sequence);
    expect(sent[0].html).not.toContain('/api/track/open/');
  });

  it('routes links through the click tracker when click tracking is on', async () => {
    process.env.AUTH_SECRET = 'test-secret-for-outbound';
    process.env.NEXT_PUBLIC_APP_URL = 'https://mail.test';
    const { outbox, sent } = memoryOutbox({ trackClicks: true });
    const res = await outbox.deliver(alex, { subject: 's', html: '<a href="https://example.com/offer">Offer</a>' }, sequence);
    expect(sent[0].html).toContain(`https://mail.test/api/track/click/${res.trackingId}?u=https%3A%2F%2Fexample.com%2Foffer`);
    // The unsubscribe link in the footer stays a direct, signed link.
    expect(sent[0].html).toMatch(/href="https:\/\/[^"/]+\/api\/unsubscribe\?email=alex%40example\.com&amp;m=log1&amp;s=[\w-]{22}"/);
  });

  it('adds a one-click List-Unsubscribe header', async () => {
    process.env.AUTH_SECRET = 'test-secret-for-outbound';
    const { outbox, sent } = memoryOutbox();
    const res = await outbox.deliver(alex, { subject: 's', html: '<p>x</p>' }, sequence);
    expect(sent[0].headers?.['List-Unsubscribe']).toMatch(
      new RegExp(`^<https://mail\\.test/api/unsubscribe\\?email=alex%40example\\.com&m=${res.trackingId}&s=[\\w-]{22}>$`)
    );
    expect(sent[0].headers?.['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
  });

  it.each([
    [{ kind: 'CAMPAIGN', broadcastRecipientId: 'r1', broadcastId: 'b1' }, 'b1:campaign:mail-test:emailkit'],
    [sequence, 'seq1:sequence:mail-test:emailkit'],
    [{ kind: 'WORKFLOW', workflowRunId: 'run1', workflowId: 'w1' }, 'w1:workflow:mail-test:emailkit'],
  ] as [DeliveryOrigin, string][])('sends Feedback-ID and List-Id for %o', async (origin, id) => {
    const { outbox, sent } = memoryOutbox({ companyName: 'Acme' });
    await outbox.deliver(alex, { subject: 's', html: '<p>x</p>' }, origin);
    expect(sent[0].headers?.['Feedback-ID']).toBe(id);
    expect(sent[0].headers?.['List-Id']).toBe('Acme <newsletter.mail-test>');
    expect(sent[0].headers?.['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
  });

  it('leaves links untouched when click tracking is off', async () => {
    const { outbox, sent } = memoryOutbox();
    await outbox.deliver(alex, { subject: 's', html: '<a href="https://example.com/offer">Offer</a>' }, sequence);
    expect(sent[0].html).toContain('href="https://example.com/offer"');
  });

  it('records the outcome against the origin', async () => {
    const { outbox, logs } = memoryOutbox({ failWith: 'boom' });
    const res = await outbox.deliver(alex, { subject: 's', html: '<p>x</p>' }, sequence);
    expect(res.ok).toBe(false);
    expect(logs.get(res.trackingId)).toEqual({ origin: sequence, contactId: 'c1', status: 'FAILED', error: 'boom' });
  });
});

describe('preview text', () => {
  it('goes out as a hidden preheader', async () => {
    const { outbox, sent } = memoryOutbox();
    await outbox.deliver(alex, { subject: 's', html: '<p>x</p>', previewText: 'For {{firstName}}' }, sequence);
    expect(sent[0].html).toContain('mso-hide:all">For Alex');
  });
});
