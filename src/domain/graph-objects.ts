import { createHash } from 'node:crypto';
import { leafComponents } from './statuspage';
import type { ComponentMapping, Service, Vendor, VendorComponent, VendorIncident, VendorSummary } from './types';

export const COMPONENT_TYPE = 'atlassian:software-service';
export const INCIDENT_TYPE = 'atlassian:document';
const MAX_TEXT = 30_000;

/** Vendor status is public; the mapped services are visible to anyone on the site. */
const EVERYONE = [{ accessControls: [{ principals: [{ type: 'EVERYONE' as const }] }] }];

export interface GraphObject {
  schemaVersion: string;
  id: string;
  updateSequenceNumber: number;
  displayName: string;
  description: string;
  url: string;
  createdAt: string;
  lastUpdatedAt: string;
  permissions: typeof EVERYONE;
  [attributes: `atlassian:${string}`]: unknown;
}

export const componentObjectId = (vendorId: string, componentId: string) => `isitus:component:${vendorId}:${componentId}`;
export const incidentObjectId = (vendorId: string, incidentId: string) => `isitus:incident:${vendorId}:${incidentId}`;

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'vendor';

const describeServices = (ids: readonly string[], services: ReadonlyMap<string, Service>) =>
  ids
    .map((id) => services.get(id))
    .filter((s): s is Service => Boolean(s))
    .map((s) => (s.ownerTeam ? `${s.name} (owned by ${s.ownerTeam})` : s.name));

export interface GraphContext {
  vendor: Vendor;
  summary: VendorSummary;
  mapping: ComponentMapping;
  services: readonly Service[];
  now: string;
}

const componentLabel = (c: VendorComponent, groups: ReadonlyMap<string, VendorComponent>) => {
  const group = c.groupId ? groups.get(c.groupId) : undefined;
  return group ? `${c.name} (${group.name})` : c.name;
};

export function buildComponentObjects(ctx: GraphContext): GraphObject[] {
  const { vendor, summary, mapping, now } = ctx;
  const services = new Map(ctx.services.map((s) => [s.id, s]));
  const groups = new Map(summary.components.filter((c) => c.isGroup).map((c) => [c.id, c]));
  return leafComponents(summary.components).map((c) => {
    const yours = describeServices(mapping[c.id] ?? [], services);
    const status = c.status.replace(/_/g, ' ');
    return {
      schemaVersion: '2.0',
      id: componentObjectId(vendor.id, c.id),
      updateSequenceNumber: Date.parse(now),
      displayName: `${vendor.name} › ${componentLabel(c, groups)}`,
      description:
        `${vendor.name} status page component. Current status: ${status}. ` +
        (yours.length ? `Your services that depend on it: ${yours.join(', ')}.` : 'Not mapped to any of your services.'),
      url: vendor.statusPageUrl,
      createdAt: vendor.addedAt,
      lastUpdatedAt: now,
      permissions: EVERYONE,
      'atlassian:software-service': {
        serviceType: 'vendor-component',
        tags: ['vendor', slug(vendor.name), c.status],
      },
    };
  });
}

export function buildIncidentObject(ctx: GraphContext, incident: VendorIncident): GraphObject {
  const { vendor, summary, mapping } = ctx;
  const services = new Map(ctx.services.map((s) => [s.id, s]));
  const byId = new Map(summary.components.map((c) => [c.id, c]));
  const groups = new Map(summary.components.filter((c) => c.isGroup).map((c) => [c.id, c]));
  const components = incident.componentIds
    .map((id) => byId.get(id))
    .filter((c): c is VendorComponent => Boolean(c));
  const serviceIds = [...new Set(incident.componentIds.flatMap((id) => mapping[id] ?? []))];
  const yours = describeServices(serviceIds, services);

  const header = [
    `${vendor.name} incident: ${incident.name}`,
    `Impact: ${incident.impact}. Status: ${incident.status}.`,
    `Started: ${incident.startedAt}. Resolved: ${incident.resolvedAt ?? 'not yet'}.`,
    components.length
      ? `Affected ${vendor.name} components: ${components.map((c) => componentLabel(c, groups)).join(', ')}.`
      : `${vendor.name} did not list affected components.`,
    yours.length ? `Your affected services: ${yours.join(', ')}.` : 'None of your mapped services are affected.',
    `Vendor record: ${incident.url}`,
  ];
  const updates = [...incident.updates]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((u) => `${u.createdAt} [${u.status}] ${u.body}`);
  const text = [...header, '', 'Updates, newest first:', ...updates].join('\n').slice(0, MAX_TEXT);

  return {
    schemaVersion: '1.0',
    id: incidentObjectId(vendor.id, incident.id),
    updateSequenceNumber: Date.parse(ctx.now),
    displayName: `${vendor.name} incident: ${incident.name}`,
    description: header.slice(1, 5).join(' '),
    url: incident.url,
    createdAt: incident.createdAt,
    lastUpdatedAt: incident.updatedAt,
    permissions: EVERYONE,
    'atlassian:document': {
      // The API accepts lowercase `web-page`; the SDK's WEB_PAGE enum is rejected.
      type: { category: 'web-page', mimeType: 'text/plain' },
      content: { mimeType: 'text/plain', text },
      labels: ['vendor-incident', slug(vendor.name), `impact-${incident.impact}`, slug(incident.status)],
    },
  };
}

/** Hash of what the object says, ignoring the fields that change on every poll. */
export function contentHash(o: GraphObject): string {
  const { updateSequenceNumber: _usn, lastUpdatedAt: _at, ...rest } = o;
  return createHash('sha256').update(stableJson(rest)).digest('hex').slice(0, 16);
}

function stableJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stableJson).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.keys(v)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableJson((v as Record<string, unknown>)[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(v);
}

/** Objects whose content differs from what was last accepted by the graph. */
export function changedObjects(objects: readonly GraphObject[], sent: Readonly<Record<string, string>>) {
  return objects.filter((o) => sent[o.id] !== contentHash(o));
}
