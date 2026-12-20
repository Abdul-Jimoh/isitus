import { invoke as bridgeInvoke } from '@forge/bridge';
import type { HistoryReport, PeriodKey } from '../domain/history';
import type { StripDay } from '../domain/strip';
import type { Coverage } from '../domain/coverage';
import type { ReplayData } from '../domain/replay';
import type { CatalogueVendor, ComponentMapping, Indicator, Service, Vendor, VendorSummary } from '../domain/types';

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

// The bridge returns either the body or { body, metadata } depending on how it
// was called; every resolver here returns an object with `ok`.
export async function invoke<R extends { ok: boolean }>(key: string, payload?: Record<string, unknown>): Promise<R> {
  const res = (await bridgeInvoke(key, payload)) as R | { body: R };
  if (res && typeof res === 'object' && !('ok' in res) && 'body' in res) return res.body;
  return res as R;
}

export interface OverviewRow {
  vendor: Vendor;
  fetchedAt: string | null;
  indicator: Indicator;
  description: string;
  activeIncidents: { id: string; name: string; impact: Indicator; url: string; hitServices: string[] }[];
  /** Leaf components currently not operational, at most five. */
  degradedComponents: string[];
  componentCount: number;
  mappedCount: number;
  /** Your services that depend on at least one of this vendor's components. */
  services: { id: string; name: string }[];
  strip: StripDay[];
  error: string | null;
}

export interface SyncStatus {
  connected: boolean;
  connectedAt: string | null;
  lastPollAt: string | null;
  failedVendors: { vendorId: string; error: string | null }[];
  objectsSent: number;
  objectsRejected: number;
}

export interface VendorDetail {
  vendor: Vendor;
  summary: VendorSummary;
  fetchedAt: string;
  mapping: ComponentMapping;
  services: Service[];
}

export const api = {
  overview: () => invoke<Result<{ vendors: OverviewRow[]; serviceCount: number; sync: SyncStatus }>>('getOverview'),
  syncNow: () => invoke<Result<object>>('syncNow'),
  catalogue: () =>
    invoke<Result<{ verifiedOn: string; vendors: (CatalogueVendor & { added: boolean })[] }>>('getCatalogue'),
  preview: (input: string) =>
    invoke<
      Result<{ preview: { name: string; indicator: Indicator; description: string; componentCount: number; alreadyAdded: boolean } }>
    >('previewVendor', { input }),
  addVendor: (input: string) => invoke<Result<{ vendorId: string; existed: boolean }>>('addVendor', { input }),
  removeVendor: (vendorId: string) => invoke<Result<object>>('removeVendor', { vendorId }),
  vendor: (vendorId: string, refresh = false) => invoke<Result<VendorDetail>>('getVendor', { vendorId, refresh }),
  setMapping: (vendorId: string, componentIds: string[], serviceIds: string[], mode: 'replace' | 'add' | 'clear') =>
    invoke<Result<{ mapping: ComponentMapping }>>('setMapping', { vendorId, componentIds, serviceIds, mode }),
  coverage: () => invoke<Result<{ coverage: Coverage }>>('getCoverage'),
  replay: (vendor: string) => invoke<Result<{ data: ReplayData }>>('getReplay', { vendor }),
  services: () => invoke<Result<{ services: Service[] }>>('listServices'),
  addService: (name: string, ownerTeam: string) => invoke<Result<{ service: Service }>>('addService', { name, ownerTeam }),
  updateService: (id: string, ownerTeam: string) => invoke<Result<{ service: Service }>>('updateService', { id, ownerTeam }),
  removeService: (id: string) => invoke<Result<object>>('removeService', { id }),
  discoverJsm: () =>
    invoke<Result<{ fieldId: string | null; services: { id: string; name: string; imported: boolean }[] }>>(
      'discoverJsmServices',
    ),
  history: (period: PeriodKey) => invoke<Result<{ report: HistoryReport; csv: string }>>('getHistory', { period }),
  importJsm: (ids: string[]) => invoke<Result<{ imported: number }>>('importJsmServices', { ids }),
};
