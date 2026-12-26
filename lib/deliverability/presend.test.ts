import { describe, expect, it } from 'vitest';
import { blocksContent, composerChecks, hasBlock, runPresendChecks, type PresendInput } from './presend';
import type { DomainCheckItem } from '@/lib/email/domain-check';

const domain = (states: Partial<Record<DomainCheckItem['key'], DomainCheckItem['state']>>): DomainCheckItem[] =>
  (['spf', 'dkim', 'dmarc'] as const).map((key) => ({ key, label: key, detail: '', state: states[key] ?? 'pass' }));

const clean: PresendInput = {
  subject: 'Hello {{firstName}}',
  previewText: 'A short summary',
  html: '<p>Hi there. <a href="https://example.com/post">Read</a></p>',
  renderedHtml: '<p>Hi there.</p>',
  fromEmail: 'me@example.com',
  knownMergeFields: ['firstName', 'city', 'custom.city'],
  domainChecks: domain({}),
};

const run = (over: Partial<PresendInput> = {}) => runPresendChecks({ ...clean, ...over });
const summary = (over: Partial<PresendInput>) => run(over).map((c) => `${c.id}:${c.severity}`);

describe('runPresendChecks', () => {
  it('a clean email has no checks', () => {
    expect(run()).toEqual([]);
  });

  it('size', () => {
    expect(summary({ renderedHtml: 'a'.repeat(100_001) })).toEqual(['size:block']);
    expect(summary({ renderedHtml: 'a'.repeat(100_000) })).toEqual([]);
    // Bytes, not characters.
    expect(summary({ renderedHtml: 'é'.repeat(50_001) })).toEqual(['size:block']);
  });

  it('subject_missing', () => {
    expect(summary({ subject: '   ' })).toEqual(['subject_missing:block']);
  });

  it('merge_unknown', () => {
    expect(summary({ html: '<p>{{frstName}}</p>' })).toEqual(['merge_unknown:block']);
    expect(summary({ subject: 'Hi {{nope}}' })).toEqual(['merge_unknown:block']);
    expect(summary({ previewText: 'Hi {{custom.nope}}' })).toEqual(['merge_unknown:block']);
    expect(run({ html: '<p>{{frstName}}</p>' })[0].message).toContain('{{frstName}}');
    expect(summary({ html: '<p>{{ FIRSTNAME }} {{City}} {{ custom.city }}</p>' })).toEqual([]);
  });

  it('skips merge_unknown when the fields could not be read', () => {
    expect(summary({ html: '<p>{{nope}}</p>', knownMergeFields: null })).toEqual([]);
  });

  it('only warns about an unknown field when not every contact was read', () => {
    expect(summary({ html: '<p>{{nope}}</p>', mergeFieldsPartial: true })).toEqual(['merge_unknown:warn']);
  });

  it('dmarc_missing', () => {
    expect(summary({ domainChecks: domain({ dmarc: 'fail' }) })).toEqual(['dmarc_missing:block']);
    expect(summary({ domainChecks: domain({ dmarc: 'unknown' }) })).toEqual([]);
    expect(summary({ domainChecks: null })).toEqual([]);
  });

  it('spf_or_dkim', () => {
    expect(summary({ domainChecks: domain({ spf: 'fail' }) })).toEqual(['spf_or_dkim:warn']);
    expect(summary({ domainChecks: domain({ dkim: 'fail', spf: 'fail' }) })).toEqual(['spf_or_dkim:warn']);
    expect(summary({ domainChecks: domain({ dkim: 'unknown' }) })).toEqual([]);
  });

  it('subject_long', () => {
    expect(summary({ subject: 'a'.repeat(121) })).toEqual(['subject_long:warn']);
    expect(summary({ subject: 'a'.repeat(120) })).toEqual([]);
  });

  it('preview_missing', () => {
    expect(summary({ previewText: null })).toEqual(['preview_missing:warn']);
    expect(summary({ previewText: '  ' })).toEqual(['preview_missing:warn']);
  });

  it('image_only', () => {
    const img = '<img src="https://example.com/a.png" alt="">';
    expect(summary({ html: `<p>Look</p>${img}` })).toEqual(['image_only:warn']);
    // Link addresses are not visible text.
    expect(summary({ html: `<a href="https://example.com/${'x'.repeat(600)}">${img}</a>` })).toEqual(['image_only:warn']);
    expect(summary({ html: `<p>${'word '.repeat(120)}</p>${img}` })).toEqual([]);
    expect(summary({ html: '<p>Look</p>' })).toEqual([]);
  });

  it('shortener', () => {
    for (const host of ['bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'ow.ly', 'is.gd', 'buff.ly']) {
      expect(summary({ html: `<a href="https://${host}/x">x</a>` })).toEqual(['shortener:warn']);
    }
    expect(summary({ html: '<a href="https://www.BIT.ly/x">x</a>' })).toEqual(['shortener:warn']);
    expect(summary({ html: '<a href="https://rabbit.co/bit.ly">x</a>' })).toEqual([]);
  });

  it('http_link', () => {
    expect(summary({ html: "<a class='b' href='http://example.com'>x</a>" })).toEqual(['http_link:warn']);
    expect(summary({ html: '<p>Type http:// first</p>' })).toEqual([]);
  });

  it('hasBlock is true only with a blocking check', () => {
    expect(hasBlock(run({ previewText: null }))).toBe(false);
    expect(hasBlock(run({ subject: '' }))).toBe(true);
  });
});

describe('check copy and filtering', () => {
  it('sends people to Settings → Domain for DNS records', () => {
    const checks = run({ domainChecks: domain({ dmarc: 'fail', spf: 'fail' }) });
    expect(checks.map((c) => c.message)).toEqual([
      'Add a DMARC record for example.com. See Settings → Domain.',
      'SPF or DKIM is not set up for example.com. See Settings → Domain.',
    ]);
  });

  it('only warns for braces that are not a field name', () => {
    expect(summary({ html: '<p>{{#if x}} {{ price | money }} {{/if}}</p>' })).toEqual(['merge_literal:warn']);
    expect(summary({ html: '<p>{{#if x}} {{nope}} {{città}}</p>' })).toEqual(['merge_literal:warn', 'merge_unknown:block']);
    expect(run({ html: '<p>{{città}}</p>' })[0].severity).toBe('block');
  });

  it('keeps empty-field checks out of an untouched composer', () => {
    const checks = run({ subject: '', previewText: null, renderedHtml: 'a'.repeat(100_001) });
    expect(composerChecks(checks, false).map((c) => c.id)).toEqual(['size']);
    expect(composerChecks(checks, true)).toEqual(checks);
  });

  it('knows when a block is about content a resend cannot edit', () => {
    expect(blocksContent(run({ renderedHtml: 'a'.repeat(100_001) }))).toBe(true);
    expect(blocksContent(run({ html: '<p>{{nope}}</p>' }))).toBe(true);
    expect(blocksContent(run({ subject: '' }))).toBe(false);
  });
});
