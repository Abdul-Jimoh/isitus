import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { isLongRunning, LONG_RUNNING, matchAlert, overlaps, WINDOW, type VendorEvidence } from '../../src/domain/match';
import { isNotice } from '../../src/domain/statuspage';
import { summarize } from '../../src/domain/summary';
import type { Service, VendorIncident } from '../../src/domain/types';

const services: Service[] = [
  { id: 'notif', name: 'Notifications', ownerTeam: 'Messaging team', jsmServiceId: null },
  { id: 'billing', name: 'Billing', ownerTeam: null, jsmServiceId: null },
];

const inc = (over: Partial<VendorIncident>): VendorIncident => ({
  id: 'i1',
  name: 'SMS delivery delays',
  status: 'investigating',
  impact: 'minor',
  createdAt: '2026-12-14T08:52:00.000Z',
  startedAt: '2026-12-14T08:52:00.000Z',
  updatedAt: '2026-12-14T08:52:00.000Z',
  resolvedAt: null,
  url: 'https://status.twilio.com/incidents/i1',
  componentIds: ['sms'],
  updates: [],
  ...over,
});

const twilio = (incidents: VendorIncident[], mapping: Record<string, string[]> = { sms: ['notif'] }): VendorEvidence => ({
  vendor: {
    id: 'sp-twilio',
    name: 'Twilio',
    statusPageUrl: 'https://status.twilio.com',
    source: { kind: 'statuspage', pageId: 'gpkpyklzq55q' },
    catalogueId: 'twilio',
    addedAt: '2026-12-13T00:00:00Z',
  },
  components: [
    { id: 'sms', name: 'SMS', status: 'degraded_performance', groupId: null, isGroup: false, position: 1 },
    { id: 'voice', name: 'Voice', status: 'operational', groupId: null, isGroup: false, position: 2 },
  ],
  mapping,
  incidents,
});

const alert = (at: string, serviceIds: string[] = ['notif']) => ({ at, serviceIds });

describe('matchAlert', () => {
  it('says likely upstream when a mapped component of an affected service is hit, with the brief example wording', () => {
    const r = matchAlert(alert('2026-12-14T08:58:00Z'), [twilio([inc({})])], services);
    expect(r.verdict).toBe('likely-upstream');
    const text = summarize(r);
    expect(text.title).toBe('Likely upstream');
    expect(text.headline).toBe(
      'Twilio reported "SMS delivery delays" 6 minutes before your first alert. It affects Notifications (owned by Messaging team).',
    );
    expect(text.evidence[0]).toContain('at 08:52 UTC, 6 minutes before your first alert');
    expect(text.evidence[0]).toContain('Affected: Notifications (owned by Messaging team), through SMS.');
    expect(text.evidence[0]).toContain('Vendor record: https://status.twilio.com/incidents/i1');
  });

  it('names only the mapped components a service is hit through, not every component of the incident', () => {
    const r = matchAlert(alert('2026-12-14T08:58:00Z'), [twilio([inc({ componentIds: ['voice', 'sms'] })])], services);
    expect(r.findings[0]!.componentNames).toEqual(['Voice', 'SMS']);
    expect(summarize(r).evidence[0]).toContain('through SMS.');
    expect(summarize(r).evidence[0]).not.toContain('Voice');
  });

  it('ignores vendors with nothing mapped: watched is not depended on', () => {
    const unmapped = twilio([inc({}), inc({ id: 'i2', componentIds: [] })], {});
    const r = matchAlert(alert('2026-12-14T08:58:00Z'), [unmapped], services);
    expect(r.verdict).toBe('no-vendor-issue');
    expect(r.findings).toEqual([]);
    expect(r.vendorsChecked).toBe(0);
    const text = summarize(r, { unlinked: ['Twilio'] });
    expect(text.title).toBe('Not checked');
    expect(text.headline).toContain('None of your vendors are linked to a service yet');
  });

  it('says partial when the vendor is down on a component not mapped to the affected services', () => {
    const r = matchAlert(alert('2026-12-14T08:58:00Z'), [twilio([inc({ componentIds: ['voice'] })])], services);
    expect(r.verdict).toBe('partial');
    expect(r.findings[0]!.kind).toBe('other-component');
  });

  it('says partial when the hit component serves a different service than the alert names', () => {
    const r = matchAlert(alert('2026-12-14T08:58:00Z', ['billing']), [twilio([inc({})])], services);
    expect(r.verdict).toBe('partial');
  });

  it('treats a vendor-wide incident with no components as likely upstream when the vendor serves the alert', () => {
    const r = matchAlert(alert('2026-12-14T08:58:00Z'), [twilio([inc({ componentIds: [] })])], services);
    expect(r.verdict).toBe('likely-upstream');
    expect(r.findings[0]!.kind).toBe('vendor-wide');
  });

  it('says no vendor issue when nothing overlaps, and ignores impact-none notices', () => {
    expect(matchAlert(alert('2026-12-14T08:58:00Z'), [twilio([])], services).verdict).toBe('no-vendor-issue');
    const notice = inc({ impact: 'none', componentIds: [], name: 'Scheduled update', startedAt: '2026-11-04T00:00:00Z' });
    const r = matchAlert(alert('2026-12-14T08:58:00Z'), [twilio([notice])], services);
    expect(r.verdict).toBe('no-vendor-issue');
    expect(summarize(r).headline).toContain('Your linked vendor did not report a problem');
  });

  it('counts a real outage the vendor rated "no impact", but not a pinned notice', () => {
    const real = inc({ impact: 'none', name: 'Authentication service degraded.' });
    expect(matchAlert(alert('2026-12-14T08:58:00Z'), [twilio([real])], services).verdict).toBe('likely-upstream');
    expect(summarize(matchAlert(alert('2026-12-14T08:58:00Z'), [twilio([real])], services)).evidence[0]).toContain('(no impact rating, investigating)');
    const moved = inc({ impact: 'none', componentIds: [], name: 'Our status page has moved', startedAt: '2026-12-14T08:00:00Z' });
    expect(matchAlert(alert('2026-12-14T08:58:00Z'), [twilio([moved])], services).verdict).toBe('no-vendor-issue');
  });

  it('says partial at most when the incident names only services that are not set up', () => {
    const r = matchAlert({ at: '2026-12-14T08:58:00Z', serviceIds: [], namesServices: true }, [twilio([inc({})])], services);
    expect(r.verdict).toBe('partial');
  });

  it('uses any mapped service when the alert names none', () => {
    const r = matchAlert(alert('2026-12-14T08:58:00Z', []), [twilio([inc({})])], services);
    expect(r.verdict).toBe('likely-upstream');
  });

  it('says partial, and why, when a minor incident on the service was open for hours before the alert', () => {
    // Real pattern: Twilio keeps single-carrier delays open for a day or more (36 of its last 45 incidents ran over 3 hours).
    const old = inc({ name: 'SMS Delivery Receipt Delays to Cogeno Canada', startedAt: '2026-12-13T08:00:00Z' });
    const r = matchAlert(alert('2026-12-14T08:58:00Z'), [twilio([old])], services);
    expect(r.verdict).toBe('partial');
    expect(r.findings[0]!.longRunning).toBe(true);
    const text = summarize(r);
    expect(text.title).toBe('Partial: vendor trouble that may not explain this');
    expect(text.headline).toBe(
      'Twilio has had "SMS Delivery Receipt Delays to Cogeno Canada" open since 25 hours before your first alert. It affects Notifications (owned by Messaging team), but a minor impact incident open that long may be unrelated. Check whether it matches what you see.',
    );
    expect(text.evidence[0]).toContain('It was open long before this incident, so it may be unrelated.');
  });

  it('still says likely upstream for a major incident open for hours, and for a fresh minor one beside an old one', () => {
    const at = '2026-12-14T08:58:00Z';
    const majorOld = inc({ impact: 'major', startedAt: '2026-12-14T02:00:00Z' });
    expect(matchAlert(alert(at), [twilio([majorOld])], services).verdict).toBe('likely-upstream');
    const fresh = inc({ id: 'fresh', name: 'SMS failures', startedAt: '2026-12-14T08:50:00Z' });
    const r = matchAlert(alert(at), [twilio([inc({ startedAt: '2026-12-13T08:00:00Z' }), fresh])], services);
    expect(r.verdict).toBe('likely-upstream');
    expect(r.findings.map((f) => f.incidentId)).toEqual(['fresh', 'i1']);
  });

  it('draws the long-running line at 3 hours for minor incidents and 3 days for any impact', () => {
    const h = 60;
    expect(LONG_RUNNING).toEqual({ minorMs: 3 * 3_600_000, anyMs: 3 * 86_400_000 });
    expect(isLongRunning({ impact: 'minor', minutesBeforeAlert: 3 * h })).toBe(false);
    expect(isLongRunning({ impact: 'minor', minutesBeforeAlert: 3 * h + 1 })).toBe(true);
    expect(isLongRunning({ impact: 'none', minutesBeforeAlert: 4 * h })).toBe(true);
    expect(isLongRunning({ impact: 'major', minutesBeforeAlert: 71 * h })).toBe(false);
    expect(isLongRunning({ impact: 'critical', minutesBeforeAlert: 72 * h + 1 })).toBe(true);
    expect(isLongRunning({ impact: 'minor', minutesBeforeAlert: -30 })).toBe(false);
  });

  it('counts a vendor post shortly after the alert, but not one long after or long resolved', () => {
    const at = Date.parse('2026-12-14T09:00:00Z');
    const after = (min: number) => new Date(at + min * 60_000).toISOString();
    expect(overlaps(inc({ startedAt: after(30) }), at)).toBe(true);
    expect(overlaps(inc({ startedAt: after(46) }), at)).toBe(false);
    expect(overlaps(inc({ startedAt: after(-120), resolvedAt: after(-10) }), at)).toBe(true);
    expect(overlaps(inc({ startedAt: after(-120), resolvedAt: after(-16) }), at)).toBe(false);
  });
});

describe('matchAlert properties', () => {
  const minute = 60_000;
  const base = Date.parse('2026-12-14T00:00:00Z');
  const arbIncident = fc.record({
    id: fc.string({ minLength: 1, maxLength: 4 }),
    startOffset: fc.integer({ min: -600, max: 600 }),
    duration: fc.option(fc.integer({ min: 0, max: 600 }), { nil: null }),
    impact: fc.constantFrom('none', 'minor', 'major', 'critical', 'maintenance') as fc.Arbitrary<VendorIncident['impact']>,
    componentIds: fc.subarray(['sms', 'voice', 'gone']),
  });
  type ArbIncident = typeof arbIncident extends fc.Arbitrary<infer T> ? T : never;
  const toIncident = (a: ArbIncident) =>
    inc({
      id: a.id,
      impact: a.impact,
      componentIds: a.componentIds,
      startedAt: new Date(base + a.startOffset * minute).toISOString(),
      resolvedAt: a.duration === null ? null : new Date(base + (a.startOffset + a.duration) * minute).toISOString(),
    });
  const arbAlert = fc.record({
    offset: fc.integer({ min: -600, max: 600 }),
    serviceIds: fc.subarray(['notif', 'billing', 'missing']),
  });

  it('is deterministic, cites a link for every finding, and never uses notices or out-of-window incidents', () => {
    fc.assert(
      fc.property(fc.array(arbIncident, { maxLength: 8 }), arbAlert, (raw, a) => {
        const incidents = raw.map(toIncident);
        const at = new Date(base + a.offset * minute).toISOString();
        const r1 = matchAlert({ at, serviceIds: a.serviceIds }, [twilio(incidents)], services);
        const r2 = matchAlert({ at, serviceIds: a.serviceIds }, [twilio([...incidents].reverse())], services);
        expect(r2.verdict).toBe(r1.verdict);
        for (const f of r1.findings) {
          expect(f.url).toMatch(/^https:\/\//);
          const src = incidents.find((i) => i.id === f.incidentId && i.startedAt === f.startedAt)!;
          expect(isNotice(src, Date.parse(at))).toBe(false);
          expect(overlaps(src, Date.parse(at))).toBe(true);
        }
        expect(r1.verdict === 'no-vendor-issue').toBe(r1.findings.length === 0);
        if (r1.verdict === 'likely-upstream') expect(r1.findings[0]!.kind).not.toBe('other-component');
      }),
    );
  });

  it('never says likely upstream when nothing is mapped', () => {
    fc.assert(
      fc.property(fc.array(arbIncident, { maxLength: 8 }), arbAlert, (raw, a) => {
        const at = new Date(base + a.offset * minute).toISOString();
        const r = matchAlert({ at, serviceIds: a.serviceIds }, [twilio(raw.map(toIncident), {})], services);
        expect(r.verdict).not.toBe('likely-upstream');
      }),
    );
  });

  it('keeps the window constants the summary promises', () => {
    expect(WINDOW.postedAfterAlertMs).toBe(45 * minute);
    expect(WINDOW.resolvedBeforeAlertMs).toBe(15 * minute);
  });
});
