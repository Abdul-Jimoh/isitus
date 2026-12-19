import { WINDOW, type Finding } from '../domain/match';
import type { VendorIncident } from '../domain/types';

/** A new incident is checked again on every poll until no later vendor post could still count, plus a margin. */
export const RECHECK_FOR_MS = WINDOW.postedAfterAlertMs + 15 * 60_000;

export interface WatchedIncident {
  issueId: string;
  openedAt: string;
}

/** Splits the watched incidents into those to check again now and those whose matching window has closed. */
export function dueForRecheck(watched: readonly WatchedIncident[], nowMs: number): { due: WatchedIncident[]; done: WatchedIncident[] } {
  const open = (w: WatchedIncident) => nowMs - Date.parse(w.openedAt) <= RECHECK_FOR_MS;
  return { due: watched.filter(open), done: watched.filter((w) => !open(w)) };
}

/**
 * Brings the state of each finding (status, impact, name, end time) up to the latest vendor record.
 * Which incidents count, and so the verdict, stays as it was decided.
 */
export function freshenFindings(findings: readonly Finding[], latest: ReadonlyMap<string, readonly VendorIncident[]>): Finding[] {
  return findings.map((f) => {
    const i = latest.get(f.vendorId)?.find((x) => x.id === f.incidentId);
    return i ? { ...f, incidentName: i.name, impact: i.impact, status: i.status, resolvedAt: i.resolvedAt } : f;
  });
}
