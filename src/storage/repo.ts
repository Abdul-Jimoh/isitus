import { kvs, WhereConditions } from '@forge/kvs';
import type { ComponentMapping, Service, Vendor, VendorIncident, VendorSummary } from '../domain/types';
import type { PollReport } from '../sync/poll';

const K = {
  vendor: (id: string) => `vendor:${id}`,
  mapping: (vendorId: string) => `mapping:${vendorId}`,
  summary: (vendorId: string) => `summary:${vendorId}`,
  service: (id: string) => `service:${id}`,
  incidents: (vendorId: string) => `incidents:${vendorId}`,
  sent: (vendorId: string) => `graphsent:${vendorId}`,
  connection: 'graph:connection',
  pollReport: 'poll:last',
};

export interface GraphConnection {
  connectionId: string;
  connectedAt: string;
}

async function listByPrefix<T>(prefix: string): Promise<T[]> {
  const out: T[] = [];
  let cursor: string | undefined;
  do {
    let q = kvs.query().where('key', WhereConditions.beginsWith(prefix)).limit(100);
    if (cursor) q = q.cursor(cursor);
    const page = await q.getMany<T>();
    out.push(...page.results.map((r) => r.value));
    cursor = page.nextCursor;
  } while (cursor);
  return out;
}

export interface CachedSummary {
  fetchedAt: string;
  summary: VendorSummary;
}

export const repo = {
  listVendors: () => listByPrefix<Vendor>('vendor:'),
  getVendor: (id: string) => kvs.get<Vendor>(K.vendor(id)),
  saveVendor: (v: Vendor) => kvs.set(K.vendor(v.id), v),
  async deleteVendor(id: string) {
    await Promise.all(
      [K.vendor(id), K.mapping(id), K.summary(id), K.incidents(id), K.sent(id)].map((k) => kvs.delete(k)),
    );
  },

  getMapping: async (vendorId: string) => (await kvs.get<ComponentMapping>(K.mapping(vendorId))) ?? {},
  saveMapping: (vendorId: string, m: ComponentMapping) => kvs.set(K.mapping(vendorId), m),

  getSummary: (vendorId: string) => kvs.get<CachedSummary>(K.summary(vendorId)),
  saveSummary: (vendorId: string, c: CachedSummary) => kvs.set(K.summary(vendorId), c),

  listServices: () => listByPrefix<Service>('service:'),
  saveService: (s: Service) => kvs.set(K.service(s.id), s),
  deleteService: (id: string) => kvs.delete(K.service(id)),

  getIncidents: async (vendorId: string) => (await kvs.get<VendorIncident[]>(K.incidents(vendorId))) ?? [],
  saveIncidents: (vendorId: string, incidents: VendorIncident[]) => kvs.set(K.incidents(vendorId), incidents),

  getSentHashes: async (vendorId: string) => (await kvs.get<Record<string, string>>(K.sent(vendorId))) ?? {},
  saveSentHashes: (vendorId: string, h: Record<string, string>) => kvs.set(K.sent(vendorId), h),
  clearSentHashes: (vendorId: string) => kvs.delete(K.sent(vendorId)),

  getConnection: () => kvs.get<GraphConnection>(K.connection),
  saveConnection: (c: GraphConnection) => kvs.set(K.connection, c),
  deleteConnection: () => kvs.delete(K.connection),

  getPollReport: () => kvs.get<PollReport>(K.pollReport),
  savePollReport: (r: PollReport) => kvs.set(K.pollReport, r),
};
