import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { GraphObject } from '../../src/domain/graph-objects';
import type { ComponentMapping, Service, Vendor, VendorIncident, VendorSummary } from '../../src/domain/types';
import type { RecordSpan } from '../../src/domain/strip';
import type { FetchLike } from '../../src/statuspage/client';
import { GRAPH_BATCH, pollAll, type GraphPort, type SendResult, type StorePort } from '../../src/sync/poll';

const fixture = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8'));

const github: Vendor = {
  id: 'sp-kctbh9vrtdwd',
  name: 'GitHub',
  statusPageUrl: 'https://www.githubstatus.com',
  source: { kind: 'statuspage', pageId: 'kctbh9vrtdwd' },
  catalogueId: 'github',
  addedAt: '2026-12-13T10:00:00.000Z',
};
const broken: Vendor = { ...github, id: 'sp-brokenbroken', name: 'Broken', source: { kind: 'statuspage', pageId: 'brokenbroken' } };

const fetchFrom = (pages: Record<string, { summary: unknown; incidents: unknown } | 'down'>): FetchLike => async (url) => {
  const id = new URL(url).host.split('.')[0]!;
  const page = pages[id];
  if (!page || page === 'down') return { ok: false, status: 503, json: async () => ({}) };
  return { ok: true, status: 200, json: async () => (url.endsWith('summary.json') ? page.summary : page.incidents) };
};

class MemoryStore implements StorePort {
  vendors: Vendor[] = [];
  services: Service[] = [];
  mappings: Record<string, ComponentMapping> = {};
  summaries: Record<string, VendorSummary> = {};
  incidents: Record<string, VendorIncident[]> = {};
  sent: Record<string, Record<string, string>> = {};
  listVendors = async () => this.vendors;
  listServices = async () => this.services;
  getMapping = async (id: string) => this.mappings[id] ?? {};
  saveSummary = async (id: string, c: { summary: VendorSummary }) => (this.summaries[id] = c.summary);
  getIncidents = async (id: string) => this.incidents[id] ?? [];
  saveIncidents = async (id: string, i: VendorIncident[]) => (this.incidents[id] = i);
  records: Record<string, RecordSpan> = {};
  getRecord = async (id: string) => this.records[id];
  saveRecord = async (id: string, r: RecordSpan) => (this.records[id] = r);
  getSentHashes = async (id: string) => this.sent[id] ?? {};
  saveSentHashes = async (id: string, h: Record<string, string>) => (this.sent[id] = h);
}

class FakeGraph implements GraphPort {
  batches: GraphObject[][] = [];
  deleted: string[] = [];
  reject = new Set<string>();
  async setObjects(objects: GraphObject[]): Promise<SendResult> {
    this.batches.push(objects);
    const bad = objects.filter((o) => this.reject.has(o.id));
    if (bad.length) return { accepted: [], rejected: bad.map((o) => ({ id: o.id, reason: 'invalid' })) };
    return { accepted: objects.map((o) => o.id), rejected: [] };
  }
  async deleteObjects(_type: string, ids: string[]) {
    this.deleted.push(...ids);
  }
  async deleteVendor() {}
  get sentIds() {
    return this.batches.flat().map((o) => o.id);
  }
}

const pages = { kctbh9vrtdwd: { summary: fixture('github-summary.json'), incidents: fixture('github-incidents.json') } };
let clock = Date.parse('2026-12-14T12:00:00Z');
const now = () => new Date((clock += 1000)).toISOString();

describe('pollAll', () => {
  it('stores the snapshot, sends every object once, and sends nothing on a quiet second poll', async () => {
    const store = new MemoryStore();
    store.vendors = [github];
    const graph = new FakeGraph();
    const r1 = await pollAll({ fetch: fetchFrom(pages), store, graph, now });
    expect(r1.vendors[0]).toMatchObject({ ok: true, rejected: 0 });
    expect(store.incidents[github.id]!.length).toBeGreaterThan(0);
    expect(r1.vendors[0]!.sent).toBe(graph.sentIds.length);
    expect(new Set(graph.sentIds).size).toBe(graph.sentIds.length);
    for (const b of graph.batches) expect(b.length).toBeLessThanOrEqual(GRAPH_BATCH);

    graph.batches = [];
    const r2 = await pollAll({ fetch: fetchFrom(pages), store, graph, now });
    expect(r2.vendors[0]!.sent).toBe(0);
    expect(graph.batches).toEqual([]);
  });

  it('resends the component and the incidents touched by a mapping change', async () => {
    const store = new MemoryStore();
    store.vendors = [github];
    store.services = [{ id: 's1', name: 'Build pipeline', ownerTeam: null, jsmServiceId: null }];
    const graph = new FakeGraph();
    await pollAll({ fetch: fetchFrom(pages), store, graph, now });
    const target = store.incidents[github.id]!.find((i) => i.componentIds.length)!;
    const componentId = target.componentIds[0]!;
    store.mappings[github.id] = { [componentId]: ['s1'] };
    graph.batches = [];
    await pollAll({ fetch: fetchFrom(pages), store, graph, now });
    const touched = store.incidents[github.id]!.filter((i) => i.componentIds.includes(componentId)).length;
    expect(graph.sentIds).toContain(`isitus:component:${github.id}:${componentId}`);
    expect(graph.sentIds.length).toBe(1 + touched);
  });

  it('retries a rejected batch without the bad object and only records what was stored', async () => {
    const store = new MemoryStore();
    store.vendors = [github];
    const graph = new FakeGraph();
    const badId = `isitus:incident:${github.id}:${(fixture('github-incidents.json') as { incidents: { id: string }[] }).incidents[0]!.id}`;
    graph.reject.add(badId);
    const r = await pollAll({ fetch: fetchFrom(pages), store, graph, now });
    expect(r.vendors[0]).toMatchObject({ ok: true, rejected: 1 });
    expect(store.sent[github.id]![badId]).toBeUndefined();
    graph.batches = [];
    graph.reject.clear();
    await pollAll({ fetch: fetchFrom(pages), store, graph, now });
    expect(graph.sentIds).toEqual([badId]);
  });

  it('keeps polling other vendors when one status page is down', async () => {
    const store = new MemoryStore();
    store.vendors = [broken, github];
    const r = await pollAll({ fetch: fetchFrom({ ...pages, brokenbroken: 'down' }), store, graph: new FakeGraph(), now });
    const byId = Object.fromEntries(r.vendors.map((v) => [v.vendorId, v]));
    expect(byId[broken.id]).toMatchObject({ ok: false });
    expect(byId[broken.id]!.error).toContain('503');
    expect(byId[github.id]).toMatchObject({ ok: true });
  });

  it('deletes component objects the vendor stopped listing, but keeps incident history', async () => {
    const store = new MemoryStore();
    store.vendors = [github];
    const graph = new FakeGraph();
    await pollAll({ fetch: fetchFrom(pages), store, graph, now });
    const ghost = `isitus:component:${github.id}:gone000gone`;
    const oldIncident = `isitus:incident:${github.id}:old`;
    store.sent[github.id] = { ...store.sent[github.id], [ghost]: 'h', [oldIncident]: 'h' };
    const r = await pollAll({ fetch: fetchFrom(pages), store, graph, now });
    expect(graph.deleted).toEqual([ghost]);
    expect(r.vendors[0]!.removed).toBe(1);
    expect(store.sent[github.id]![oldIncident]).toBe('h');
  });

  it('still refreshes snapshots when Teamwork Graph is not connected', async () => {
    const store = new MemoryStore();
    store.vendors = [github];
    const r = await pollAll({ fetch: fetchFrom(pages), store, graph: null, now });
    expect(r.graphConnected).toBe(false);
    expect(r.vendors[0]).toMatchObject({ ok: true, sent: 0 });
    expect(store.summaries[github.id]?.name).toBe('GitHub');
  });
});
