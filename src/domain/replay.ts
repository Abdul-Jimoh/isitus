import { matchAlert, type MatchResult } from './match';
import { isIncident } from './statuspage';
import type { ComponentMapping, Service, Vendor, VendorComponent, VendorIncident } from './types';

/** When the team's own incident opened, relative to the vendor incident being replayed. */
export type ReplayMoment = 'before-post' | 'during' | 'after';
/** What the team's service depends on: their saved mapping, a component the outage hit, or another one. */
export type ReplayDependency = 'saved' | 'hit' | 'other';

export interface ReplayData {
  vendor: Vendor;
  components: VendorComponent[];
  incidents: VendorIncident[];
  /** The saved mapping and services; empty when the vendor is not watched. */
  mapping: ComponentMapping;
  services: Service[];
}

const MIN = 60_000;

/** Stands in for the team's own service, so a replay needs no setup. */
export const SAMPLE_SERVICE: Service = { id: 'replay-sample', name: 'Sample service', ownerTeam: 'Your team', jsmServiceId: null };

/** Finished outages that can be replayed, newest first. */
export const replayable = (incidents: readonly VendorIncident[]): VendorIncident[] =>
  incidents
    .filter((i) => isIncident(i) && i.impact !== 'maintenance' && i.resolvedAt !== null && Date.parse(i.resolvedAt) > Date.parse(i.startedAt))
    .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));

export function replayMoment(incident: VendorIncident, moment: ReplayMoment): string {
  const start = Date.parse(incident.startedAt);
  const end = Date.parse(incident.resolvedAt ?? incident.startedAt);
  const at = moment === 'before-post' ? start - 10 * MIN : moment === 'during' ? start + Math.min(20 * MIN, (end - start) / 2) : end + 120 * MIN;
  return new Date(at).toISOString();
}

export interface ReplaySetup {
  mapping: ComponentMapping;
  services: Service[];
  /** The component the sample service depends on; null with a saved mapping, or when the vendor named none. */
  component: VendorComponent | null;
}

/** The mapping a replay uses, or null when that choice does not apply to this vendor or incident. */
export function replaySetup(data: ReplayData, incident: VendorIncident, dependency: ReplayDependency): ReplaySetup | null {
  if (dependency === 'saved') {
    const known = new Set(data.services.map((s) => s.id));
    return Object.values(data.mapping).some((ids) => ids.some((id) => known.has(id))) ? { mapping: data.mapping, services: data.services, component: null } : null;
  }
  const leaves = data.components.filter((c) => !c.isGroup);
  const hit = new Set(incident.componentIds);
  if (dependency === 'other') {
    // Prefer a component nothing else hit around then, so the verdict is about this outage.
    const from = Date.parse(incident.startedAt) - 60 * MIN;
    const to = Date.parse(incident.resolvedAt ?? incident.startedAt) + 180 * MIN;
    const busy = new Set(
      data.incidents
        .filter((i) => Date.parse(i.startedAt) <= to && (i.resolvedAt === null || Date.parse(i.resolvedAt) >= from))
        .flatMap((i) => i.componentIds),
    );
    const component = leaves.find((c) => !hit.has(c.id) && !busy.has(c.id)) ?? leaves.find((c) => !hit.has(c.id));
    return incident.componentIds.length && component ? sample(component) : null;
  }
  if (!incident.componentIds.length) {
    // The vendor named no components, so depending on any part of it is all there is to go on.
    return leaves[0] ? { ...sample(leaves[0]), component: null } : null;
  }
  const component = leaves.find((c) => hit.has(c.id));
  return component ? sample(component) : null;
}

const sample = (component: VendorComponent): ReplaySetup => ({ mapping: { [component.id]: [SAMPLE_SERVICE.id] }, services: [SAMPLE_SERVICE], component });

/** The verdict a team would have got, from the same matching code that live incidents go through. */
export function replay(data: ReplayData, setup: ReplaySetup, at: string): MatchResult {
  return matchAlert({ at, serviceIds: [] }, [{ vendor: data.vendor, components: data.components, mapping: setup.mapping, incidents: data.incidents }], setup.services);
}
