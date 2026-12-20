import { describe, expect, it } from 'vitest';
import { coveredMinutes, duration, statusWithoutIncident, historyForTool, parseRangeDays, parseSince, verdictForTool } from '../../src/domain/mcp-text';
import type { Finding } from '../../src/domain/match';
import type { VendorIncident } from '../../src/domain/types';

const now = new Date('2026-12-17T12:00:00Z');

describe('parseSince', () => {
  it('reads empty, relative and ISO times', () => {
    expect(parseSince('', now)).toEqual({ ok: true, value: now });
    expect(parseSince('20m', now)).toEqual({ ok: true, value: new Date('2026-12-17T11:40:00Z') });
    expect(parseSince('2 hours ago', now)).toEqual({ ok: true, value: new Date('2026-12-17T10:00:00Z') });
    expect(parseSince('1d', now)).toEqual({ ok: true, value: new Date('2026-12-16T12:00:00Z') });
    expect(parseSince('2026-12-17T09:30:00Z', now)).toEqual({ ok: true, value: new Date('2026-12-17T09:30:00Z') });
  });

  it('refuses nonsense, the future and more than 90 days back', () => {
    expect(parseSince('yesterday-ish', now).ok).toBe(false);
    expect(parseSince('2026-12-18T12:00:00Z', now).ok).toBe(false);
    expect(parseSince('91d', now).ok).toBe(false);
    expect(parseSince('200000000d', now)).toEqual({ ok: false, error: 'Only the last 90 days can be checked.' });
    expect(parseSince('5', now)).toMatchObject({ ok: false, error: expect.stringContaining('is not a time') });
  });
});

describe('parseRangeDays', () => {
  it('defaults to 30, caps at 90, refuses nonsense', () => {
    expect(parseRangeDays(undefined)).toEqual({ ok: true, value: 30 });
    expect(parseRangeDays('7d')).toEqual({ ok: true, value: 7 });
    expect(parseRangeDays(12)).toEqual({ ok: true, value: 12 });
    expect(parseRangeDays('365 days')).toEqual({ ok: true, value: 90 });
    expect(parseRangeDays('0').ok).toBe(false);
    expect(parseRangeDays('last quarter').ok).toBe(false);
  });
});

const inc = (id: string, startedAt: string, resolvedAt: string | null, impact: VendorIncident['impact'] = 'minor'): VendorIncident => ({
  id,
  name: `Incident ${id}`,
  status: resolvedAt ? 'resolved' : 'investigating',
  impact,
  createdAt: startedAt,
  startedAt,
  updatedAt: resolvedAt ?? startedAt,
  resolvedAt,
  url: `https://status.example.com/incidents/${id}`,
  componentIds: [],
  updates: [],
});

describe('historyForTool', () => {
  const vendor = { name: 'Twilio', statusPageUrl: 'https://status.twilio.com' };

  it('lists incidents in range newest first with total open minutes, skipping notices', () => {
    const text = historyForTool(
      vendor,
      [
        inc('old', '2026-10-01T00:00:00Z', '2026-10-01T01:00:00Z'),
        inc('a', '2026-12-10T10:00:00Z', '2026-12-10T10:45:00Z', 'major'),
        inc('b', '2026-12-17T11:30:00Z', null),
        { ...inc('notice', '2026-12-15T10:00:00Z', null, 'none'), name: 'Our status page has moved' },
        inc('maint', '2026-12-14T10:00:00Z', '2026-12-14T12:00:00Z', 'maintenance'),
      ],
      30,
      now,
    );
    expect(text).toContain('2 incidents open during the period (1 minor, 1 major). At least one incident was open for 1 h 15 min (75 minutes');
    expect(text.indexOf('Incident b')).toBeLessThan(text.indexOf('Incident a'));
    expect(text).toContain('https://status.example.com/incidents/a');
    expect(text).not.toContain('Incident old');
    expect(text).not.toContain('notice');
    expect(text).not.toContain('maint');
  });

  it('prints start times in UTC when the vendor sends a local offset', () => {
    const text = historyForTool(vendor, [inc('pst', '2026-12-17T13:49:00-08:00', null)], 7, new Date('2026-12-17T22:16:00Z'));
    expect(text).toContain('- 2026-12-17 21:49 UTC "Incident pst"');
    expect(text).toContain('open 27 min so far');
  });

  it('counts an incident that started before the window only from the window start', () => {
    const text = historyForTool(vendor, [inc('long', '2026-12-01T00:00:00Z', '2026-12-11T12:00:00Z')], 7, now);
    expect(text).toContain('1 incident open during the period');
    expect(text).toContain('(1440 minutes,');
    expect(text).toContain('resolved after 10 d 12 h');
  });

  it('leaves days before the stored history out of the share, and says so', () => {
    const list = [inc('c', '2026-12-16T12:00:00Z', '2026-12-17T00:00:00Z')];
    const text = historyForTool(vendor, list, 30, now, '2026-12-15T12:00:00Z');
    expect(text).toContain('(720 minutes, 25.0% of the period)');
    expect(text).toContain('complete only from 2026-12-15');
    expect(historyForTool(vendor, list, 1, now, '2026-12-15T12:00:00Z')).not.toContain('complete only');
  });

  it('treats a resolve time in the future as still open', () => {
    const text = historyForTool(vendor, [inc('f', '2026-12-17T11:00:00Z', '2026-12-17T15:00:00Z')], 7, now);
    expect(text).toContain('open 1 h so far');
    expect(text).not.toContain('resolved after');
  });

  it('says plainly when nothing is recorded', () => {
    expect(historyForTool(vendor, [], 7, now)).toContain('no incidents recorded');
  });
});

describe('coveredMinutes', () => {
  const t = (h: number) => Date.parse('2026-12-17T00:00:00Z') + h * 3600_000;
  it('counts overlapping incidents once', () => {
    expect(coveredMinutes([[t(0), t(2)], [t(1), t(3)], [t(5), t(6)]])).toBe(240);
    expect(coveredMinutes([[t(0), t(10)], [t(2), t(3)]])).toBe(600);
    expect(coveredMinutes([])).toBe(0);
  });

  it('never reports more time than the window in the history', () => {
    const many = Array.from({ length: 40 }, (_, k) => inc(String(k), '2026-11-20T00:00:00Z', null));
    const text = historyForTool({ name: 'Twilio', statusPageUrl: 'https://status.twilio.com' }, many, 30, now);
    expect(text).toContain('40 incidents open during the period');
    expect(text).toMatch(/\((\d+) minutes, (100\.0|\d{1,2}\.\d)% of the period\)/);
  });
});

describe('duration', () => {
  it('reads naturally', () => {
    expect(duration(45)).toBe('45 min');
    expect(duration(260)).toBe('4 h 20 min');
    expect(duration(4740)).toBe('3 d 7 h');
  });
});

describe('verdictForTool', () => {
  it('puts the vendor link next to each finding', () => {
    const f: Finding = {
      kind: 'service', vendorId: 'twilio', vendorName: 'Twilio', incidentId: 'x', incidentName: 'SMS delays',
      url: 'https://status.twilio.com/incidents/x', impact: 'major', status: 'investigating',
      startedAt: '2026-12-17T11:50:00Z', resolvedAt: null, minutesBeforeAlert: 10, componentNames: ['SMS'], services: [{ id: 's1', name: 'Login', ownerTeam: null }],
    };
    const text = verdictForTool({ service: 'Login', at: '2026-12-17T12:00:00Z', verdict: 'likely-upstream', title: 'Likely upstream', headline: 'Twilio reports trouble.', findings: [f], vendorsChecked: ['Twilio'], staleVendors: [] });
    expect(text).toContain('Verdict for service "Login"');
    expect(text).toContain('https://status.twilio.com/incidents/x');
    expect(text).toContain('10 minutes before the time checked');
    expect(text).not.toContain('alert');
  });
});

describe('statusWithoutIncident', () => {
  const comp = (id: string, name: string, status: 'operational' | 'partial_outage') => ({ id, name, status, groupId: null, isGroup: false, position: 0 });
  const cf = {
    name: 'Cloudflare',
    statusPageUrl: 'https://www.cloudflarestatus.com',
    indicator: 'minor' as const,
    description: 'Minor Service Outage',
    components: [comp('a', 'Lagos, Nigeria - (LOS)', 'partial_outage'), comp('b', 'CDN', 'operational')],
    mappedIds: new Set<string>(),
  };

  it('mentions a vendor showing trouble with no matching incident, naming degraded components', () => {
    const [note] = statusWithoutIncident([cf], new Set());
    expect(note).toContain('Cloudflare\'s status page says "Minor Service Outage" right now but has no incident posted');
    expect(note).toContain('none mapped to your services): Lagos, Nigeria - (LOS)');
  });

  it('says when a degraded component is mapped, and stays quiet for healthy vendors or ones already in the findings', () => {
    expect(statusWithoutIncident([{ ...cf, mappedIds: new Set(['a']) }], new Set())[0]).toContain('mapped to your services: Lagos');
    expect(statusWithoutIncident([{ ...cf, indicator: 'none' }], new Set())).toEqual([]);
    expect(statusWithoutIncident([cf], new Set(['Cloudflare']))).toEqual([]);
  });
});
