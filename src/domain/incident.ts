import { coverageNotes, findingLine, summarize, type Coverage } from './summary';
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
  return resolveServices(refs, services).ids;
}

/** The team's services the refs name, and the names of refs that match none of them. */
export function resolveServices(refs: readonly AffectedServiceRef[], services: readonly Service[]): { ids: string[]; unknown: string[] } {
  const byJsmId = new Map(services.filter((s) => s.jsmServiceId).map((s) => [s.jsmServiceId!, s.id]));
  const byName = new Map(services.map((s) => [s.name.trim().toLowerCase(), s.id]));
  const ids = new Set<string>();
  const unknown: string[] = [];
  for (const r of refs) {
    const id = byJsmId.get(r.id) ?? byName.get(r.name.trim().toLowerCase());
    if (id) ids.add(id);
    else unknown.push(r.name.trim());
  }
  return { ids: [...ids], unknown };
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
  'likely-upstream': 'error',
  partial: 'warning',
  'no-vendor-issue': 'success',
};

/**
 * The comment posted on a new incident. Every finding links to the vendor's own record, and the
 * footer states the rule used, so a reader can check the verdict without trusting the app.
 */
export function verdictComment(r: MatchResult, vendorNames: readonly string[], coverage: Coverage = {}, maxEvidence = 5): AdfDoc {
  const t = summarize(r, coverage, maxEvidence);
  // Green only when every linked vendor was read live.
  const uncertain = !vendorNames.length || Boolean(coverage.unread?.length || coverage.stale?.length);
  const panelType = r.verdict === 'no-vendor-issue' && uncertain ? 'info' : PANEL[r.verdict];
  const content: AdfNode[] = [
    {
      type: 'panel',
      attrs: { panelType },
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
  for (const note of coverageNotes(coverage)) content.push(para(text(note)));
  if (!vendorNames.length) return { type: 'doc', version: 1, content };
  content.push(
    para(
      text(
        `Checked ${vendorNames.join(', ')} for incidents around ${hhmm(r.alertAt)}. A vendor incident counts if it was open when this incident opened, ended no more than 15 minutes before, or started up to 45 minutes after.`,
        [{ type: 'em' }],
      ),
    ),
  );
  return { type: 'doc', version: 1, content };
}
