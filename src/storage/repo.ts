import { kvs, WhereConditions } from '@forge/kvs';
import type { ComponentMapping, Service, Vendor, VendorSummary } from '../domain/types';

const K = {
  vendor: (id: string) => `vendor:${id}`,
  mapping: (vendorId: string) => `mapping:${vendorId}`,
  summary: (vendorId: string) => `summary:${vendorId}`,
  service: (id: string) => `service:${id}`,
};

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
    await Promise.all([kvs.delete(K.vendor(id)), kvs.delete(K.mapping(id)), kvs.delete(K.summary(id))]);
  },

  getMapping: async (vendorId: string) => (await kvs.get<ComponentMapping>(K.mapping(vendorId))) ?? {},
  saveMapping: (vendorId: string, m: ComponentMapping) => kvs.set(K.mapping(vendorId), m),

  getSummary: (vendorId: string) => kvs.get<CachedSummary>(K.summary(vendorId)),
  saveSummary: (vendorId: string, c: CachedSummary) => kvs.set(K.summary(vendorId), c),

  listServices: () => listByPrefix<Service>('service:'),
  saveService: (s: Service) => kvs.set(K.service(s.id), s),
  deleteService: (id: string) => kvs.delete(K.service(id)),
};
