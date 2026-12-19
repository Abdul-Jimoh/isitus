import { describe, expect, it } from 'vitest';
import type { Finding } from '../../src/domain/match';
import type { VendorIncident } from '../../src/domain/types';
import { dueForRecheck, freshenFindings } from '../../src/incident/freshness';

const at = (hhmm: string) => `2026-12-19T${hhmm}:00.000Z`;

describe('dueForRecheck', () => {
  it('keeps checking for an hour after the alert, then stops', () => {
    const old = { issueId: '1', openedAt: at('10:59') };
    const edge = { issueId: '2', openedAt: at('11:00') };
    const fresh = { issueId: '3', openedAt: at('11:58') };
    expect(dueForRecheck([old, edge, fresh], Date.parse(at('12:00')))).toEqual({ due: [edge, fresh], done: [old] });
  });
});

describe('freshenFindings', () => {
  const finding: Finding = {
    kind: 'service', vendorId: 'tw', vendorName: 'Twilio', incidentId: 'a', incidentName: 'SMS delays', url: 'https://s/a', impact: 'minor',
    status: 'investigating', startedAt: at('11:00'), resolvedAt: null, minutesBeforeAlert: 5, componentNames: ['SMS'], services: [],
  };
  const incident: VendorIncident = {
    id: 'a', name: 'SMS delays', status: 'resolved', impact: 'major', createdAt: at('11:00'), startedAt: at('11:00'), updatedAt: at('11:40'),
    resolvedAt: at('11:40'), url: 'https://s/a', componentIds: [], updates: [],
  };
  it('takes the state from the latest vendor record and leaves the match alone', () => {
    const [f] = freshenFindings([finding], new Map([['tw', [incident]]]));
    expect(f).toEqual({ ...finding, status: 'resolved', impact: 'major', resolvedAt: at('11:40') });
  });
  it('keeps a finding whose vendor record is gone', () => {
    expect(freshenFindings([finding], new Map())).toEqual([finding]);
  });
});
