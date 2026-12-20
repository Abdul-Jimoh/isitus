import type {
  ComponentStatus,
  Indicator,
  IncidentUpdate,
  VendorComponent,
  VendorIncident,
  VendorSummary,
} from './types';

export class StatusPageFormatError extends Error {}

const COMPONENT_STATUSES: readonly ComponentStatus[] = [
  'operational',
  'degraded_performance',
  'partial_outage',
  'major_outage',
  'under_maintenance',
];
const INDICATORS: readonly Indicator[] = ['none', 'minor', 'major', 'critical', 'maintenance'];

type Json = Record<string, unknown>;

const isObj = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);

function str(o: Json, key: string, where: string): string {
  const v = o[key];
  if (typeof v !== 'string') throw new StatusPageFormatError(`${where}.${key} is not a string`);
  return v;
}

const optStr = (o: Json, key: string): string | null => (typeof o[key] === 'string' ? (o[key] as string) : null);

function arr(o: Json, key: string, where: string): unknown[] {
  const v = o[key];
  if (!Array.isArray(v)) throw new StatusPageFormatError(`${where}.${key} is not an array`);
  return v;
}

export const toComponentStatus = (s: unknown): ComponentStatus =>
  COMPONENT_STATUSES.includes(s as ComponentStatus) ? (s as ComponentStatus) : 'unknown';

export const toIndicator = (s: unknown): Indicator =>
  INDICATORS.includes(s as Indicator) ? (s as Indicator) : 'unknown';

export function parseComponent(raw: unknown, i: number): VendorComponent {
  const where = `components[${i}]`;
  if (!isObj(raw)) throw new StatusPageFormatError(`${where} is not an object`);
  return {
    id: str(raw, 'id', where),
    name: str(raw, 'name', where),
    status: toComponentStatus(raw.status),
    groupId: optStr(raw, 'group_id'),
    isGroup: raw.group === true,
    position: typeof raw.position === 'number' ? raw.position : i,
  };
}

function parseUpdate(raw: unknown): IncidentUpdate | null {
  if (!isObj(raw) || typeof raw.created_at !== 'string') return null;
  return {
    status: typeof raw.status === 'string' ? raw.status : '',
    body: typeof raw.body === 'string' ? raw.body : '',
    createdAt: raw.created_at,
  };
}

// Statuspage lists affected components on the incident and on each update
// (affected_components[].code); either can be missing, so take the union.
function affectedComponentIds(components: unknown[], updates: unknown[]): string[] {
  const ids = new Set<string>();
  for (const c of components) if (isObj(c) && typeof c.id === 'string') ids.add(c.id);
  for (const u of updates) {
    if (!isObj(u) || !Array.isArray(u.affected_components)) continue;
    for (const a of u.affected_components) if (isObj(a) && typeof a.code === 'string') ids.add(a.code);
  }
  return [...ids];
}

export function parseIncident(raw: unknown, i: number): VendorIncident {
  const where = `incidents[${i}]`;
  if (!isObj(raw)) throw new StatusPageFormatError(`${where} is not an object`);
  const createdAt = str(raw, 'created_at', where);
  const components = Array.isArray(raw.components) ? raw.components : [];
  const updates = Array.isArray(raw.incident_updates) ? raw.incident_updates : [];
  return {
    id: str(raw, 'id', where),
    name: str(raw, 'name', where),
    status: str(raw, 'status', where),
    impact: toIndicator(raw.impact),
    createdAt,
    // started_at is when the vendor says impact began; it can predate the post.
    startedAt: optStr(raw, 'started_at') ?? createdAt,
    updatedAt: optStr(raw, 'updated_at') ?? createdAt,
    resolvedAt: optStr(raw, 'resolved_at'),
    url: optStr(raw, 'shortlink') ?? '',
    componentIds: affectedComponentIds(components, updates),
    updates: updates.map(parseUpdate).filter((u): u is IncidentUpdate => u !== null),
  };
}

export function parseSummary(raw: unknown): VendorSummary {
  if (!isObj(raw)) throw new StatusPageFormatError('summary is not an object');
  const page = raw.page;
  if (!isObj(page)) throw new StatusPageFormatError('summary.page is missing');
  const status = isObj(raw.status) ? raw.status : {};
  const url = optStr(page, 'url') ?? '';
  return {
    pageId: str(page, 'id', 'page'),
    name: str(page, 'name', 'page'),
    url,
    indicator: toIndicator(status.indicator),
    description: typeof status.description === 'string' ? status.description : '',
    components: arr(raw, 'components', 'summary').map(parseComponent),
    activeIncidents: withIncidentUrls((Array.isArray(raw.incidents) ? raw.incidents : []).map(parseIncident), url),
  };
}

/**
 * Statuspage gives each incident a shortlink; compatible pages (OpenAI) do not,
 * so fall back to the page's own incident URL.
 */
export function parseIncidents(raw: unknown, statusPageUrl: string): VendorIncident[] {
  if (!isObj(raw)) throw new StatusPageFormatError('incidents response is not an object');
  return withIncidentUrls(arr(raw, 'incidents', 'incidents').map(parseIncident), statusPageUrl);
}

function withIncidentUrls(incidents: VendorIncident[], statusPageUrl: string): VendorIncident[] {
  const base = statusPageUrl.replace(/\/+$/, '');
  return incidents.map((i) => (i.url || !base ? i : { ...i, url: `${base}/incidents/${i.id}` }));
}

export interface ComponentGroup {
  group: VendorComponent | null;
  components: VendorComponent[];
}

/**
 * Orders components the way the vendor's status page shows them: top-level
 * entries by position, each group followed by its children. Ungrouped leaves
 * form groups of their own with group = null.
 */
export function groupComponents(components: readonly VendorComponent[]): ComponentGroup[] {
  const byPos = [...components].sort((a, b) => a.position - b.position);
  const children = new Map<string, VendorComponent[]>();
  for (const c of byPos) {
    if (c.groupId && !c.isGroup) children.set(c.groupId, [...(children.get(c.groupId) ?? []), c]);
  }
  const groupIds = new Set(byPos.filter((c) => c.isGroup).map((c) => c.id));
  const out: ComponentGroup[] = [];
  for (const c of byPos) {
    if (c.isGroup) out.push({ group: c, components: children.get(c.id) ?? [] });
    else if (!c.groupId || !groupIds.has(c.groupId)) out.push({ group: null, components: [c] });
  }
  return out;
}

/** Leaf components only: groups are containers, never mapping targets. */
export const leafComponents = (components: readonly VendorComponent[]): VendorComponent[] =>
  components.filter((c) => !c.isGroup);

const SEVERITY: Record<ComponentStatus, number> = {
  operational: 0,
  under_maintenance: 1,
  unknown: 1,
  degraded_performance: 2,
  partial_outage: 3,
  major_outage: 4,
};

export const statusSeverity = (s: ComponentStatus): number => SEVERITY[s];

/** The parts of a vendor post that tell a notice from an incident; summaries the UI holds may carry fewer. */
type PostLike = Pick<VendorIncident, 'impact'> & Partial<Pick<VendorIncident, 'componentIds' | 'resolvedAt' | 'startedAt' | 'name' | 'updates'>>;

const NOTICE_TEXT = /\b(no longer (being )?updated|status page|has moved|is available at|welcome)\b/i;
const PINNED_MS = 3 * 24 * 60 * 60_000;

/**
 * A post that is not evidence of trouble: a notice the vendor pinned, such as "our status page has moved".
 * Notices are rated impact "none", name no components and stay open. Many real outages are also rated
 * "none" (Jira's five-hour sign-in failure, Sentry's stopped ingestion), so the rating alone is not enough:
 * the post must also read like a notice, or have stayed open for days by `atMs`.
 */
export function isNotice(i: PostLike, atMs?: number): boolean {
  if (i.impact !== 'none' || i.componentIds?.length || i.resolvedAt) return false;
  if (NOTICE_TEXT.test([i.name ?? '', ...(i.updates ?? []).map((u) => u.body)].join(' '))) return true;
  return atMs !== undefined && i.startedAt !== undefined && atMs - Date.parse(i.startedAt) > PINNED_MS;
}

/** A vendor post that counts as trouble. Pass `atMs` to also treat long-open, impact-none posts as notices. */
export const isIncident = (i: PostLike, atMs?: number) =>
  !isNotice(i, atMs);

/** "minor impact", or "no impact rating" for posts the vendor rated "none". */
export const impactText = (impact: string) => (impact === 'none' ? 'no impact rating' : `${impact} impact`);

/**
 * True when the vendor pinned a notice saying this page is no longer updated, as Cloudflare did when it moved:
 * the old address kept answering with the status of the day it was left.
 */
export const isRetiredPage = (active: readonly VendorIncident[]): boolean =>
  active.some((i) => i.impact === 'none' && /\bno longer (being )?updated\b/i.test([i.name, ...i.updates.map((u) => u.body)].join(' ')));
