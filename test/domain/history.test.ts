import { describe, expect, it } from 'vitest';
import { buildHistory, csvCell, historyCsv, periodFor, weeklyCounts, type IssueInfo, type VerdictRecord } from '../../src/domain/history';

const now = new Date('2026-12-18T12:00:00Z');
const period = periodFor('30d', now);

const f = (vendorId: string, kind: 'service' | 'vendor-wide' | 'other-component', url = `https://s/${vendorId}/1`) => ({
  kind,
  vendorId,
  vendorName: vendorId.toUpperCase(),
  incidentName: `${vendorId} trouble`,
  url,
});

const rec = (issueKey: string, openedAt: string, verdict: VerdictRecord['verdict'], findings = [] as VerdictRecord['findings']): VerdictRecord => ({
  issueKey,
  openedAt,
  verdict,
  findings,
});

const info = (resolvedAt: string | null, summary = 'Checkout down'): IssueInfo => ({ summary, status: resolvedAt ? 'Resolved' : 'Open', resolvedAt });

describe('periodFor', () => {
  it('builds rolling and quarter periods in UTC', () => {
    expect(periodFor('30d', now)).toMatchObject({ from: '2026-11-18T12:00:00.000Z', label: 'the last 30 days' });
    expect(periodFor('90d', now).from).toBe('2026-09-19T12:00:00.000Z');
    expect(periodFor('quarter', now)).toMatchObject({ from: '2026-10-01T00:00:00.000Z', label: 'Q4 2026 so far' });
    expect(periodFor('quarter', new Date('2027-02-03T00:00:00Z')).label).toBe('Q1 2027 so far');
  });
});

describe('buildHistory', () => {
  const records = [
    rec('ITO-1', '2026-12-10T10:00:00Z', 'likely-upstream', [f('twilio', 'service'), f('twilio', 'service'), f('github', 'other-component')]),
    rec('ITO-2', '2026-12-11T10:00:00Z', 'likely-upstream', [f('twilio', 'vendor-wide', 'https://s/twilio/2'), f('openai', 'service')]),
    rec('ITO-3', '2026-12-12T10:00:00Z', 'partial', [f('github', 'other-component')]),
    rec('ITO-4', '2026-12-13T10:00:00Z', 'no-vendor-issue'),
    rec('ITO-5', '2026-10-01T10:00:00Z', 'likely-upstream', [f('twilio', 'service')]),
    rec('ITO-6', '2026-12-14T10:00:00Z', 'no-vendor-issue'),
  ];
  const issues = new Map<string, IssueInfo>([
    ['ITO-1', info('2026-12-10T11:30:00Z')],
    ['ITO-2', info(null)],
    ['ITO-3', info('2026-12-12T10:20:00Z')],
    ['ITO-4', info('2026-12-13T10:05:00Z')],
    ['ITO-5', info('2026-10-01T11:00:00Z')],
  ]);

  it('counts verdicts, minutes and vendors inside the period', () => {
    const h = buildHistory(records, issues, period, now);
    expect(h.total).toBe(4);
    expect(h.removed).toBe(1);
    expect(h.likelyUpstream).toBe(2);
    expect(h.partial).toBe(1);
    expect(h.noVendorIssue).toBe(1);
    // ITO-1: 90 min; ITO-2 still open since Dec 11 10:00 → 7 days 2 h = 10200 min
    expect(h.minutesLost).toBe(90 + 10200);
    expect(h.openCount).toBe(1);
    expect(h.headline).toBe(
      'Vendors were the likely cause of 2 of your 4 incidents in the last 30 days. 1 more had vendor trouble outside the affected services.',
    );
    expect(h.rows.map((r) => r.issueKey)).toEqual(['ITO-4', 'ITO-3', 'ITO-2', 'ITO-1']);
  });

  it('points Likely upstream at vendors on the affected services and Partial at the rest', () => {
    const h = buildHistory(records, issues, period, now);
    const row = (k: string) => h.rows.find((r) => r.issueKey === k)!;
    expect(row('ITO-1').vendors).toEqual([{ id: 'twilio', name: 'TWILIO', incidents: [{ name: 'twilio trouble', url: 'https://s/twilio/1' }] }]);
    expect(row('ITO-2').vendors.map((v) => v.id)).toEqual(['twilio', 'openai']);
    expect(row('ITO-3').vendors.map((v) => v.id)).toEqual(['github']);
    expect(row('ITO-4').vendors).toEqual([]);
    expect(h.vendors).toEqual([
      { id: 'twilio', name: 'TWILIO', likelyUpstream: 2, partial: 0, minutesLost: 10290 },
      { id: 'openai', name: 'OPENAI', likelyUpstream: 1, partial: 0, minutesLost: 10200 },
      { id: 'github', name: 'GITHUB', likelyUpstream: 0, partial: 1, minutesLost: 0 },
    ]);
  });

  it('keeps every record with unknown minutes when Jira could not be read', () => {
    const h = buildHistory(records, null, period, now);
    expect(h.total).toBe(5);
    expect(h.removed).toBe(0);
    expect(h.jiraRead).toBe(false);
    expect(h.minutesLost).toBe(0);
    expect(h.rows.every((r) => r.minutesOpen === null)).toBe(true);
  });

  it('says so when nothing was checked', () => {
    const h = buildHistory([], new Map(), periodFor('quarter', now), now);
    expect(h.headline).toBe('No incidents were checked in Q4 2026 so far.');
    expect(h.vendors).toEqual([]);
  });

  it('does not say "more" when no incident was likely upstream', () => {
    const partial = records.filter((r) => r.verdict === 'partial').slice(0, 1);
    expect(buildHistory(partial, issues, period, now).headline).toBe(
      'Vendors were the likely cause of 0 of your 1 incident in the last 30 days. 1 had vendor trouble outside the affected services.',
    );
  });

  it('uses the singular for one incident', () => {
    const h = buildHistory([records[3]!], issues, period, now);
    expect(h.headline).toBe('Vendors were the likely cause of 0 of your 1 incident in the last 30 days.');
  });
});

describe('CSV', () => {
  it('quotes and defuses cells', () => {
    expect(csvCell('plain')).toBe('plain');
    expect(csvCell('a, b')).toBe('"a, b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('=HYPERLINK("x")')).toBe('"\'=HYPERLINK(""x"")"');
    expect(csvCell('-5')).toBe("'-5");
    expect(csvCell(null)).toBe('');
    expect(csvCell(42)).toBe('42');
  });

  it('writes one row per incident with UTC times', () => {
    const records = [rec('ITO-1', '2026-12-10T10:00:00Z', 'likely-upstream', [f('twilio', 'service')])];
    const issues = new Map([['ITO-1', info('2026-12-10T11:30:00Z', 'SMS, delayed')]]);
    const csv = historyCsv(buildHistory(records, issues, period, now));
    expect(csv.split('\r\n')).toEqual([
      'Incident,Summary,Opened (UTC),Resolved (UTC),Minutes open,Verdict,Vendors,Vendor incidents,Vendor status links',
      'ITO-1,"SMS, delayed",2026-12-10 10:00 UTC,2026-12-10 11:30 UTC,90,Likely upstream,TWILIO,twilio trouble,https://s/twilio/1',
      '',
    ]);
  });
});

describe('weeklyCounts', () => {
  it('buckets incidents by week from the period start', () => {
    const records = [
      rec('A', '2026-11-18T13:00:00Z', 'likely-upstream'),
      rec('B', '2026-11-19T13:00:00Z', 'partial'),
      rec('C', '2026-12-18T11:00:00Z', 'no-vendor-issue'),
    ];
    const issues = new Map(['A', 'B', 'C'].map((k) => [k, info(null)]));
    const weeks = weeklyCounts(buildHistory(records, issues, period, now));
    expect(weeks).toHaveLength(5);
    expect(weeks[0]).toMatchObject({ start: '2026-11-18T12:00:00.000Z', likelyUpstream: 1, partial: 1, noVendorIssue: 0 });
    expect(weeks[4]).toMatchObject({ noVendorIssue: 1 });
    expect(weeks.reduce((n, w) => n + w.likelyUpstream + w.partial + w.noVendorIssue, 0)).toBe(3);
  });
});
