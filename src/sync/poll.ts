import {
  buildComponentObjects,
  buildIncidentObject,
  changedObjects,
  COMPONENT_TYPE,
  contentHash,
  type GraphContext,
  type GraphObject,
} from '../domain/graph-objects';
import { mergeIncidents } from '../domain/snapshot';
import { advanceRecord, type RecordSpan } from '../domain/strip';
import type { ComponentMapping, Service, Vendor, VendorIncident, VendorSummary } from '../domain/types';
import { fetchIncidents, fetchSummary, type FetchLike } from '../statuspage/client';

export const GRAPH_BATCH = 100;
const CONCURRENCY = 4;

export interface SendResult {
  /** Ids the graph stored. When any object is rejected the graph stores none of the batch. */
  accepted: string[];
  rejected: { id: string; reason: string }[];
}

export interface GraphPort {
  setObjects(objects: GraphObject[], vendorId: string): Promise<SendResult>;
  deleteObjects(objectType: string, ids: string[]): Promise<void>;
  deleteVendor(vendorId: string): Promise<void>;
}

export interface StorePort {
  listVendors(): Promise<Vendor[]>;
  listServices(): Promise<Service[]>;
  getMapping(vendorId: string): Promise<ComponentMapping>;
  saveSummary(vendorId: string, c: { fetchedAt: string; summary: VendorSummary }): Promise<unknown>;
  getIncidents(vendorId: string): Promise<VendorIncident[]>;
  saveIncidents(vendorId: string, incidents: VendorIncident[]): Promise<unknown>;
  getRecord(vendorId: string): Promise<RecordSpan | undefined>;
  saveRecord(vendorId: string, r: RecordSpan): Promise<unknown>;
  getSentHashes(vendorId: string): Promise<Record<string, string>>;
  saveSentHashes(vendorId: string, hashes: Record<string, string>): Promise<unknown>;
}

export interface VendorPollResult {
  vendorId: string;
  ok: boolean;
  error: string | null;
  incidents: number;
  sent: number;
  rejected: number;
  removed: number;
}

export interface PollReport {
  startedAt: string;
  finishedAt: string;
  graphConnected: boolean;
  vendors: VendorPollResult[];
}

/**
 * The poll results in a form that only changes when the results do: times blanked (they are
 * stored separately) and vendors sorted, since the parallel workers finish in any order.
 */
export function pollResultsForStorage(r: PollReport): PollReport {
  return {
    ...r,
    startedAt: '',
    finishedAt: '',
    vendors: [...r.vendors].sort((a, b) => a.vendorId.localeCompare(b.vendorId)),
  };
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Sends objects in batches; a batch with rejections is retried once without the rejected objects. */
export async function sendObjects(graph: GraphPort, objects: GraphObject[], vendorId: string): Promise<SendResult> {
  const out: SendResult = { accepted: [], rejected: [] };
  for (let i = 0; i < objects.length; i += GRAPH_BATCH) {
    const batch = objects.slice(i, i + GRAPH_BATCH);
    let r = await graph.setObjects(batch, vendorId);
    if (r.rejected.length) {
      const bad = new Set(r.rejected.map((x) => x.id));
      out.rejected.push(...r.rejected);
      const retry = batch.filter((o) => !bad.has(o.id));
      r = retry.length ? await graph.setObjects(retry, vendorId) : { accepted: [], rejected: [] };
      out.rejected.push(...r.rejected);
    }
    out.accepted.push(...r.accepted);
  }
  return out;
}

export async function pollVendor(
  deps: { fetch: FetchLike; store: StorePort; graph: GraphPort | null; now: () => string },
  vendor: Vendor,
  services: Service[],
): Promise<VendorPollResult> {
  const result: VendorPollResult = { vendorId: vendor.id, ok: false, error: null, incidents: 0, sent: 0, rejected: 0, removed: 0 };
  try {
    const [summary, recent] = await Promise.all([
      fetchSummary(deps.fetch, vendor.source),
      fetchIncidents(deps.fetch, vendor.source, vendor.statusPageUrl),
    ]);
    const now = deps.now();
    await deps.store.saveSummary(vendor.id, { fetchedAt: now, summary });
    const incidents = mergeIncidents(await deps.store.getIncidents(vendor.id), [...summary.activeIncidents, ...recent]);
    await deps.store.saveIncidents(vendor.id, incidents);
    await deps.store.saveRecord(vendor.id, advanceRecord(await deps.store.getRecord(vendor.id), recent, now));
    result.incidents = incidents.length;

    if (deps.graph) {
      const ctx: GraphContext = { vendor, summary, mapping: await deps.store.getMapping(vendor.id), services, now };
      const objects = [...buildComponentObjects(ctx), ...incidents.map((i) => buildIncidentObject(ctx, i))];
      const sent = await deps.store.getSentHashes(vendor.id);
      const next = { ...sent };

      const sendResult = await sendObjects(deps.graph, changedObjects(objects, sent), vendor.id);
      const byId = new Map(objects.map((o) => [o.id, o]));
      for (const id of sendResult.accepted) {
        const o = byId.get(id);
        if (o) next[id] = contentHash(o);
      }
      result.sent = sendResult.accepted.length;
      result.rejected = sendResult.rejected.length;
      if (sendResult.rejected.length) {
        console.warn('graph rejected objects', vendor.id, JSON.stringify(sendResult.rejected.slice(0, 5)));
      }

      // Components the vendor no longer lists. Incident documents stay: they are history.
      const live = new Set(objects.map((o) => o.id));
      const gone = Object.keys(sent).filter((id) => id.startsWith('isitus:component:') && !live.has(id));
      if (gone.length) {
        for (let i = 0; i < gone.length; i += GRAPH_BATCH) {
          await deps.graph.deleteObjects(COMPONENT_TYPE, gone.slice(i, i + GRAPH_BATCH));
        }
        for (const id of gone) delete next[id];
        result.removed = gone.length;
      }
      await deps.store.saveSentHashes(vendor.id, next);
    }
    result.ok = true;
  } catch (e) {
    result.error = message(e);
  }
  return result;
}

export async function pollAll(deps: {
  fetch: FetchLike;
  store: StorePort;
  graph: GraphPort | null;
  now: () => string;
}): Promise<PollReport> {
  const startedAt = deps.now();
  const [vendors, services] = await Promise.all([deps.store.listVendors(), deps.store.listServices()]);
  const results: VendorPollResult[] = [];
  const queue = [...vendors];
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
      for (let v = queue.shift(); v; v = queue.shift()) results.push(await pollVendor(deps, v, services));
    }),
  );
  return { startedAt, finishedAt: deps.now(), graphConnected: Boolean(deps.graph), vendors: results };
}
