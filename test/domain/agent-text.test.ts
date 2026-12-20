import { describe, expect, it } from 'vitest';
import { ISSUE_KEY, noteToAdf, vendorStatusForAgent, verdictForAgent, type VerdictRecord } from '../../src/domain/agent-text';
import type { Finding } from '../../src/domain/match';

const finding: Finding = {
  kind: 'service',
  vendorId: 'sp-twilio',
  vendorName: 'Twilio',
  incidentId: 'abc',
  incidentName: 'SMS Delivery Delays from Twilio to Claro Chile',
  url: 'https://stspg.io/p40kq14vw8hs',
  impact: 'minor',
  status: 'investigating',
  startedAt: '2026-12-15T03:55:00.000Z',
  resolvedAt: null,
  minutesBeforeAlert: 12,
  componentNames: ['SMS'],
  services: [{ id: 's1', name: 'Notifications', ownerTeam: 'Messaging team' }],
};

const record: VerdictRecord = {
  issueKey: 'ITO-9642',
  openedAt: '2026-12-15T04:07:00.000Z',
  checkedAt: '2026-12-15T04:08:00.000Z',
  verdict: 'likely-upstream',
  title: 'Likely upstream',
  headline: 'Twilio reported "SMS Delivery Delays from Twilio to Claro Chile".',
  findings: [finding],
  vendorsChecked: ['Twilio', 'GitHub'],
  staleVendors: [],
};

describe('agent text', () => {
  it('states the verdict, each finding with its vendor link, and the rule', () => {
    const t = verdictForAgent(record);
    expect(t).toContain('Verdict: Likely upstream');
    expect(t).toContain('https://stspg.io/p40kq14vw8hs');
    expect(t).toContain('Vendors checked: Twilio, GitHub');
    expect(t).toContain('45 minutes after');
    expect(t).not.toContain('unavailable');
  });

  it('says when live status was unavailable', () => {
    expect(verdictForAgent({ ...record, staleVendors: ['GitHub'] })).toContain('Live status was unavailable for GitHub');
  });

  it('lists open incidents per vendor and leaves out notices', () => {
    const inc = { id: 'i', name: 'SMS delays', status: 'investigating', impact: 'minor' as const, createdAt: '', startedAt: '2026-12-15T03:55:00Z', updatedAt: '', resolvedAt: null, url: 'https://x/i', componentIds: [], updates: [] };
    const t = vendorStatusForAgent([
      { name: 'Twilio', statusPageUrl: 'https://status.twilio.com', indicator: 'minor', description: 'Minor Service Outage', activeIncidents: [inc, { ...inc, id: 'n', name: 'Our status page has moved', impact: 'none' }], mappedComponents: 12, checkedAt: null },
      { name: 'GitHub', statusPageUrl: 'https://www.githubstatus.com', indicator: 'none', description: 'All Systems Operational', activeIncidents: [], mappedComponents: 0, checkedAt: null },
    ]);
    expect(t).toContain('"SMS delays" (minor impact');
    expect(t).not.toContain('status page has moved');
    expect(t).toContain('GitHub: All Systems Operational');
    expect(t).toContain('No open incidents');
    expect(vendorStatusForAgent([])).toContain('No matching vendors');
  });

  it('turns a note into ADF paragraphs and validates issue keys', () => {
    expect(noteToAdf('First.\n\nSecond.').content).toHaveLength(2);
    expect(ISSUE_KEY.test('ITO-9642')).toBe(true);
    expect(ISSUE_KEY.test('ito-1; DROP')).toBe(false);
  });
});
