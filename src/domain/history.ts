import type { Finding, Verdict } from './match';

/** The part of a stored verdict the history page needs. */
export interface VerdictRecord {
  issueKey: string;
  openedAt: string;
  verdict: Verdict;
  findings: Pick<Finding, 'kind' | 'vendorId' | 'vendorName' | 'incidentName' | 'url'>[];
}

/** What Jira says about the incident now. */
export interface IssueInfo {
  summary: string;
  status: string;
  resolvedAt: string | null;
}

export type PeriodKey = '30d' | '90d' | 'quarter';

export interface Period {
  key: PeriodKey;
  from: string;
  to: string;
  label: string;
}

export function periodFor(key: PeriodKey, now: Date): Period {
  const to = now.toISOString();
  if (key === 'quarter') {
    const q = Math.floor(now.getUTCMonth() / 3);
    const from = new Date(Date.UTC(now.getUTCFullYear(), q * 3, 1)).toISOString();
    return { key, from, to, label: `Q${q + 1} ${now.getUTCFullYear()} so far` };
  }
  const days = key === '30d' ? 30 : 90;
  return { key, from: new Date(now.getTime() - days * 86_400_000).toISOString(), to, label: `the last ${days} days` };
}

export interface HistoryRow {
  issueKey: string;
  summary: string | null;
  status: string | null;
  openedAt: string;
  resolvedAt: string | null;
  /** Minutes from opening to resolution, or to now while still open; null when Jira could not be read. */
  minutesOpen: number | null;
  verdict: Verdict;
  /** The vendors the verdict points at: for Likely upstream, those with an incident on the affected services;
   * for Partial, those with trouble elsewhere at the time. */
  vendors: { id: string; name: string; incidents: { name: string; url: string }[] }[];
}

export interface VendorRow {
  id: string;
  name: string;
  likelyUpstream: number;
  partial: number;
  /** Minutes the incidents it was the likely cause of stayed open. */
  minutesLost: number;
}

export interface HistoryReport {
  period: Period;
  headline: string;
  total: number;
  likelyUpstream: number;
  partial: number;
  noVendorIssue: number;
  /** Minutes the likely-upstream incidents stayed open, each incident counted once. */
  minutesLost: number;
  openCount: number;
  /** Checked incidents that no longer exist in Jira; left out of every number. */
  removed: number;
  jiraRead: boolean;
  vendors: VendorRow[];
  rows: HistoryRow[];
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function blamedVendors(r: VerdictRecord): HistoryRow['vendors'] {
  const byId = new Map<string, HistoryRow['vendors'][number]>();
  if (r.verdict === 'no-vendor-issue') return [];
  for (const f of r.findings) {
    if (r.verdict === 'likely-upstream' && f.kind === 'other-component') continue;
    const v = byId.get(f.vendorId) ?? { id: f.vendorId, name: f.vendorName, incidents: [] };
    if (!v.incidents.some((i) => i.url === f.url)) v.incidents.push({ name: f.incidentName, url: f.url });
    byId.set(f.vendorId, v);
  }
  return [...byId.values()];
}

/**
 * Builds the history for one period from the stored verdicts.
 * issues is what Jira returned for those keys, or null when Jira could not be read: then minutes are unknown
 * and no incident is treated as removed.
 */
export function buildHistory(
  records: readonly VerdictRecord[],
  issues: ReadonlyMap<string, IssueInfo> | null,
  period: Period,
  now: Date,
): HistoryReport {
  const from = Date.parse(period.from);
  const to = Date.parse(period.to);
  let removed = 0;
  const rows: HistoryRow[] = [];
  for (const r of records) {
    const opened = Date.parse(r.openedAt);
    if (!(opened >= from && opened <= to)) continue;
    const info = issues ? issues.get(r.issueKey) : undefined;
    if (issues && !info) {
      removed++;
      continue;
    }
    const resolved = info?.resolvedAt ? Date.parse(info.resolvedAt) : NaN;
    const end = Number.isFinite(resolved) ? resolved : now.getTime();
    rows.push({
      issueKey: r.issueKey,
      summary: info?.summary ?? null,
      status: info?.status ?? null,
      openedAt: r.openedAt,
      resolvedAt: info?.resolvedAt ?? null,
      minutesOpen: info ? Math.max(0, Math.round((end - opened) / 60_000)) : null,
      verdict: r.verdict,
      vendors: blamedVendors(r),
    });
  }
  rows.sort((a, b) => b.openedAt.localeCompare(a.openedAt));

  const vendors = new Map<string, VendorRow>();
  for (const row of rows) {
    for (const v of row.vendors) {
      const vr = vendors.get(v.id) ?? { id: v.id, name: v.name, likelyUpstream: 0, partial: 0, minutesLost: 0 };
      if (row.verdict === 'likely-upstream') {
        vr.likelyUpstream++;
        vr.minutesLost += row.minutesOpen ?? 0;
      } else vr.partial++;
      vendors.set(v.id, vr);
    }
  }

  const count = (v: Verdict) => rows.filter((r) => r.verdict === v).length;
  const likelyUpstream = count('likely-upstream');
  const partial = count('partial');
  const minutesLost = rows
    .filter((r) => r.verdict === 'likely-upstream')
    .reduce((n, r) => n + (r.minutesOpen ?? 0), 0);

  return {
    period,
    headline: headline(rows.length, likelyUpstream, partial, period.label),
    total: rows.length,
    likelyUpstream,
    partial,
    noVendorIssue: count('no-vendor-issue'),
    minutesLost,
    openCount: rows.filter((r) => r.minutesOpen !== null && !r.resolvedAt).length,
    removed,
    jiraRead: issues !== null,
    vendors: [...vendors.values()].sort(
      (a, b) => b.likelyUpstream - a.likelyUpstream || b.partial - a.partial || a.name.localeCompare(b.name),
    ),
    rows,
  };
}

function headline(total: number, upstream: number, partial: number, label: string): string {
  if (!total) return `No incidents were checked in ${label}.`;
  const main = `Vendors were the likely cause of ${upstream} of your ${plural(total, 'incident')} in ${label}.`;
  return partial ? `${main} ${partial}${upstream ? ' more' : ''} had vendor trouble outside the affected services.` : main;
}

export const VERDICT_LABEL: Record<Verdict, string> = {
  'likely-upstream': 'Likely upstream',
  partial: 'Partial',
  'no-vendor-issue': 'No vendor issue',
};

// ---- CSV ----

/** Quotes a CSV cell and defuses values a spreadsheet would run as a formula. */
export function csvCell(value: string | number | null): string {
  if (value === null) return '';
  let s = String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const utc = (iso: string | null) => (iso ? `${iso.slice(0, 16).replace('T', ' ')} UTC` : null);

export const CSV_HEADER = [
  'Incident',
  'Summary',
  'Opened (UTC)',
  'Resolved (UTC)',
  'Minutes open',
  'Verdict',
  'Vendors',
  'Vendor incidents',
  'Vendor status links',
];

export function historyCsv(report: HistoryReport): string {
  const lines = [CSV_HEADER.map(csvCell).join(',')];
  for (const r of report.rows) {
    const incidents = r.vendors.flatMap((v) => v.incidents);
    lines.push(
      [
        r.issueKey,
        r.summary,
        utc(r.openedAt),
        utc(r.resolvedAt),
        r.minutesOpen,
        VERDICT_LABEL[r.verdict],
        r.vendors.map((v) => v.name).join('; '),
        incidents.map((i) => i.name).join('; '),
        incidents.map((i) => i.url).join(' '),
      ]
        .map(csvCell)
        .join(','),
    );
  }
  return `${lines.join('\r\n')}\r\n`;
}

export interface WeekBucket {
  start: string;
  likelyUpstream: number;
  partial: number;
  noVendorIssue: number;
}

/** Splits the period into 7-day buckets from its start and counts each verdict per bucket. */
export function weeklyCounts(report: Pick<HistoryReport, 'period' | 'rows'>): WeekBucket[] {
  const from = Date.parse(report.period.from);
  const to = Date.parse(report.period.to);
  const week = 7 * 86_400_000;
  const n = Math.max(1, Math.ceil((to - from) / week));
  const buckets: WeekBucket[] = Array.from({ length: n }, (_, i) => ({
    start: new Date(from + i * week).toISOString(),
    likelyUpstream: 0,
    partial: 0,
    noVendorIssue: 0,
  }));
  for (const r of report.rows) {
    const i = Math.min(n - 1, Math.max(0, Math.floor((Date.parse(r.openedAt) - from) / week)));
    const b = buckets[i]!;
    if (r.verdict === 'likely-upstream') b.likelyUpstream++;
    else if (r.verdict === 'partial') b.partial++;
    else b.noVendorIssue++;
  }
  return buckets;
}
