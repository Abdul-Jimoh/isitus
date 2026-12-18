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
 * Days before `recordStart` (when the stored history begins) are 'no-record', so a gap is never shown as quiet.
 */
export function dailyStrip(incidents: readonly VendorIncident[], days: number, now: Date, recordStart: string | null): StripDay[] {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const first = today - (days - 1) * DAY;
  const record = recordStart ? Date.parse(recordStart) : first;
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

/**
 * Where the stored history starts. When the store is full (the oldest incidents were dropped), it starts at the
 * oldest incident kept; otherwise the vendor's feed returned everything it has, so the whole window counts.
 */
export function recordStart(incidents: readonly VendorIncident[], full: boolean): string | null {
  if (!full || !incidents.length) return null;
  return incidents.reduce((min, i) => (i.startedAt < min ? i.startedAt : min), incidents[0]!.startedAt);
}
