import { findingLine, summarize } from './summary';
import type { MatchResult } from './match';
import type { Service } from './types';

/** A service the incident names as affected, as Jira Service Management stores it. */
export interface AffectedServiceRef {
  id: string;
  name: string;
}

/** JSM incidents use the "Incident" work type (sometimes "[System] Incident"). */
export const isIncidentType = (issueTypeName: string | null | undefined): boolean =>
  typeof issueTypeName === 'string' && /^(\[system\]\s*)?incident$/i.test(issueTypeName.trim());

/**
 * Maps the incident's affected services to the team's own services: first by the JSM service id
 * recorded at import, then by name (case and surrounding spaces ignored).
 */
export function resolveServiceIds(refs: readonly AffectedServiceRef[], services: readonly Service[]): string[] {
  const byJsmId = new Map(services.filter((s) => s.jsmServiceId).map((s) => [s.jsmServiceId!, s.id]));
  const byName = new Map(services.map((s) => [s.name.trim().toLowerCase(), s.id]));
  const ids = new Set<string>();
  for (const r of refs) {
    const id = byJsmId.get(r.id) ?? byName.get(r.name.trim().toLowerCase());
    if (id) ids.add(id);
  }
  return [...ids];
}

type AdfText = { type: 'text'; text: string; marks?: { type: string; attrs?: Record<string, string> }[] };
type AdfNode = { type: string; content?: (AdfNode | AdfText)[]; attrs?: Record<string, unknown> };
export interface AdfDoc {
  type: 'doc';
  version: 1;
  content: AdfNode[];
}

const text = (t: string, marks?: AdfText['marks']): AdfText => (marks ? { type: 'text', text: t, marks } : { type: 'text', text: t });
const para = (...content: AdfText[]): AdfNode => ({ type: 'paragraph', content });
const hhmm = (iso: string) => `${new Date(iso).toISOString().slice(11, 16)} UTC`;

const PANEL: Record<MatchResult['verdict'], string> = {
  'likely-upstream': 'warning',
  partial: 'note',
  'no-vendor-issue': 'success',
};

/**
 * The comment posted on a new incident. Every finding links to the vendor's own record, and the
 * footer states the rule used, so a reader can check the verdict without trusting the app.
 */
export function verdictComment(r: MatchResult, vendorNames: readonly string[], maxEvidence = 5): AdfDoc {
  const t = summarize(r, maxEvidence);
  const content: AdfNode[] = [
    {
      type: 'panel',
      attrs: { panelType: PANEL[r.verdict] },
      content: [para(text(`Is It Us? ${t.title}`, [{ type: 'strong' }])), para(text(t.headline))],
    },
  ];
  const shown = r.findings.slice(0, maxEvidence);
  if (shown.length) {
    content.push({
      type: 'bulletList',
      content: shown.map((f) => ({
        type: 'listItem',
        content: [
          para(
            text(`${findingLine(f, r.alertAt).split(' Vendor record:')[0]} `),
            text('Vendor record', [{ type: 'link', attrs: { href: f.url } }]),
          ),
        ],
      })),
    });
    if (r.findings.length > shown.length) content.push(para(text(`${r.findings.length - shown.length} more vendor incidents overlap this time.`)));
  }
  const checked = vendorNames.length ? `Checked ${vendorNames.join(', ')}` : 'No vendors are watched yet';
  content.push(
    para(
      text(
        `${checked} for incidents around ${hhmm(r.alertAt)}. A vendor incident counts if it was open when this incident opened, ended no more than 15 minutes before, or started up to 45 minutes after.`,
        [{ type: 'em' }],
      ),
    ),
  );
  return { type: 'doc', version: 1, content };
}
