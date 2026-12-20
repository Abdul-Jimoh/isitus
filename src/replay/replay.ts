import { matchAlert, type VendorEvidence } from '../domain/match';
import { isIncident } from '../domain/statuspage';
import type { Service, Vendor, VendorIncident } from '../domain/types';

const MIN = 60_000;
const HOUR = 60 * MIN;

/**
 * Alert times tried around each real vendor incident. "Truth" comes only from the vendor's own
 * start and resolve times (plus 10 minutes before the post, when teams often notice first), never
 * from the matcher's windows, so the windows' slack shows up as false alarms.
 */
export const ALERT_OFFSETS: { label: string; from: 'start' | 'resolved'; ms: number }[] = [
  { label: '40 min before start', from: 'start', ms: -40 * MIN },
  { label: '20 min before start', from: 'start', ms: -20 * MIN },
  { label: '10 min before the vendor post', from: 'start', ms: -10 * MIN },
  { label: '5 min after start', from: 'start', ms: 5 * MIN },
  { label: '30 min after start', from: 'start', ms: 30 * MIN },
  { label: '2 h after resolution', from: 'resolved', ms: 2 * HOUR },
  { label: '6 h before start', from: 'start', ms: -6 * HOUR },
  { label: '1 day before start', from: 'start', ms: -24 * HOUR },
  { label: '3 days after start', from: 'start', ms: 72 * HOUR },
];
const NOTICED_BEFORE_POST_MS = 10 * MIN;

export interface ReplayCounts {
  truePositive: number;
  falseNegative: number;
  falseAlarm: number;
  trueNegative: number;
}

export interface VendorReplay extends ReplayCounts {
  vendor: string;
  incidents: number;
  replayed: number;
  vendorLevelOnly: number;
  byOffset: Record<string, ReplayCounts>;
}

const empty = (): ReplayCounts => ({ truePositive: 0, falseNegative: 0, falseAlarm: 0, trueNegative: 0 });

const service: Service = { id: 'svc', name: 'Your service', ownerTeam: null, jsmServiceId: null };

/**
 * For each real incident, the team is assumed to depend on its first affected component (or on the
 * vendor as a whole when the vendor names none). Alerts are then placed at fixed offsets.
 */
export function replayVendor(vendor: Vendor, all: readonly VendorIncident[], capturedAt: string): VendorReplay {
  const capturedMs = Date.parse(capturedAt);
  const incidents = all.filter(isIncident);
  const out: VendorReplay = {
    vendor: vendor.name,
    incidents: all.length,
    replayed: 0,
    vendorLevelOnly: 0,
    ...empty(),
    byOffset: Object.fromEntries(ALERT_OFFSETS.map((o) => [o.label, empty()])),
  };

  for (const target of incidents) {
    const component = target.componentIds[0] ?? null;
    if (!component) out.vendorLevelOnly++;
    out.replayed++;
    const mapping = component ? { [component]: ['svc'] } : { 'vendor-wide': ['svc'] };
    const evidence: VendorEvidence = {
      vendor,
      components: [...new Set(incidents.flatMap((i) => i.componentIds))].map((id, position) => ({
        id,
        name: id,
        status: 'operational',
        groupId: null,
        isGroup: false,
        position,
      })),
      mapping,
      incidents,
    };
    // Incidents that truly affect the team: those on its component, or vendor-wide ones.
    const relevant = incidents.filter((i) => i.componentIds.length === 0 || (component && i.componentIds.includes(component)));
    const truth = (t: number) =>
      relevant.some((i) => {
        const start = Date.parse(i.startedAt) - NOTICED_BEFORE_POST_MS;
        const end = i.resolvedAt ? Date.parse(i.resolvedAt) : capturedMs;
        return t >= start && t <= end;
      });

    for (const o of ALERT_OFFSETS) {
      const anchor = o.from === 'start' ? Date.parse(target.startedAt) : Date.parse(target.resolvedAt ?? capturedAt);
      const t = anchor + o.ms;
      if (t > capturedMs) continue;
      const r = matchAlert({ at: new Date(t).toISOString(), serviceIds: ['svc'] }, [evidence], [service]);
      const said = r.verdict === 'likely-upstream';
      const key: keyof ReplayCounts = truth(t)
        ? said
          ? 'truePositive'
          : 'falseNegative'
        : said
          ? 'falseAlarm'
          : 'trueNegative';
      out[key]++;
      out.byOffset[o.label]![key]++;
    }
  }
  return out;
}

export const rate = (num: number, den: number) => (den ? Math.round((num / den) * 1000) / 10 : null);

export function summarizeReplay(rows: VendorReplay[]) {
  const total = rows.reduce(
    (t, r) => ({
      truePositive: t.truePositive + r.truePositive,
      falseNegative: t.falseNegative + r.falseNegative,
      falseAlarm: t.falseAlarm + r.falseAlarm,
      trueNegative: t.trueNegative + r.trueNegative,
    }),
    empty(),
  );
  return {
    total,
    detectionRatePct: rate(total.truePositive, total.truePositive + total.falseNegative),
    falseAlarmRatePct: rate(total.falseAlarm, total.falseAlarm + total.trueNegative),
  };
}
