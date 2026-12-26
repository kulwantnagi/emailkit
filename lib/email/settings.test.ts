import { htmlToText } from './plain-text';
import { describe, expect, it } from 'vitest';
import {
  EMPTY_SETTINGS,
  secretHint,
  senderAddressMissing,
  setupChecklist,
  toSettingsForm,
  validateSettings,
} from './settings';
import { formatSenderAddress, renderForRecipient } from './render';

const valid = {
  ...EMPTY_SETTINGS,
  fromName: 'Acme Studio',
  fromEmail: 'news@example.com',
  sesAccessKeyId: 'AKIA123',
  sesSecretAccessKey: 'secret',
};

describe('toSettingsForm', () => {
  it('trims, lowercases addresses and falls back to defaults', () => {
    const form = toSettingsForm({ provider: 'SMTP', fromEmail: ' News@Example.COM ', sesRegion: '', trackOpens: false });
    expect(form.provider).toBe('SES');
    expect(form.fromEmail).toBe('news@example.com');
    expect(form.sesRegion).toBe('us-east-1');
    expect(form.trackOpens).toBe(false);
    expect(toSettingsForm(null)).toEqual(EMPTY_SETTINGS);
  });
});

describe('validateSettings', () => {
  it('accepts a complete SES configuration', () => {
    expect(validateSettings(valid)).toEqual({});
  });

  it('requires sender identity and rejects bad addresses', () => {
    const errors = validateSettings({ ...valid, fromName: '', fromEmail: 'nope', replyTo: 'also nope' });
    expect(Object.keys(errors).sort()).toEqual(['fromEmail', 'fromName', 'replyTo']);
  });

  it('only requires the credentials of the selected provider', () => {
    expect(Object.keys(validateSettings({ ...valid, sesSecretAccessKey: '', sesRegion: 'virginia' })).sort()).toEqual([
      'sesRegion',
      'sesSecretAccessKey',
    ]);
    expect(validateSettings({ ...valid, provider: 'RESEND', sesAccessKeyId: '' })).toEqual({
      resendApiKey: 'Enter the Resend API key.',
    });
    expect(validateSettings({ ...valid, provider: 'BREVO', brevoApiKey: 'xkeysib-1', sesAccessKeyId: '' })).toEqual({});
  });
});

describe('saved secrets', () => {
  it('accept a blank key when one is already saved, and hint only the ending', () => {
    const blank = { ...valid, sesSecretAccessKey: '' };
    expect(validateSettings(blank).sesSecretAccessKey).toBeDefined();
    expect(validateSettings(blank, { sesSecretAccessKey: 'wxyz' })).toEqual({});
    expect(secretHint('abcdefghijklmnop')).toBe('mnop');
    expect(secretHint('short')).toBe('');
    expect(secretHint(null)).toBeUndefined();
  });

  it('allows 0 (Automatic) for every provider', () => {
    expect(validateSettings({ ...valid, provider: 'SES', sendBatchSize: 0 }).sendBatchSize).toBeUndefined();
    expect(validateSettings({ ...valid, provider: 'RESEND', resendApiKey: 're_x', sendBatchSize: 0 }).sendBatchSize).toBeUndefined();
    expect(validateSettings({ ...valid, provider: 'BREVO', brevoApiKey: 'xkeysib-x', sendBatchSize: 0 }).sendBatchSize).toBeUndefined();
    expect(toSettingsForm({ sendBatchSize: 0 }).sendBatchSize).toBe(0);
  });

  it('rejects an impossible batch size', () => {
    expect(validateSettings({ ...valid, sendBatchSize: -1 }).sendBatchSize).toBeDefined();
    expect(validateSettings({ ...valid, sendBatchSize: 501 }).sendBatchSize).toBeDefined();
    expect(toSettingsForm({ sendBatchSize: 'abc' }).sendBatchSize).toBe(40);
  });
});

describe('setupChecklist', () => {
  it('reports what is done and marks the postal address as recommended', () => {
    const items = setupChecklist({ ...valid, sesAccessKeyId: '' });
    expect(items.map((i) => [i.key, i.done, i.required])).toEqual([
      ['provider', false, true],
      ['sender', true, true],
      ['address', false, false],
    ]);
    const done = setupChecklist({ ...valid, companyName: 'Acme', companyAddress: '1 Road' });
    expect(done.every((i) => i.done)).toBe(true);
  });
});

describe('sender address in emails', () => {
  it('joins company name and address lines', () => {
    expect(formatSenderAddress('Acme', '1 Road\nPune 411001\n')).toBe('Acme · 1 Road · Pune 411001');
    expect(formatSenderAddress(null, '')).toBe('');
  });

  it('is added before </body>, escaped, and left out when empty', () => {
    const message = { subject: 's', html: '<html><body><p>Hi</p></body></html>' };
    const opts = { trackingId: 't', baseUrl: 'https://mail.test', trackOpens: false };
    const withAddress = renderForRecipient(message, { email: 'a@b.co' }, { ...opts, senderAddress: 'A & B <Ltd> · {{email}}' });
    expect(withAddress.html).toContain('A &amp; B &lt;Ltd&gt; · {{email}}');
    expect(withAddress.html.indexOf('A &amp; B')).toBeLessThan(withAddress.html.indexOf('</body>'));
    expect(renderForRecipient(message, { email: 'a@b.co' }, opts).html).not.toContain('A &amp; B');
  });
});

describe('senderAddressMissing', () => {
  it('needs a non-blank postal address', () => {
    expect(senderAddressMissing({ companyAddress: null })).toBe(true);
    expect(senderAddressMissing({ companyAddress: '  \n ' })).toBe(true);
    expect(senderAddressMissing({})).toBe(true);
    expect(senderAddressMissing({ companyAddress: '1 Road, Delhi' })).toBe(false);
  });
});

describe('header logo in emails', () => {
  const logo = { src: 'https://kit.x.co/api/brand/logo?v=1', alt: 'Acme "Co"', width: 180 };

  it('puts the logo straight after the body tag, before the content', () => {
    const { html } = renderForRecipient(
      { subject: 's', html: '<html><body style="margin:0"><p>Hi {{firstName}}</p></body></html>' },
      { email: 'a@x.co', firstName: 'Ana' },
      { trackingId: 't', baseUrl: 'https://kit.x.co', trackOpens: false, headerLogo: logo }
    );
    expect(html.indexOf('<body style="margin:0"><div')).toBeGreaterThan(-1);
    expect(html.indexOf('api/brand/logo')).toBeLessThan(html.indexOf('Hi Ana'));
    expect(html).toContain('alt="Acme &quot;Co&quot;" width="180"');
  });

  it('starts a body-less email with the logo and leaves emails without one unchanged', () => {
    const withLogo = renderForRecipient({ subject: 's', html: '<p>Hi</p>' }, { email: 'a@x.co' }, {
      trackingId: 't',
      baseUrl: '',
      trackOpens: false,
      headerLogo: logo,
    }).html;
    expect(withLogo.startsWith('<div style="max-width: 600px; margin: 0 auto; padding: 24px 0 16px')).toBe(true);
    const without = renderForRecipient({ subject: 's', html: '<p>Hi</p>' }, { email: 'a@x.co' }, {
      trackingId: 't',
      baseUrl: '',
      trackOpens: false,
    }).html;
    expect(without).not.toContain('api/brand/logo');
  });

  it('cannot be turned into a merge field by the alt text', () => {
    const { html } = renderForRecipient({ subject: 's', html: '<p>x</p>' }, { email: 'a@x.co', firstName: 'Ana' }, {
      trackingId: 't',
      baseUrl: '',
      trackOpens: false,
      headerLogo: { ...logo, alt: '{{firstName}}' },
    });
    expect(html).toContain('alt="{{firstName}}"');
  });
});

describe('preheader', () => {
  const opts = { trackingId: 't', baseUrl: 'https://mail.test', trackOpens: false, headerLogo: { src: 'https://x.co/l.png', alt: 'L', width: 100 } };
  const render = (previewText?: string | null) =>
    renderForRecipient({ subject: 's', html: '<html><body><p>Hi</p></body></html>', previewText }, { email: 'a@b.co', firstName: '<Ana>' }, opts).html;

  it('is hidden first in the body, merged and escaped once', () => {
    const html = render('News for {{firstName}} & "friends"');
    expect(html).toContain(
      '<body><div style="display:none;max-height:0;overflow:hidden;mso-hide:all">News for &lt;Ana&gt; &amp; &quot;friends&quot;&#847;&zwnj;&nbsp;'
    );
    expect(htmlToText(html)).not.toContain('News for');
  });

  it('is left out without preview text', () => {
    for (const previewText of [undefined, null, '', '  ']) expect(render(previewText)).not.toContain('mso-hide');
  });
});
