import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isIncidentType, resolveServiceIds } from '../../src/domain/incident';
import { parseIncidents, parseSummary } from '../../src/domain/statuspage';
import type { ComponentMapping, Service, Vendor } from '../../src/domain/types';
import { assessIncident, type AssessStore } from '../../src/incident/assess';
import type { FetchLike } from '../../src/statuspage/client';

const fixture = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8'));

const twilio: Vendor = {
  id: 'sp-gpkpyklzq55q',
  name: 'Twilio',
  statusPageUrl: 'https://status.twilio.com',
  source: { kind: 'statuspage', pageId: 'gpkpyklzq55q' },
  catalogueId: 'twilio',
  addedAt: '2026-12-13T10:00:00.000Z',
};
const notifications: Service = { id: 's1', name: 'Notifications', ownerTeam: 'Messaging team', jsmServiceId: 'jsm-1' };
const billing: Service = { id: 's2', name: 'Billing', ownerTeam: null, jsmServiceId: null };

const live: FetchLike = async (url) => ({
  ok: true,
  status: 200,
  json: async () => fixture(url.endsWith('summary.json') ? 'twilio-summary.json' : 'twilio-incidents.json'),
});
const down: FetchLike = async () => ({ ok: false, status: 503, json: async () => ({}) });

// A real Twilio incident: "Event Notifications Delays or Loss", affecting Event Webhooks.
const WEBHOOKS = '7vctcn0bhhn2';
const STARTED = Date.parse('2026-12-14T14:26:27.706-08:00');
const minutesAfter = (m: number) => new Date(STARTED + m * 60_000).toISOString();

function store(mapping: ComponentMapping, withSnapshot = false): AssessStore {
  const summary = parseSummary(fixture('twilio-summary.json'));
  return {
    listVendors: async () => [twilio],
    listServices: async () => [notifications, billing],
    getMapping: async () => mapping,
    getSummary: async () => (withSnapshot ? { summary } : undefined),
    getIncidents: async () => (withSnapshot ? parseIncidents(fixture('twilio-incidents.json'), twilio.statusPageUrl) : []),
  };
}

describe('incident helpers', () => {
  it('recognises JSM incident work types only', () => {
    expect(isIncidentType('Incident')).toBe(true);
    expect(isIncidentType('[System] Incident')).toBe(true);
    expect(isIncidentType('Task')).toBe(false);
    expect(isIncidentType('Post-incident review')).toBe(false);
    expect(isIncidentType(undefined)).toBe(false);
  });

  it('maps affected services by JSM id first, then by name', () => {
    expect(resolveServiceIds([{ id: 'jsm-1', name: 'Renamed' }], [notifications, billing])).toEqual(['s1']);
    expect(resolveServiceIds([{ id: 'x', name: ' billing ' }], [notifications, billing])).toEqual(['s2']);
    expect(resolveServiceIds([{ id: 'x', name: 'Unknown' }], [notifications, billing])).toEqual([]);
  });
});

describe('assessIncident on real Twilio history', () => {
  it('says likely upstream and links the vendor record when a mapped component is hit', async () => {
    const a = await assessIncident(
      { fetch: live, store: store({ [WEBHOOKS]: ['s1'] }) },
      { openedAt: minutesAfter(10), affected: [{ id: 'jsm-1', name: 'Notifications' }] },
    );
    expect(a.result.verdict).toBe('likely-upstream');
    const top = a.result.findings[0]!;
    expect(top.incidentName).toBe('Event Notifications Delays or Loss');
    expect(top.services.map((s) => s.name)).toEqual(['Notifications']);
    const json = JSON.stringify(a.comment);
    expect(json).toContain(top.url);
    expect(json).toContain('Is It Us? Likely upstream');
    expect(a.staleVendors).toEqual([]);
  });

  it('says partial, and says why, when the incident names a service that is not set up', async () => {
    const a = await assessIncident(
      { fetch: live, store: store({ [WEBHOOKS]: ['s1'] }) },
      { openedAt: minutesAfter(10), affected: [{ id: 'x', name: 'Payments' }] },
    );
    expect(a.result.verdict).toBe('partial');
    expect(a.unknownServices).toEqual(['Payments']);
    expect(JSON.stringify(a.comment)).toContain('The incident names Payments, which is not set up in Is It Us?');
  });

  it('says partial when Twilio is in trouble but the affected service does not depend on the hit component', async () => {
    const a = await assessIncident(
      { fetch: live, store: store({ [WEBHOOKS]: ['s1'] }) },
      { openedAt: minutesAfter(10), affected: [{ id: 'x', name: 'Billing' }] },
    );
    expect(a.result.verdict).toBe('partial');
  });

  it('says no vendor issue before any vendor incident started', async () => {
    const a = await assessIncident(
      { fetch: live, store: store({ [WEBHOOKS]: ['s1'] }) },
      { openedAt: '2020-01-01T00:00:00.000Z', affected: [] },
    );
    expect(a.result.verdict).toBe('no-vendor-issue');
    expect(JSON.stringify(a.comment)).toContain('Checked Twilio');
  });

  it('falls back to the stored snapshot when the status page is down, and says so', async () => {
    const a = await assessIncident(
      { fetch: down, store: store({ [WEBHOOKS]: ['s1'] }, true) },
      { openedAt: minutesAfter(10), affected: [{ id: 'jsm-1', name: 'Notifications' }] },
    );
    expect(a.result.verdict).toBe('likely-upstream');
    expect(a.staleVendors).toEqual(['Twilio']);
    expect(JSON.stringify(a.comment)).toContain('Live status was unavailable for Twilio; the last stored status was used.');
  });

  it('never shows green for a quiet vendor it could only read from storage', async () => {
    const a = await assessIncident(
      { fetch: down, store: store({ [WEBHOOKS]: ['s1'] }, true) },
      { openedAt: '2020-01-01T00:00:00.000Z', affected: [] },
    );
    expect(a.result.verdict).toBe('no-vendor-issue');
    expect(JSON.stringify(a.comment)).not.toContain('"success"');
  });

  it('says not checked, and names the vendor, when it could not be read at all', async () => {
    const a = await assessIncident(
      { fetch: down, store: store({ [WEBHOOKS]: ['s1'] }) },
      { openedAt: minutesAfter(10), affected: [] },
    );
    const json = JSON.stringify(a.comment);
    expect(a.unreadVendors).toEqual(['Twilio']);
    expect(a.vendorNames).toEqual([]);
    expect(json).toContain('Is It Us? Not checked');
    expect(json).toContain('Could not read Twilio, so it was not checked.');
    expect(json).not.toContain('"success"');
    expect(json).not.toContain('No vendors are watched yet');
    expect(json).not.toContain('did not report');
  });

  it('says not checked, never that no vendor reported a problem, when the vendor is not linked', async () => {
    const a = await assessIncident({ fetch: live, store: store({}) }, { openedAt: minutesAfter(10), affected: [] });
    const json = JSON.stringify(a.comment);
    expect(a.unlinkedVendors).toEqual(['Twilio']);
    expect(a.vendorNames).toEqual([]);
    expect(json).toContain('Is It Us? Not checked');
    expect(json).toContain('none of their components are linked to your services: Twilio');
    expect(json).not.toContain('Look inward');
    expect(json).not.toContain('"success"');
  });
});
