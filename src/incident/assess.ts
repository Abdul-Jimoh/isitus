import { verdictComment, resolveServices, type AdfDoc, type AffectedServiceRef } from '../domain/incident';
import { isLinked, matchAlert, type MatchResult, type VendorEvidence } from '../domain/match';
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
  /** Every linked vendor whose status was compared, live or from the snapshot. */
  vendorNames: string[];
  /** Linked vendors whose live status could not be fetched; their stored snapshot was used instead. */
  staleVendors: string[];
  /** Linked vendors with neither a live nor a stored status. */
  unreadVendors: string[];
  /** Watched vendors with no component linked to a service. */
  unlinkedVendors: string[];
  /** Affected services the incident names that are not set up in the app. */
  unknownServices: string[];
}

/**
 * Builds the evidence for one vendor. Status is fetched live, because a vendor may post minutes
 * after the team's incident opens; the stored snapshot is the fallback and supplies older history.
 */
async function evidenceFor(fetch: FetchLike, store: AssessStore, vendor: Vendor): Promise<{ e: VendorEvidence | null; mapping: ComponentMapping; stale: boolean }> {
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
      mapping,
      e: { vendor, mapping, components: summary.components, incidents: mergeIncidents(stored, [...summary.activeIncidents, ...recent]) },
      stale: isRetiredPage(summary.activeIncidents),
    };
  } catch {
    if (!cached) return { e: null, mapping, stale: true };
    return { mapping, e: { vendor, mapping, components: cached.summary.components, incidents: stored }, stale: true };
  }
}

export async function assessIncident(
  deps: { fetch: FetchLike; store: AssessStore },
  incident: { openedAt: string; affected: AffectedServiceRef[] },
): Promise<Assessment> {
  const [vendors, services] = await Promise.all([deps.store.listVendors(), deps.store.listServices()]);
  const results = await Promise.all(vendors.map((v) => evidenceFor(deps.fetch, deps.store, v)));
  const evidence = results.flatMap((r) => (r.e ? [r.e] : []));
  const namesWhere = (test: (r: (typeof results)[number], linked: boolean) => boolean) =>
    vendors.filter((_, i) => test(results[i]!, isLinked(results[i]!.mapping, services))).map((v) => v.name);
  const staleVendors = namesWhere((r, linked) => linked && r.stale && r.e !== null);
  const unreadVendors = namesWhere((r, linked) => linked && r.e === null);
  const unlinkedVendors = namesWhere((_, linked) => !linked);
  const named = resolveServices(incident.affected, services);
  const result = matchAlert({ at: incident.openedAt, serviceIds: named.ids, namesServices: incident.affected.length > 0 }, evidence, services);
  const vendorNames = namesWhere((r, linked) => linked && r.e !== null);
  const unknownServices = named.unknown;
  const coverage = { stale: staleVendors, unread: unreadVendors, unlinked: unlinkedVendors, unknownServices };
  return {
    result,
    text: summarize(result, coverage),
    comment: verdictComment(result, vendorNames, coverage),
    vendorNames,
    staleVendors,
    unreadVendors,
    unlinkedVendors,
    unknownServices,
  };
}
