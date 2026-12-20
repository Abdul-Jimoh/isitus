import type { Finding, MatchResult } from './match';

export const VERDICT_TITLE = {
  'likely-upstream': 'Likely upstream',
  partial: 'Partial: vendor trouble outside your mapped services',
  'no-vendor-issue': 'No vendor issue',
} as const;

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
  const parts = [`${f.vendorName} reported "${f.incidentName}" (${f.impact} impact, ${state}) ${timing(f, alertAt, reference)}.`];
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
  parts.push(`Vendor record: ${f.url}`);
  return parts.join(' ');
}

export function headline(r: MatchResult): string {
  const top = r.findings[0];
  if (r.verdict === 'no-vendor-issue') {
    const around = `a problem around ${hhmm(r.alertAt)}. Look inward first.`;
    return r.vendorsChecked === 1 ? `Your watched vendor did not report ${around}` : `None of your ${r.vendorsChecked} watched vendors reported ${around}`;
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

export function summarize(r: MatchResult, maxEvidence = 5): VerdictText {
  return {
    title: VERDICT_TITLE[r.verdict],
    headline: headline(r),
    evidence: r.findings.slice(0, maxEvidence).map((f) => findingLine(f, r.alertAt)),
  };
}
