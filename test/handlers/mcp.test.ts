import { beforeEach, describe, expect, it, vi } from 'vitest';
import { findVendor } from '../../src/domain/mcp-text';

const store = vi.hoisted(() => ({
  services: [] as { id: string; name: string; ownerTeam: null; jsmServiceId: null }[],
  vendors: [] as { id: string; name: string; statusPageUrl: string }[],
  summaries: {} as Record<string, unknown>,
}));
const assess = vi.hoisted(() => ({ calls: [] as unknown[] }));

vi.mock('../../src/storage/repo', () => ({
  repo: {
    listServices: async () => store.services,
    listVendors: async () => store.vendors,
    getSummary: async (id: string) => store.summaries[id],
    getMapping: async () => ({}),
    getIncidents: async () => [],
  },
}));
vi.mock('../../src/sync/forge', () => ({ forgeFetch: vi.fn() }));
vi.mock('../../src/incident/assess', () => ({
  assessIncident: async (_deps: unknown, incident: unknown) => {
    assess.calls.push(incident);
    return {
      result: { verdict: 'no-vendor-issue', findings: [], alertAt: '', vendorsChecked: 1 },
      text: { title: 'No vendor issue', headline: 'None of your watched vendors report a problem.', evidence: [] },
      vendorNames: ['Cloudflare'],
      staleVendors: [],
      unreadVendors: [],
      unlinkedVendors: [],
      unknownServices: [],
    };
  },
}));

const { isItUsTool } = await import('../../src/handlers/mcp');

const cloudflareDegraded = {
  summary: {
    indicator: 'minor',
    description: 'Minor Service Outage',
    components: [{ id: 'los', name: 'Lagos, Nigeria - (LOS)', status: 'partial_outage', groupId: null, isGroup: false, position: 0 }],
  },
};

beforeEach(() => {
  store.services = [{ id: 's1', name: 'Login', ownerTeam: null, jsmServiceId: null }];
  store.vendors = [{ id: 'cloudflare', name: 'Cloudflare', statusPageUrl: 'https://www.cloudflarestatus.com' }];
  store.summaries = { cloudflare: cloudflareDegraded };
  assess.calls = [];
});

describe('isItUsTool', () => {
  it('lists known services for an unknown name instead of checking', async () => {
    const out = await isItUsTool({ service: 'Payments' });
    expect(out).toBe('No service named "Payments". Known services: Login.');
    expect(assess.calls).toHaveLength(0);
  });

  it('refuses a bad time without checking', async () => {
    expect(await isItUsTool({ since: '200000000d' })).toBe('Only the last 90 days can be checked.');
    expect(assess.calls).toHaveLength(0);
  });

  it('adds the status-page note for a recent check but not for an older one', async () => {
    expect(await isItUsTool({ service: 'login', since: '20m' })).toContain('Also right now:\n- Cloudflare\'s status page says "Minor Service Outage"');
    expect(await isItUsTool({ service: 'Login', since: '2h' })).not.toContain('Also right now');
  });
});

describe('findVendor', () => {
  const vendors = [
    { id: 'github', name: 'GitHub' },
    { id: 'gitlab', name: 'GitLab' },
    { id: 'twilio', name: 'Twilio' },
  ];
  it('prefers exact names and ids, then a unique prefix, then a unique substring', () => {
    expect(findVendor(vendors, 'twilio')?.id).toBe('twilio');
    expect(findVendor(vendors, 'github')?.id).toBe('github');
    expect(findVendor(vendors, 'tw')?.id).toBe('twilio');
    expect(findVendor(vendors, 'lab')?.id).toBe('gitlab');
  });
  it('matches nothing when the name is ambiguous or too short', () => {
    expect(findVendor(vendors, 'git')).toBeNull();
    expect(findVendor(vendors, 'i')).toBeNull();
    expect(findVendor(vendors, '')).toBeNull();
  });
});
