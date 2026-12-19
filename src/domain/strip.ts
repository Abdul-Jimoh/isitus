import type { Indicator, VendorIncident } from './types';

export type DayLevel = 'ok' | 'maintenance' | 'minor' | 'major' | 'critical' | 'no-record';

export interface StripDay {
  /** UTC date, YYYY-MM-DD. */
  day: string;
  level: DayLevel;
  /** Names of incidents open that day, worst first, at most three. */
  incidents: string[];
  count: number;
}

const RANK: Record<DayLevel, number> = { 'no-record': -1, ok: 0, maintenance: 1, minor: 2, major: 3, critical: 4 };
const LEVEL: Partial<Record<Indicator, DayLevel>> = { minor: 'minor', major: 'major', critical: 'critical', maintenance: 'maintenance' };
const DAY = 86_400_000;

/**
 * One entry per UTC day for the last `days` days, ending today, with the worst incident open that day.
 * Days before `recordFrom` (when the stored history begins) are 'no-record', so a gap is never shown as quiet.
 */
export function dailyStrip(incidents: readonly VendorIncident[], days: number, now: Date, recordFrom: string): StripDay[] {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const first = today - (days - 1) * DAY;
  const record = Date.parse(recordFrom);
  const out: StripDay[] = Array.from({ length: days }, (_, i) => {
    const start = first + i * DAY;
    return { day: new Date(start).toISOString().slice(0, 10), level: start + DAY <= record ? 'no-record' : 'ok', incidents: [], count: 0 };
  });
  const ranked: { day: StripDay; level: DayLevel; name: string }[] = [];
  for (const inc of incidents) {
    const level = LEVEL[inc.impact];
    if (!level) continue;
    const s = Date.parse(inc.startedAt);
    const e = inc.resolvedAt ? Date.parse(inc.resolvedAt) : now.getTime();
    if (!Number.isFinite(s) || e < first) continue;
    const from = Math.max(0, Math.floor((s - first) / DAY));
    const to = Math.min(days - 1, Math.floor((Math.max(s, e) - first) / DAY));
    for (let i = from; i <= to; i++) ranked.push({ day: out[i]!, level, name: inc.name });
  }
  ranked.sort((a, b) => RANK[b.level] - RANK[a.level]);
  for (const r of ranked) {
    const d = r.day;
    d.count++;
    if (d.incidents.length < 3) d.incidents.push(r.name);
    if (RANK[r.level] > RANK[d.level]) d.level = r.level;
  }
  return out;
}

/** The stretch of time for which every incident the vendor posted is known. ISO timestamps. */
export interface RecordSpan {
  from: string;
  through: string;
}

const oldestStart = (incidents: readonly VendorIncident[]): number | null =>
  incidents.length ? Math.min(...incidents.map((i) => Date.parse(i.startedAt))) : null;

/**
 * Extends the known stretch after a poll. A vendor's feed lists only its latest incidents (25 to 50), so one
 * fetch is complete from the oldest incident in it. It joins the earlier stretch only if it reaches back to
 * the last poll; otherwise incidents in between may be missing and the stretch starts again.
 */
export function advanceRecord(prev: RecordSpan | undefined, feed: readonly VendorIncident[], now: string): RecordSpan {
  const oldest = oldestStart(feed);
  if (oldest === null) return { from: prev?.from ?? now, through: now };
  const joins = prev && oldest <= Date.parse(prev.through);
  return { from: new Date(joins ? Math.min(oldest, Date.parse(prev.from)) : oldest).toISOString(), through: now };
}

/** Where the stored history starts: later than the known stretch when a full store dropped the oldest incidents. */
export function recordStart(span: RecordSpan | undefined, kept: readonly VendorIncident[], full: boolean, now: string): string {
  if (!span) return now;
  const oldest = full ? oldestStart(kept) : null;
  return oldest !== null && oldest > Date.parse(span.from) ? new Date(oldest).toISOString() : span.from;
}
