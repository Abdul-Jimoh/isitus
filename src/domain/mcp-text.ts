import type { Finding, Verdict } from './match';
import { coverageNotes, findingLine } from './summary';
import { isIncident } from './statuspage';
import type { Indicator, VendorComponent, VendorIncident } from './types';
import { leafComponents } from './statuspage';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
export const MAX_LOOKBACK_DAYS = 90;
export const DEFAULT_RANGE_DAYS = 30;

type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

/**
 * When the trouble started: an ISO 8601 time, a relative time such as "20m", "2h" or "1d"
 * (that long ago), or empty for now. Limited to the last 90 days, as that is the history kept.
 */
export function parseSince(input: unknown, now: Date): Parsed<Date> {
  const raw = typeof input === 'string' ? input.trim() : '';
  if (!raw) return { ok: true, value: now };
  const rel = /^(\d+)\s*(m|min|mins|minutes?|h|hrs?|hours?|d|days?)(\s+ago)?$/i.exec(raw);
  let at: Date;
  if (rel) {
    const n = Number(rel[1]);
    const unit = rel[2]!.toLowerCase()[0];
    at = new Date(now.getTime() - n * (unit === 'm' ? MINUTE : unit === 'h' ? 60 * MINUTE : DAY));
  } else {
    at = /^\d+$/.test(raw) ? new Date(NaN) : new Date(raw);
    if (Number.isNaN(at.getTime())) return { ok: false, error: `"${raw}" is not a time. Use an ISO 8601 time such as 2026-12-17T09:30:00Z, or a relative time such as 20m, 2h or 1d.` };
  }
  if (Number.isNaN(at.getTime()) || now.getTime() - at.getTime() > MAX_LOOKBACK_DAYS * DAY) return { ok: false, error: `Only the last ${MAX_LOOKBACK_DAYS} days can be checked.` };
  if (at.getTime() > now.getTime() + 5 * MINUTE) return { ok: false, error: 'The time is in the future.' };
  if (now.getTime() - at.getTime() > MAX_LOOKBACK_DAYS * DAY) return { ok: false, error: `Only the last ${MAX_LOOKBACK_DAYS} days can be checked.` };
  return { ok: true, value: at };
}

/** A look-back window in days: "7d", "30 days", "12" or empty (30). Capped at 90. */
export function parseRangeDays(input: unknown): Parsed<number> {
  if (input === undefined || input === null || input === '') return { ok: true, value: DEFAULT_RANGE_DAYS };
  const raw = String(input).trim();
  const m = /^(\d+)\s*(d|days?)?$/i.exec(raw);
  if (!m) return { ok: false, error: `"${raw}" is not a range. Use a number of days such as 7d or 30d.` };
  const days = Number(m[1]);
  if (days < 1) return { ok: false, error: 'The range must be at least 1 day.' };
  return { ok: true, value: Math.min(days, MAX_LOOKBACK_DAYS) };
}

export interface ToolVerdict {
  /** The service asked about, or null for "any mapped service". */
  service: string | null;
  at: string;
  verdict: Verdict;
  title: string;
  headline: string;
  findings: Finding[];
  vendorsChecked: string[];
  staleVendors: string[];
  /** Missing on records saved before these were kept. */
  unreadVendors?: string[];
  unlinkedVendors?: string[];
  unknownServices?: string[];
}

/** The is_it_us answer for an MCP client. Every vendor claim carries the vendor's own link. */
export function verdictForTool(v: ToolVerdict): string {
  const scope = v.service ? `service "${v.service}"` : 'any of the team\'s mapped services';
  const lines = [
    `Verdict for ${scope} at ${v.at}: ${v.title}.`,
    v.headline,
    ...v.findings.slice(0, 8).map((f) => `- ${findingLine(f, v.at, 'the time checked')}`),
    `Vendors checked: ${v.vendorsChecked.join(', ') || 'none'}.`,
  ];
  if (v.findings.length > 8) lines.push(`${v.findings.length - 8} more vendor incidents overlap this time.`);
  lines.push(...coverageNotes({ stale: v.staleVendors, unread: v.unreadVendors, unlinked: v.unlinkedVendors, unknownServices: v.unknownServices }));
  lines.push(
    'Rule: a vendor incident counts if it was open at that time, ended no more than 15 minutes before, or started up to 45 minutes after. Only vendors with components mapped to the team\'s services count.',
  );
  return lines.join('\n');
}

const minutesBetween = (from: number, to: number) => Math.max(0, Math.round((to - from) / MINUTE));

/** "45 min", "4 h 20 min", "3 d 7 h". */
export function duration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  if (h < 48) return minutes % 60 ? `${h} h ${minutes % 60} min` : `${h} h`;
  return `${Math.floor(h / 24)} d ${h % 24} h`;
}

/** Minutes covered by at least one interval: overlapping incidents count once. */
export function coveredMinutes(intervals: readonly [number, number][]): number {
  const sorted = intervals.filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]);
  let total = 0;
  let cur: [number, number] | null = null;
  for (const [a, b] of sorted) {
    if (cur && a <= cur[1]) cur[1] = Math.max(cur[1], b);
    else {
      if (cur) total += cur[1] - cur[0];
      cur = [a, b];
    }
  }
  if (cur) total += cur[1] - cur[0];
  return Math.round(total / MINUTE);
}

export const HISTORY_LIST_MAX = 100;

/**
 * A vendor's incidents that started in the last `days` days, newest first. The headline figure is
 * the time at least one incident was open inside the window (overlaps counted once), which is what
 * a vendor review or SLA claim needs. Maintenance and impact-none notices are left out.
 */
export function historyForTool(vendor: { name: string; statusPageUrl: string }, incidents: readonly VendorIncident[], days: number, now: Date, recordFrom?: string): string {
  const end = now.getTime();
  const asked = end - days * DAY;
  // Days before the stored history begins are unknown, not quiet, so they stay out of every figure.
  const since = Math.max(asked, recordFrom ? Math.min(Date.parse(recordFrom), end) : asked);
  const gap = since > asked ? ` The stored history is complete only from ${new Date(since).toISOString().slice(0, 10)}, so the figures cover the time since then.` : '';
  const resolvedBy = (i: VendorIncident) => (i.resolvedAt && Date.parse(i.resolvedAt) <= end ? Date.parse(i.resolvedAt) : null);
  // Every incident open at any point in the window, including ones that started before it.
  const inRange = incidents
    .filter((i) => isIncident(i) && i.impact !== 'maintenance' && Date.parse(i.startedAt) < end && (resolvedBy(i) ?? end) > since)
    .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
  const head = `${vendor.name}, last ${days} days (status page ${vendor.statusPageUrl}):`;
  if (!inRange.length) return `${head} no incidents recorded. History covers what Is It Us? has stored since the vendor was added, plus the vendor's recent public history.${gap}`;
  const rows = inRange.map((i) => {
    const started = Date.parse(i.startedAt);
    const resolved = resolvedBy(i);
    // The duration shown is the incident's own; the window total clips it to the period.
    return { i, from: Math.max(started, since), to: resolved ?? end, resolved, minutes: minutesBetween(started, resolved ?? end) };
  });
  const covered = coveredMinutes(rows.map((r) => [r.from, r.to]));
  const share = ((covered / Math.max(1, (end - since) / MINUTE)) * 100).toFixed(1);
  const byImpact = new Map<string, number>();
  for (const { i } of rows) byImpact.set(i.impact, (byImpact.get(i.impact) ?? 0) + 1);
  const impacts = [...byImpact].map(([k, n]) => `${n} ${k}`).join(', ');
  return [
    `${head} ${rows.length} ${rows.length === 1 ? 'incident' : 'incidents'} open during the period (${impacts}). At least one incident was open for ${duration(covered)} (${covered} minutes, ${share}% of the period); overlapping incidents are counted once.${gap}`,
    'Most incidents affect only some components or regions, so this is time with a reported problem somewhere, not time your service was down.',
    ...rows.slice(0, HISTORY_LIST_MAX).map(({ i, minutes, resolved }) =>
      `- ${new Date(i.startedAt).toISOString().slice(0, 16).replace('T', ' ')} UTC "${i.name}" (${i.impact}, ${resolved !== null ? `resolved after ${duration(minutes)}` : `${i.status === 'resolved' ? 'open' : i.status}, open ${duration(minutes)} so far`}): ${i.url}`,
    ),
    ...(rows.length > HISTORY_LIST_MAX ? [`${rows.length - HISTORY_LIST_MAX} older incidents not listed; ask for a shorter range to see them.`] : []),
  ].join('\n');
}

export interface CurrentStatus {
  name: string;
  statusPageUrl: string;
  indicator: Indicator;
  description: string;
  components: VendorComponent[];
  /** Ids of components the team mapped to a service. */
  mappedIds: ReadonlySet<string>;
}

/**
 * Vendors whose status page shows trouble right now with no incident among the findings: a vendor
 * can mark components degraded without opening an incident, which the incident match cannot see.
 */
export function statusWithoutIncident(rows: readonly CurrentStatus[], vendorsWithFindings: ReadonlySet<string>): string[] {
  return rows
    .filter((r) => r.indicator !== 'none' && r.indicator !== 'unknown' && r.indicator !== 'maintenance' && !vendorsWithFindings.has(r.name))
    .map((r) => {
      const degraded = leafComponents(r.components).filter((c) => c.status !== 'operational' && c.status !== 'under_maintenance' && c.status !== 'unknown');
      const mapped = degraded.filter((c) => r.mappedIds.has(c.id)).map((c) => c.name);
      const where = mapped.length
        ? ` Degraded components mapped to your services: ${mapped.slice(0, 6).join(', ')}.`
        : degraded.length
          ? ` Degraded components (none mapped to your services): ${degraded.slice(0, 6).map((c) => c.name).join(', ')}${degraded.length > 6 ? ` and ${degraded.length - 6} more` : ''}.`
          : '';
      return `${r.name}'s status page says "${r.description}" right now but has no incident posted for it.${where} ${r.statusPageUrl}`;
    });
}

/**
 * The watched vendor a name refers to: exact name or id first, then a unique name that starts
 * with it, then a unique name containing it (3 or more characters). Ambiguous names match nothing.
 */
export function findVendor<V extends { id: string; name: string }>(vendors: readonly V[], query: string): V | null {
  const q = query.trim().toLowerCase();
  if (!q) return null;
  const exact = vendors.find((v) => v.name.toLowerCase() === q || v.id === q);
  if (exact) return exact;
  const starts = vendors.filter((v) => v.name.toLowerCase().startsWith(q));
  if (starts.length === 1) return starts[0]!;
  if (q.length < 3) return null;
  const contains = vendors.filter((v) => v.name.toLowerCase().includes(q));
  return contains.length === 1 ? contains[0]! : null;
}
