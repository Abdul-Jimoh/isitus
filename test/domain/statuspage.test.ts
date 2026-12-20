import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  StatusPageFormatError,
  groupComponents,
  leafComponents,
  isIncident,
  isNotice,
  isRetiredPage,
  parseIncident,
  parseIncidents,
  parseSummary,
} from '../../src/domain/statuspage';

const fixture = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8'));

describe('parseSummary on real responses', () => {
  it('reads GitHub (Statuspage, flat components)', () => {
    const s = parseSummary(fixture('github-summary.json'));
    expect(s.pageId).toBe('kctbh9vrtdwd');
    expect(s.name).toBe('GitHub');
    expect(s.components.length).toBe(12);
    expect(s.components.find((c) => c.name === 'Actions')?.id).toBe('br0l2tvcx85d');
    expect(s.components.every((c) => !c.isGroup)).toBe(true);
  });

  it('reads Twilio (Statuspage, grouped components)', () => {
    const s = parseSummary(fixture('twilio-summary.json'));
    const groups = s.components.filter((c) => c.isGroup);
    expect(groups.length).toBe(28);
    expect(leafComponents(s.components).length).toBe(s.components.length - 28);
  });

  it('reads OpenAI (Statuspage-compatible API, ULID ids)', () => {
    const s = parseSummary(fixture('openai-summary.json'));
    expect(s.name).toBe('OpenAI');
    expect(s.components.length).toBeGreaterThan(0);
  });

  it('rejects responses that are not a status summary', () => {
    expect(() => parseSummary({})).toThrow(StatusPageFormatError);
    expect(() => parseSummary({ page: { id: 'x', name: 'y' } })).toThrow(/components/);
    expect(() => parseSummary('<html>')).toThrow(StatusPageFormatError);
  });
});

describe('parseIncidents on real responses', () => {
  it('reads GitHub incidents with components and shortlinks', () => {
    const incidents = parseIncidents(fixture('github-incidents.json'), 'https://www.githubstatus.com');
    expect(incidents.length).toBe(50);
    expect(incidents.every((i) => i.url.startsWith('https://'))).toBe(true);
    expect(incidents.some((i) => i.componentIds.includes('br0l2tvcx85d'))).toBe(true);
    for (const i of incidents) expect(Date.parse(i.startedAt)).not.toBeNaN();
  });

  it('builds incident links for OpenAI, which has no shortlinks or components', () => {
    const incidents = parseIncidents(fixture('openai-incidents.json'), 'https://status.openai.com/');
    expect(incidents.length).toBeGreaterThan(0);
    for (const i of incidents) {
      expect(i.url).toBe(`https://status.openai.com/incidents/${i.id}`);
      expect(i.componentIds).toEqual([]);
    }
  });
});

describe('groupComponents', () => {
  it('keeps every Twilio leaf exactly once, under its group', () => {
    const s = parseSummary(fixture('twilio-summary.json'));
    const grouped = groupComponents(s.components);
    const leaves = grouped.flatMap((g) => g.components.map((c) => c.id));
    expect(new Set(leaves).size).toBe(leaves.length);
    expect(leaves.length).toBe(leafComponents(s.components).length);
    for (const g of grouped) if (g.group) for (const c of g.components) expect(c.groupId).toBe(g.group.id);
  });

  it('never loses or duplicates a leaf for arbitrary component lists', () => {
    const comp = fc.record({
      id: fc.string({ minLength: 1, maxLength: 4 }),
      name: fc.string(),
      status: fc.constant('operational' as const),
      groupId: fc.option(fc.string({ minLength: 1, maxLength: 4 }), { nil: null }),
      isGroup: fc.boolean(),
      position: fc.integer(),
    });
    fc.assert(
      fc.property(fc.uniqueArray(comp, { selector: (c) => c.id }), (cs) => {
        const leaves = groupComponents(cs).flatMap((g) => g.components.map((c) => c.id));
        expect(leaves.sort()).toEqual(leafComponents(cs).map((c) => c.id).sort());
      }),
    );
  });
});

describe('active incident links', () => {
  it('builds a link from the page URL when an active incident has no shortlink (OpenAI-style pages)', () => {
    // Real OpenAI summary with one of its real past incidents placed in the active list.
    const summary = fixture('openai-summary.json') as Record<string, unknown>;
    const past = (fixture('openai-incidents.json') as { incidents: Record<string, unknown>[] }).incidents[0]!;
    expect(past.shortlink).toBeUndefined();
    const s = parseSummary({ ...summary, incidents: [past] });
    expect(s.activeIncidents[0]!.url).toBe(`${s.url.replace(/\/+$/, '')}/incidents/${past.id}`);
    expect(s.activeIncidents[0]!.url.startsWith('https://')).toBe(true);
  });
});

describe('isNotice', () => {
  it('treats real outages rated "no impact" as incidents, from the vendors\' own history', () => {
    const jira = parseIncidents(fixture('jira-software-incidents.json'), 'https://jira-software.status.atlassian.com');
    const sentry = parseIncidents(fixture('sentry-incidents.json'), 'https://status.sentry.io');
    for (const name of ['Authentication service degraded.', 'Spans, logs and metrics ingestion stopped']) {
      const i = [...jira, ...sentry].find((x) => x.name === name)!;
      expect(i.impact).toBe('none');
      expect(isIncident(i, Date.parse(i.startedAt) + 5 * 60_000)).toBe(true);
    }
  });

  it('treats a pinned notice as a notice, by its wording or by staying open for days', () => {
    const base = { impact: 'none' as const, componentIds: [], resolvedAt: null, startedAt: '2026-11-04T00:00:00Z', updates: [] };
    expect(isNotice({ ...base, name: 'Cloudflare Status is available at www.cloudflarestatus.com' })).toBe(true);
    expect(isNotice({ ...base, name: 'Elevated errors' }, Date.parse('2026-11-04T01:00:00Z'))).toBe(false);
    expect(isNotice({ ...base, name: 'Elevated errors' }, Date.parse('2026-11-10T00:00:00Z'))).toBe(true);
    expect(isNotice({ ...base, impact: 'minor', name: 'Our status page has moved' })).toBe(false);
  });
});

describe('isRetiredPage', () => {
  // The notice pinned on Cloudflare's old statuspage.io address, read on 2026-12-19.
  const notice = (impact: string, body: string) =>
    parseIncident({ id: 'n', name: 'Cloudflare Status is available at www.cloudflarestatus.com', status: 'monitoring', impact, created_at: '2026-11-04T15:39:33.361Z',
      incident_updates: [{ status: 'monitoring', created_at: '2026-11-04T15:39:33.361Z', body }] }, 0);
  const real = 'Cloudflare Status is available at https://www.cloudflarestatus.com. This legacy statuspage.io page is no longer updated.';
  it('recognises a pinned move notice', () => {
    expect(isRetiredPage([notice('none', real)])).toBe(true);
  });
  it('ignores ordinary notices and real incidents', () => {
    expect(isRetiredPage([notice('none', 'Welcome to our status page.')])).toBe(false);
    expect(isRetiredPage([notice('minor', 'Balances are no longer updated in real time.')])).toBe(false);
  });
});
