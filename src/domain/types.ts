export type VendorSource =
  | { kind: 'statuspage'; pageId: string }
  | { kind: 'domain'; domain: string };

export interface CatalogueVendor {
  id: string;
  name: string;
  category: string;
  statusPageUrl: string;
  /** Hosts the page used before; people still paste them. */
  formerHosts?: readonly string[];
  source: VendorSource;
}

export type ComponentStatus =
  | 'operational'
  | 'degraded_performance'
  | 'partial_outage'
  | 'major_outage'
  | 'under_maintenance'
  | 'unknown';

export type Indicator = 'none' | 'minor' | 'major' | 'critical' | 'maintenance' | 'unknown';

export interface VendorComponent {
  id: string;
  name: string;
  status: ComponentStatus;
  groupId: string | null;
  isGroup: boolean;
  position: number;
}

export interface IncidentUpdate {
  status: string;
  body: string;
  createdAt: string;
}

export interface VendorIncident {
  id: string;
  name: string;
  status: string;
  impact: Indicator;
  createdAt: string;
  startedAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  url: string;
  componentIds: string[];
  updates: IncidentUpdate[];
}

export interface VendorSummary {
  pageId: string;
  name: string;
  url: string;
  indicator: Indicator;
  description: string;
  components: VendorComponent[];
  activeIncidents: VendorIncident[];
}

export interface Vendor {
  id: string;
  name: string;
  statusPageUrl: string;
  source: VendorSource;
  catalogueId: string | null;
  addedAt: string;
}

export interface Service {
  id: string;
  name: string;
  ownerTeam: string | null;
  /** Set when the service was imported from Jira Service Management's service registry. */
  jsmServiceId: string | null;
}

/** componentId -> ids of the team's services that depend on it */
export type ComponentMapping = Record<string, string[]>;
