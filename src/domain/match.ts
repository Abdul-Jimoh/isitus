import { isIncident } from './statuspage';
import type { ComponentMapping, Service, Vendor, VendorComponent, VendorIncident } from './types';

export type Verdict = 'likely-upstream' | 'partial' | 'no-vendor-issue';

/**
 * How far around the alert a vendor incident still counts. Vendors often post after customers
 * notice, so an incident that starts shortly after the alert is still evidence.
 */
export const WINDOW = {
  /** A vendor incident may start up to this long after the alert. */
  postedAfterAlertMs: 45 * 60_000,
  /** A resolved vendor incident counts if it ended no earlier than this before the alert. */
  resolvedBeforeAlertMs: 15 * 60_000,
} as const;

/**
 * Vendor incidents that were already open long before the alert. Many vendors keep small, local problems
 * open for hours or days (a delay at one carrier, one region). Those are real, but rarely the cause of a new
 * alert, so they can make the verdict Partial but not Likely upstream.
 */
export const LONG_RUNNING = {
  /** A minor, maintenance or unrated incident that started this long before the alert. */
  minorMs: 3 * 3_600_000,
  /** Any incident, whatever its impact, that started this long before the alert. */
  anyMs: 3 * 86_400_000,
} as const;

/** True when the vendor incident had been open long enough before the alert that it may be unrelated. */
export function isLongRunning(f: Pick<Finding, 'impact' | 'minutesBeforeAlert'>): boolean {
  const ms = f.minutesBeforeAlert * 60_000;
  if (ms > LONG_RUNNING.anyMs) return true;
  return ms > LONG_RUNNING.minorMs && (impactRank[f.impact] ?? 0) < 3;
}

/** A finding that can make the verdict Likely upstream: on the team's services, and not long-running. */
export const isStrong = (f: Pick<Finding, 'kind' | 'longRunning'>) => f.kind !== 'other-component' && !f.longRunning;

export interface VendorEvidence {
  vendor: Vendor;
  components: VendorComponent[];
  mapping: ComponentMapping;
  incidents: VendorIncident[];
}

export interface Alert {
  /** When the team's incident or first alert started. */
  at: string;
  /** The team's services the incident names as affected. Empty when it names none. */
  serviceIds: string[];
  /** True when the incident names affected services, even if none of them are set up in the app. */
  namesServices?: boolean;
}

export type MatchKind =
  /** The incident hits a component mapped to one of the alert's services. */
  | 'service'
  /** The vendor names no components, and the vendor is mapped to one of the alert's services. */
  | 'vendor-wide'
  /** The incident hits watched components that are not mapped to the alert's services. */
  | 'other-component';

export interface Finding {
  kind: MatchKind;
  vendorId: string;
  vendorName: string;
  incidentId: string;
  incidentName: string;
  url: string;
  impact: VendorIncident['impact'];
  status: string;
  startedAt: string;
  resolvedAt: string | null;
  /** Positive when the vendor incident started before the alert. */
  minutesBeforeAlert: number;
  /** Every component the vendor named. */
  componentNames: string[];
  /** The named components that are mapped to the hit services. Missing on verdicts stored before this was recorded. */
  hitComponentNames?: string[];
  services: { id: string; name: string; ownerTeam: string | null }[];
  /** Open since long before the alert (see LONG_RUNNING), so it may be unrelated. Missing on verdicts stored before this was recorded. */
  longRunning?: boolean;
}

export interface MatchResult {
  verdict: Verdict;
  alertAt: string;
  findings: Finding[];
  /** Vendors with at least one component linked to a service. The others are watched but not compared. */
  vendorsChecked: number;
}

const impactRank: Record<string, number> = { critical: 4, major: 3, minor: 2, maintenance: 1, none: 0, unknown: 0 };
const kindRank: Record<MatchKind, number> = { service: 2, 'vendor-wide': 1, 'other-component': 0 };

export function overlaps(incident: VendorIncident, alertMs: number): boolean {
  const start = Date.parse(incident.startedAt);
  if (Number.isNaN(start) || start > alertMs + WINDOW.postedAfterAlertMs) return false;
  if (incident.resolvedAt === null) return true;
  const end = Date.parse(incident.resolvedAt);
  return Number.isNaN(end) || end >= alertMs - WINDOW.resolvedBeforeAlertMs;
}

/** True when any component of the vendor is linked to a service that still exists. */
export const isLinked = (mapping: ComponentMapping, services: readonly Service[]): boolean =>
  Object.values(mapping).some((ids) => ids.some((sid) => services.some((s) => s.id === sid)));

/**
 * Decides whether a vendor incident explains the team's incident. Deterministic: the same inputs
 * always give the same verdict, and every finding carries the vendor's own record link.
 *
 * With no affected services on the alert, any mapped component counts as the team's. When the alert names
 * services that are not set up, nothing counts as the team's, so the verdict is Partial at most. Vendors with
 * no component mapped to any service are skipped: the team has not said it depends on them. A long-running
 * vendor incident (see LONG_RUNNING) on the team's services gives Partial, not Likely upstream.
 */
export function matchAlert(alert: Alert, vendors: readonly VendorEvidence[], services: readonly Service[]): MatchResult {
  const alertMs = Date.parse(alert.at);
  if (Number.isNaN(alertMs)) throw new Error(`alert time is not a date: ${alert.at}`);
  const serviceById = new Map(services.map((s) => [s.id, s]));
  const wanted = new Set(alert.serviceIds);
  // An incident that names only services the app does not know is about none of the team's mapped services.
  const anyService = wanted.size === 0 && !alert.namesServices;
  const relevant = (sid: string) => serviceById.has(sid) && (anyService || wanted.has(sid));

  const findings: Finding[] = [];
  let vendorsChecked = 0;
  for (const v of vendors) {
    const byId = new Map(v.components.map((c) => [c.id, c]));
    const vendorServices = new Set(Object.values(v.mapping).flat().filter(relevant));
    // A vendor with nothing mapped is watched but not depended on: its incidents are not evidence.
    if (!isLinked(v.mapping, services)) continue;
    vendorsChecked++;
    const names = (ids: readonly string[]) => ids.map((cid) => byId.get(cid)?.name).filter((n): n is string => Boolean(n));
    for (const incident of v.incidents) {
      if (!isIncident(incident, alertMs) || !overlaps(incident, alertMs)) continue;
      const hitServices = new Set(incident.componentIds.flatMap((cid) => v.mapping[cid] ?? []).filter(relevant));
      let kind: MatchKind | null = null;
      if (hitServices.size) kind = 'service';
      else if (!incident.componentIds.length && vendorServices.size) kind = 'vendor-wide';
      else if (incident.componentIds.some((cid) => byId.has(cid))) kind = 'other-component';
      else if (!incident.componentIds.length) kind = 'other-component';
      if (!kind) continue;

      const serviceIds = kind === 'vendor-wide' ? vendorServices : hitServices;
      const minutesBeforeAlert = Math.round((alertMs - Date.parse(incident.startedAt)) / 60_000);
      findings.push({
        kind,
        vendorId: v.vendor.id,
        vendorName: v.vendor.name,
        incidentId: incident.id,
        incidentName: incident.name,
        url: incident.url,
        impact: incident.impact,
        status: incident.status,
        startedAt: incident.startedAt,
        resolvedAt: incident.resolvedAt,
        minutesBeforeAlert,
        componentNames: names(incident.componentIds),
        hitComponentNames: names(incident.componentIds.filter((cid) => (v.mapping[cid] ?? []).some(relevant))),
        services: [...serviceIds]
          .map((sid) => serviceById.get(sid)!)
          .map((s) => ({ id: s.id, name: s.name, ownerTeam: s.ownerTeam })),
        longRunning: isLongRunning({ impact: incident.impact, minutesBeforeAlert }),
      });
    }
  }

  findings.sort(
    (a, b) =>
      Number(isStrong(b)) - Number(isStrong(a)) ||
      kindRank[b.kind] - kindRank[a.kind] ||
      (impactRank[b.impact] ?? 0) - (impactRank[a.impact] ?? 0) ||
      Math.abs(a.minutesBeforeAlert) - Math.abs(b.minutesBeforeAlert) ||
      a.incidentId.localeCompare(b.incidentId),
  );

  const verdict: Verdict = findings.some(isStrong)
    ? 'likely-upstream'
    : findings.length
      ? 'partial'
      : 'no-vendor-issue';
  return { verdict, alertAt: alert.at, findings, vendorsChecked };
}
