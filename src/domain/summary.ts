import { isStrong, type Finding, type MatchResult } from './match';
import { impactText } from './statuspage';

export const VERDICT_TITLE = {
  'likely-upstream': 'Likely upstream',
  partial: 'Partial: vendor trouble that may not explain this',
  'no-vendor-issue': 'No vendor issue',
} as const;

/** Used instead of "No vendor issue" when no vendor could be compared, so nothing looks cleared that was not. */
export const NOT_CHECKED_TITLE = 'Not checked';

/** What a check covered, by vendor name. Missing lists are from records saved before they were kept. */
export interface Coverage {
  /** Linked vendors whose live status could not be read; their last stored status was used. */
  stale?: readonly string[];
  /** Linked vendors with neither a live nor a stored status, so they were not compared at all. */
  unread?: readonly string[];
  /** Watched vendors with no component linked to a service. */
  unlinked?: readonly string[];
  /** Affected services the incident names that are not set up in the app. */
  unknownServices?: readonly string[];
}

/** True when the verdict rests on no vendor at all. */
export const nothingChecked = (r: { verdict: MatchResult['verdict']; vendorsChecked: number }) =>
  r.verdict === 'no-vendor-issue' && r.vendorsChecked === 0;

/** What the reader must know about vendors that were not fully checked. Empty when there is nothing to say. */
export function coverageNotes(c: Coverage): string[] {
  const notes: string[] = [];
  if (c.unknownServices?.length) {
    const one = c.unknownServices.length === 1;
    notes.push(`The incident names ${c.unknownServices.join(', ')}, which ${one ? 'is' : 'are'} not set up in Is It Us?, so no vendor part is linked to ${one ? 'it' : 'them'}.`);
  }
  if (c.unread?.length) notes.push(`Could not read ${c.unread.join(', ')}, so ${c.unread.length === 1 ? 'it was' : 'they were'} not checked.`);
  if (c.stale?.length) notes.push(`Live status was unavailable for ${c.stale.join(', ')}; the last stored status was used.`);
  if (c.unlinked?.length) notes.push(`Not compared, because none of their components are linked to your services: ${c.unlinked.join(', ')}.`);
  return notes;
}

const hhmm = (iso: string) => `${new Date(iso).toISOString().slice(11, 16)} UTC`;
const day = (iso: string) => new Date(iso).toISOString().slice(0, 10);

function distance(f: Finding, reference: string): string {
  const m = f.minutesBeforeAlert;
  if (m === 0) return `the same minute as ${reference}`;
  return `${plural(Math.abs(m), 'minute')} ${m > 0 ? 'before' : 'after'} ${reference}`;
}

/** reference names the moment compared against: the incident's first alert, or the time an MCP client asked about. */
export function timing(f: Finding, alertAt: string, reference = 'your first alert'): string {
  const when = day(f.startedAt) === day(alertAt) ? hhmm(f.startedAt) : `${day(f.startedAt)} ${hhmm(f.startedAt)}`;
  return `at ${when}, ${distance(f, reference)}`;
}

const plural = (n: number, word: string) => {
  if (n >= 120 && word === 'minute') {
    const h = Math.round(n / 60);
    return h >= 48 ? `${Math.round(h / 24)} days` : `${h} hours`;
  }
  return `${n} ${word}${n === 1 ? '' : 's'}`;
};

const serviceList = (f: Finding) =>
  f.services.map((s) => (s.ownerTeam ? `${s.name} (owned by ${s.ownerTeam})` : s.name)).join(', ');

/** One line per finding; every line carries the vendor's own record link. */
export function findingLine(f: Finding, alertAt: string, reference?: string): string {
  const state = f.resolvedAt ? `resolved ${hhmm(f.resolvedAt)}` : f.status;
  const parts = [`${f.vendorName} reported "${f.incidentName}" (${impactText(f.impact)}, ${state}) ${timing(f, alertAt, reference)}.`];
  if (f.kind === 'service') {
    const through = f.hitComponentNames ?? f.componentNames;
    parts.push(`Affected: ${serviceList(f)}${through.length ? `, through ${through.join(', ')}` : ''}.`);
  } else if (f.kind === 'vendor-wide') {
    parts.push(`${f.vendorName} named no components; your services that depend on it: ${serviceList(f)}.`);
  } else {
    parts.push(
      f.componentNames.length
        ? `Affected ${f.vendorName} components (not mapped to these services): ${f.componentNames.join(', ')}.`
        : `${f.vendorName} named no components, and none of its components are mapped to these services.`,
    );
  }
  if (f.longRunning && f.kind !== 'other-component') parts.push('It was open long before this incident, so it may be unrelated.');
  parts.push(`Vendor record: ${f.url}`);
  return parts.join(' ');
}

export function headline(r: MatchResult, c: Coverage = {}): string {
  const top = r.findings[0];
  if (nothingChecked(r)) {
    if (c.unread?.length) return 'No linked vendor could be read, so this incident was not compared with any vendor.';
    if (c.unlinked?.length) return 'None of your vendors are linked to a service yet, so there was nothing to compare. A Jira admin can link them in the Is It Us? settings.';
    return 'No vendors are watched yet. A Jira admin can add them in the Is It Us? settings.';
  }
  if (r.verdict === 'no-vendor-issue') {
    const around = `a problem around ${hhmm(r.alertAt)}. Look inward first.`;
    return r.vendorsChecked === 1 ? `Your linked vendor did not report ${around}` : `None of your ${r.vendorsChecked} linked vendors reported ${around}`;
  }
  if (r.verdict === 'partial' && top!.longRunning && top!.kind !== 'other-component') {
    const opened = top!.minutesBeforeAlert > 0 ? `${plural(top!.minutesBeforeAlert, 'minute')} before your first alert` : 'before your first alert';
    return `${top!.vendorName} has had "${top!.incidentName}" open since ${opened}. It affects ${serviceList(top!)}, but a ${impactText(top!.impact)} incident open that long may be unrelated. Check whether it matches what you see.`;
  }
  if (r.verdict === 'partial') {
    return `${top!.vendorName} reports trouble around this time, but not on components mapped to the affected services. Check whether you depend on them.`;
  }
  const reported = `${top!.vendorName} reported "${top!.incidentName}" ${distance(top!, 'your first alert')}.`;
  return top!.kind === 'service'
    ? `${reported} It affects ${serviceList(top!)}.`
    : `${reported} It named no components; ${serviceList(top!)} ${top!.services.length === 1 ? 'depends' : 'depend'} on ${top!.vendorName}.`;
}

export interface VerdictText {
  title: string;
  headline: string;
  evidence: string[];
}

export function summarize(r: MatchResult, coverage: Coverage = {}, maxEvidence = 5): VerdictText {
  return {
    title: nothingChecked(r) ? NOT_CHECKED_TITLE : VERDICT_TITLE[r.verdict],
    headline: headline(r, coverage),
    evidence: r.findings.slice(0, maxEvidence).map((f) => findingLine(f, r.alertAt)),
  };
}
