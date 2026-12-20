import { isIncident, leafComponents } from './statuspage';
import type { ComponentMapping, ComponentStatus, Service, VendorComponent, VendorIncident } from './types';

export interface CoverageVendor {
  id: string;
  name: string;
}

export interface CoverageCell {
  components: { name: string; status: ComponentStatus }[];
  /** Open incidents (impact above none) that hit one of these components. */
  incidents: { name: string; url: string }[];
}

export interface CoverageRow {
  service: Service;
  cells: Record<string, CoverageCell>;
  vendorCount: number;
}

export interface Coverage {
  vendors: CoverageVendor[];
  rows: CoverageRow[];
  covered: number;
}

export interface VendorInput {
  id: string;
  name: string;
  mapping: ComponentMapping;
  components: VendorComponent[];
  activeIncidents: Pick<VendorIncident, 'name' | 'url' | 'impact' | 'componentIds'>[];
}

/** Which vendor components each service depends on, with their current status. Services with no vendor come last. */
export function coverageGrid(services: readonly Service[], vendors: readonly VendorInput[]): Coverage {
  const rows: CoverageRow[] = services.map((service) => {
    const cells: Record<string, CoverageCell> = {};
    for (const v of vendors) {
      const leaves = leafComponents(v.components);
      const mine = leaves.filter((c) => v.mapping[c.id]?.includes(service.id));
      if (!mine.length) continue;
      const ids = new Set(mine.map((c) => c.id));
      cells[v.id] = {
        components: mine.map((c) => ({ name: c.name, status: c.status })).sort((a, b) => a.name.localeCompare(b.name)),
        incidents: v.activeIncidents
          .filter((i) => isIncident(i) && i.componentIds.some((id) => ids.has(id)))
          .map((i) => ({ name: i.name, url: i.url })),
      };
    }
    return { service, cells, vendorCount: Object.keys(cells).length };
  });
  rows.sort((a, b) => Number(b.vendorCount > 0) - Number(a.vendorCount > 0) || a.service.name.localeCompare(b.service.name));
  return {
    vendors: vendors.map((v) => ({ id: v.id, name: v.name })).sort((a, b) => a.name.localeCompare(b.name)),
    rows,
    covered: rows.filter((r) => r.vendorCount > 0).length,
  };
}
