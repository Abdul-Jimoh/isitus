import { coverageNotes, findingLine } from './summary';
import type { Finding, Verdict } from './match';
import type { Indicator, VendorIncident } from './types';
import { impactText, isIncident } from './statuspage';

export interface VerdictRecord {
  issueKey: string;
  openedAt: string;
  checkedAt: string;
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

/** The verdict as plain text for the Rovo agent. Every vendor claim carries the vendor's own link. */
export function verdictForAgent(v: VerdictRecord): string {
  const lines = [
    `Incident ${v.issueKey}, opened ${v.openedAt}. Verdict: ${v.title}.`,
    v.headline,
    ...v.findings.slice(0, 8).map((f) => `- ${findingLine(f, v.openedAt)}`),
    `Vendors checked: ${v.vendorsChecked.join(', ') || 'none'}. Checked at ${v.checkedAt}.`,
  ];
  lines.push(...coverageNotes({ stale: v.staleVendors, unread: v.unreadVendors, unlinked: v.unlinkedVendors, unknownServices: v.unknownServices }));
  lines.push('Rule: a vendor incident counts if it was open when the incident opened, ended no more than 15 minutes before, or started up to 45 minutes after. Only vendors with components mapped to the team\'s services count.');
  return lines.join('\n');
}

export interface VendorStatusRow {
  name: string;
  statusPageUrl: string;
  indicator: Indicator;
  description: string;
  activeIncidents: VendorIncident[];
  mappedComponents: number;
  checkedAt: string | null;
}

/** Current status of the watched vendors as plain text for the Rovo agent. */
export function vendorStatusForAgent(rows: readonly VendorStatusRow[]): string {
  if (!rows.length) return 'No matching vendors are watched. An admin adds vendors on the Is It Us? settings page.';
  return rows
    .map((r) => {
      const incidents = r.activeIncidents.filter(isIncident);
      const head = `${r.name}: ${r.description || r.indicator} (${r.mappedComponents} components mapped to your services; status page ${r.statusPageUrl}; checked ${r.checkedAt ?? 'never'}).`;
      if (!incidents.length) return `${head} No open incidents.`;
      return [head, ...incidents.slice(0, 5).map((i) => `- "${i.name}" (${impactText(i.impact)}, ${i.status}, started ${i.startedAt}): ${i.url}`)].join('\n');
    })
    .join('\n');
}

/** JSM internal notes are plain paragraphs; blank lines separate them. */
export function noteToAdf(note: string) {
  const paragraphs = note.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  return {
    type: 'doc',
    version: 1,
    content: paragraphs.map((p) => ({ type: 'paragraph', content: [{ type: 'text', text: p }] })),
  };
}

export const ISSUE_KEY = /^[A-Z][A-Z0-9_]*-\d+$/;
