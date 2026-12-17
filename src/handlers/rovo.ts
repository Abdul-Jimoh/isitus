import api, { route } from '@forge/api';
import { ISSUE_KEY, noteToAdf, vendorStatusForAgent, verdictForAgent } from '../domain/agent-text';
import { leafComponents } from '../domain/statuspage';
import { checkIssue, visibleIssue } from '../incident/run';
import { repo } from '../storage/repo';

/** Rovo passes the action inputs at the top level, with the page the user is on under context. */
interface ActionPayload {
  issueKey?: unknown;
  vendor?: unknown;
  note?: unknown;
  context?: { jira?: { issueKey?: unknown } };
}

const FRESH_MS = 10 * 60_000;
const NOTE_MAX = 5000;

const issueKeyFrom = (p: ActionPayload): string | null => {
  const raw = typeof p.issueKey === 'string' && p.issueKey.trim() ? p.issueKey : p.context?.jira?.issueKey;
  if (typeof raw !== 'string') return null;
  const key = raw.trim().toUpperCase();
  return ISSUE_KEY.test(key) ? key : null;
};

/** GET: the verdict for one incident. Reuses a verdict under ten minutes old, otherwise checks now without commenting. */
export async function isItUsAction(payload: ActionPayload): Promise<string> {
  const key = issueKeyFrom(payload);
  if (!key) return 'Give the incident key, for example ITO-123.';
  const issue = await visibleIssue(key);
  if (!issue) return `${key} does not exist or you cannot see it.`;
  const stored = await repo.getVerdict(issue.id);
  if (stored && Date.now() - Date.parse(stored.checkedAt) < FRESH_MS) return verdictForAgent(stored);
  const r = await checkIssue(issue.id, 'never');
  if (r.kind === 'not-found' || r.kind === 'already-handled') return `${key} could not be read.`;
  if (r.kind === 'not-incident') return `${key} is a ${r.issueType ?? 'work item'}, not an incident. Is It Us? checks incidents only.`;
  return verdictForAgent(r.verdict);
}

/** GET: current status of the watched vendors, optionally one vendor by name. */
export async function vendorStatusAction(payload: ActionPayload): Promise<string> {
  const filter = typeof payload.vendor === 'string' ? payload.vendor.trim().toLowerCase() : '';
  const vendors = (await repo.listVendors()).filter((v) => !filter || v.name.toLowerCase().includes(filter));
  const rows = await Promise.all(
    vendors.map(async (v) => {
      const [cached, mapping] = await Promise.all([repo.getSummary(v.id), repo.getMapping(v.id)]);
      const leaves = new Set(cached ? leafComponents(cached.summary.components).map((c) => c.id) : []);
      return {
        name: v.name,
        statusPageUrl: v.statusPageUrl,
        indicator: cached?.summary.indicator ?? 'unknown',
        description: cached?.summary.description ?? 'Not checked yet',
        activeIncidents: cached?.summary.activeIncidents ?? [],
        mappedComponents: Object.entries(mapping).filter(([cid, ids]) => leaves.has(cid) && ids.length).length,
        checkedAt: cached?.fetchedAt ?? null,
      };
    }),
  );
  return vendorStatusForAgent(rows);
}

/**
 * CREATE: adds an internal note to the incident as the user. Rovo asks the user to confirm before
 * any CREATE action runs, and Jira applies the user's own comment permission.
 */
export async function addIncidentNoteAction(payload: ActionPayload): Promise<string> {
  const key = issueKeyFrom(payload);
  if (!key) return 'Give the incident key, for example ITO-123.';
  const note = typeof payload.note === 'string' ? payload.note.trim() : '';
  if (!note) return 'The note is empty.';
  if (note.length > NOTE_MAX) return `The note is longer than ${NOTE_MAX} characters; shorten it.`;
  const res = await api.asUser().requestJira(route`/rest/api/3/issue/${key}/comment`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ body: noteToAdf(note), properties: [{ key: 'sd.public.comment', value: { internal: true } }] }),
  });
  if (!res.ok) return `Jira refused the note (${res.status}). You may not have permission to comment on ${key}.`;
  return `Added an internal note to ${key}.`;
}
