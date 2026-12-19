import { WINDOW, type Finding } from './match';

export interface TimelineBar {
  key: string;
  label: string;
  url: string;
  impact: Finding['impact'];
  /** Percent of the axis width. */
  left: number;
  width: number;
  /** The incident started before the axis, or runs past it (still open or later). */
  clippedStart: boolean;
  clippedEnd: boolean;
  /** Hits one of the incident's services, rather than other watched components. */
  onService: boolean;
}

export interface TimelineLayout {
  start: string;
  end: string;
  /** Percent positions of the alert line and the matching window. */
  alert: number;
  windowLeft: number;
  windowWidth: number;
  ticks: { at: number; label: string }[];
  bars: TimelineBar[];
}

const MIN = 60_000;
const MAX_BEFORE = 6 * 60 * MIN;
/** Least distance between two tick labels, in percent, so they stay readable in Jira's narrow side column. */
const TICK_GAP = 14;

function rel(ms: number): string {
  if (ms === 0) return 'alert';
  const m = Math.round(Math.abs(ms) / MIN);
  const s = m >= 120 ? `${Math.round(m / 60)} h` : `${m} min`;
  return `${ms < 0 ? '−' : '+'}${s}`;
}

/**
 * Lays out vendor incidents around the alert: from 30 minutes before (or the earliest incident, at most six hours
 * back) to an hour after, with the matching window shaded (ended up to 15 minutes before, or started up to 45 after).
 */
export function timelineLayout(findings: readonly Finding[], alertAt: string, now: Date, maxBars = 6): TimelineLayout {
  const alert = Date.parse(alertAt);
  const earliest = Math.min(alert - 30 * MIN, ...findings.map((f) => Date.parse(f.startedAt)));
  const start = Math.max(alert - MAX_BEFORE, earliest - 5 * MIN);
  const end = alert + 60 * MIN;
  const span = end - start;
  const pct = (t: number) => Math.min(100, Math.max(0, ((t - start) / span) * 100));
  const bars = findings.slice(0, maxBars).map((f): TimelineBar => {
    const s = Date.parse(f.startedAt);
    const e = f.resolvedAt ? Date.parse(f.resolvedAt) : now.getTime();
    const left = pct(s);
    return {
      key: `${f.vendorId}:${f.incidentId}`,
      label: `${f.vendorName}: ${f.incidentName}`,
      url: f.url,
      impact: f.impact,
      left,
      width: Math.max(1.5, pct(e) - left),
      clippedStart: s < start,
      clippedEnd: e > end,
      onService: f.kind !== 'other-component',
    };
  });
  const before = alert - start;
  const ticks = [
    { at: 0, label: rel(start - alert) },
    ...(before >= 60 * MIN ? [{ at: pct(alert - Math.round(before / 2 / MIN) * MIN), label: rel(-Math.round(before / 2 / MIN) * MIN) }] : []),
    { at: pct(alert), label: 'alert' },
    ...(100 - pct(alert + 30 * MIN) >= TICK_GAP ? [{ at: pct(alert + 30 * MIN), label: '+30 min' }] : []),
    { at: 100, label: '+60 min' },
  ];
  const wl = pct(alert - WINDOW.resolvedBeforeAlertMs);
  return {
    start: new Date(start).toISOString(),
    end: new Date(end).toISOString(),
    alert: pct(alert),
    windowLeft: wl,
    windowWidth: pct(alert + WINDOW.postedAfterAlertMs) - wl,
    ticks,
    bars,
  };
}
