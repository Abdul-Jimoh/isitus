import { describe, expect, it } from 'vitest';
import { apiBase, resolveInput } from '../../src/domain/source';
import { CATALOGUE } from '../../src/catalogue/vendors';

describe('resolveInput', () => {
  it('maps a catalogue status URL to its page-id source', () => {
    const r = resolveInput('https://www.githubstatus.com/', CATALOGUE);
    expect(r).toMatchObject({ ok: true, source: { kind: 'statuspage', pageId: 'kctbh9vrtdwd' } });
    if (r.ok) expect(r.catalogue?.name).toBe('GitHub');
  });

  it('accepts a host without scheme or www', () => {
    expect(resolveInput('githubstatus.com', CATALOGUE)).toMatchObject({ ok: true });
    expect(resolveInput('status.twilio.com/history', CATALOGUE)).toMatchObject({ ok: true });
  });

  it('accepts a <pageId>.statuspage.io URL and a bare page id', () => {
    expect(resolveInput('https://abcdefgh1234.statuspage.io', CATALOGUE)).toEqual({
      ok: true,
      source: { kind: 'statuspage', pageId: 'abcdefgh1234' },
      catalogue: null,
    });
    expect(resolveInput('  ABCDEFGH1234 ', CATALOGUE)).toMatchObject({ ok: true, source: { pageId: 'abcdefgh1234' } });
  });

  it('accepts the current and the former address of a page that was renamed', () => {
    for (const input of ['https://status.claude.com', 'https://status.anthropic.com']) {
      const r = resolveInput(input, CATALOGUE);
      expect(r.ok && r.catalogue?.id).toBe('anthropic');
    }
  });

  it('keeps own-domain vendors on their own domain', () => {
    const r = resolveInput('status.openai.com', CATALOGUE);
    expect(r).toMatchObject({ ok: true, source: { kind: 'domain', domain: 'status.openai.com' } });
  });

  it('refuses domains the app may not call', () => {
    expect(resolveInput('https://status.example.com', CATALOGUE)).toEqual({
      ok: false,
      reason: 'domain-not-allowed',
      domain: 'status.example.com',
    });
    expect(resolveInput('', CATALOGUE)).toEqual({ ok: false, reason: 'empty' });
    expect(resolveInput('not a url', CATALOGUE)).toEqual({ ok: false, reason: 'unrecognised' });
  });
});

describe('catalogue', () => {
  it('has unique ids and page ids, and every source resolves to an https API base', () => {
    const ids = CATALOGUE.map((v) => v.id);
    expect(new Set(ids).size).toBe(ids.length);
    const pages = CATALOGUE.flatMap((v) => (v.source.kind === 'statuspage' ? [v.source.pageId] : []));
    expect(new Set(pages).size).toBe(pages.length);
    for (const v of CATALOGUE) expect(apiBase(v.source)).toMatch(/^https:\/\/[a-z0-9.-]+\/api\/v2$/);
  });
});

describe('apiBase', () => {
  it('reads a page that left Statuspage from its new domain, however it was added', () => {
    for (const input of ['https://www.cloudflarestatus.com', 'yh6f0r4529hb', 'https://yh6f0r4529hb.statuspage.io']) {
      const r = resolveInput(input, CATALOGUE);
      expect(r.ok && apiBase(r.source)).toBe('https://www.cloudflarestatus.com/api/v2');
    }
  });
});
