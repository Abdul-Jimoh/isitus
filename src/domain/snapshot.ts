import type { VendorIncident } from './types';

export const SNAPSHOT_MAX_INCIDENTS = 100;
/** Forge KVS caps one value at 240 KiB; stay well under it. */
export const SNAPSHOT_MAX_BYTES = 200_000;
const KEEP_UPDATES = 3;
const MAX_UPDATE_CHARS = 600;

const compact = (i: VendorIncident): VendorIncident => ({
  ...i,
  updates: [...i.updates]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, KEEP_UPDATES)
    .map((u) => ({ ...u, body: u.body.length > MAX_UPDATE_CHARS ? `${u.body.slice(0, MAX_UPDATE_CHARS - 1)}…` : u.body })),
});

/**
 * Folds freshly fetched incidents into the stored history. Vendors only publish their latest ~50
 * incidents, so older ones survive here for matching and the history page. Newest first.
 */
export function mergeIncidents(
  previous: readonly VendorIncident[],
  fresh: readonly VendorIncident[],
  maxIncidents = SNAPSHOT_MAX_INCIDENTS,
  maxBytes = SNAPSHOT_MAX_BYTES,
): VendorIncident[] {
  const byId = new Map<string, VendorIncident>();
  for (const i of previous) byId.set(i.id, i);
  for (const i of fresh) {
    const old = byId.get(i.id);
    if (!old || i.updatedAt >= old.updatedAt) byId.set(i.id, compact(i));
  }
  const out = [...byId.values()]
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt) || a.id.localeCompare(b.id))
    .slice(0, maxIncidents);
  while (out.length && JSON.stringify(out).length > maxBytes) out.pop();
  return out;
}

/** True when the stored history is at its size limit, so older incidents may have been dropped. */
export const snapshotFull = (incidents: readonly VendorIncident[]): boolean =>
  incidents.length >= SNAPSHOT_MAX_INCIDENTS || JSON.stringify(incidents).length > SNAPSHOT_MAX_BYTES * 0.9;
