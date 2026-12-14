import type { ComponentMapping, VendorComponent } from './types';

export type MappingMode = 'replace' | 'add' | 'clear';

/**
 * Applies one mapping edit. Ids that are not leaf components of the vendor, or
 * services that do not exist, are dropped so stale UI state cannot write junk.
 */
export function applyMapping(
  current: ComponentMapping,
  componentIds: readonly string[],
  serviceIds: readonly string[],
  mode: MappingMode,
  validComponentIds: ReadonlySet<string>,
  validServiceIds: ReadonlySet<string>,
): ComponentMapping {
  const next: ComponentMapping = { ...current };
  const services = [...new Set(serviceIds.filter((s) => validServiceIds.has(s)))];
  for (const id of new Set(componentIds)) {
    if (!validComponentIds.has(id)) continue;
    const merged =
      mode === 'clear'
        ? []
        : mode === 'add'
          ? [...new Set([...(next[id] ?? []).filter((s) => validServiceIds.has(s)), ...services])]
          : services;
    if (merged.length) next[id] = merged.sort();
    else delete next[id];
  }
  return next;
}

/** Drops a deleted service from every component that referenced it. */
export function withoutService(mapping: ComponentMapping, serviceId: string): ComponentMapping {
  const next: ComponentMapping = {};
  for (const [cid, sids] of Object.entries(mapping)) {
    const kept = sids.filter((s) => s !== serviceId);
    if (kept.length) next[cid] = kept;
  }
  return next;
}

export function mappedCount(mapping: ComponentMapping, leaves: readonly VendorComponent[]): number {
  return leaves.filter((c) => (mapping[c.id]?.length ?? 0) > 0).length;
}
