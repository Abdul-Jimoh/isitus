import { verdictComment, resolveServiceIds, type AdfDoc, type AffectedServiceRef } from '../domain/incident';
import { matchAlert, type MatchResult, type VendorEvidence } from '../domain/match';
import { isRetiredPage } from '../domain/statuspage';
import { mergeIncidents } from '../domain/snapshot';
import { summarize, type VerdictText } from '../domain/summary';
import type { ComponentMapping, Service, Vendor, VendorIncident, VendorSummary } from '../domain/types';
import { fetchIncidents, fetchSummary, type FetchLike } from '../statuspage/client';

export interface AssessStore {
  listVendors(): Promise<Vendor[]>;
  listServices(): Promise<Service[]>;
  getMapping(vendorId: string): Promise<ComponentMapping>;
  getSummary(vendorId: string): Promise<{ summary: VendorSummary } | undefined>;
  getIncidents(vendorId: string): Promise<VendorIncident[]>;
}

export interface Assessment {
  result: MatchResult;
  text: VerdictText;
  comment: AdfDoc;
  /** Every vendor whose status was checked, live or from the snapshot. */
  vendorNames: string[];
  /** Vendors whose live status could not be fetched; their stored snapshot was used instead. */
  staleVendors: string[];
}

/**
 * Builds the evidence for one vendor. Status is fetched live, because a vendor may post minutes
 * after the team's incident opens; the stored snapshot is the fallback and supplies older history.
 */
async function evidenceFor(fetch: FetchLike, store: AssessStore, vendor: Vendor): Promise<{ e: VendorEvidence | null; stale: boolean }> {
  const [mapping, stored, cached] = await Promise.all([
    store.getMapping(vendor.id),
    store.getIncidents(vendor.id),
    store.getSummary(vendor.id),
  ]);
  try {
    const [summary, recent] = await Promise.all([
      fetchSummary(fetch, vendor.source),
      fetchIncidents(fetch, vendor.source, vendor.statusPageUrl),
    ]);
    return {
      e: { vendor, mapping, components: summary.components, incidents: mergeIncidents(stored, [...summary.activeIncidents, ...recent]) },
      stale: isRetiredPage(summary.activeIncidents),
    };
  } catch {
    if (!cached) return { e: null, stale: true };
    return { e: { vendor, mapping, components: cached.summary.components, incidents: stored }, stale: true };
  }
}

export async function assessIncident(
  deps: { fetch: FetchLike; store: AssessStore },
  incident: { openedAt: string; affected: AffectedServiceRef[] },
): Promise<Assessment> {
  const [vendors, services] = await Promise.all([deps.store.listVendors(), deps.store.listServices()]);
  const results = await Promise.all(vendors.map((v) => evidenceFor(deps.fetch, deps.store, v)));
  const evidence = results.flatMap((r) => (r.e ? [r.e] : []));
  const staleVendors = vendors.filter((_, i) => results[i]!.stale).map((v) => v.name);
  const result = matchAlert({ at: incident.openedAt, serviceIds: resolveServiceIds(incident.affected, services) }, evidence, services);
  const vendorNames = evidence.map((e) => e.vendor.name);
  return { result, text: summarize(result), comment: verdictComment(result, vendorNames), vendorNames, staleVendors };
}
