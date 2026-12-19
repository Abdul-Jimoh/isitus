import Resolver from '@forge/resolver';
import { summarize } from '../domain/summary';
import { freshenFindings } from '../incident/freshness';
import { checkIssue, userCanComment, userCanSee } from '../incident/run';
import { repo, type StoredVerdict } from '../storage/repo';

type PanelResult =
  | { ok: true; verdict: StoredVerdict | null; note: string | null; recordsAt?: string | null }
  | { ok: false; error: string };

const resolver = new Resolver();

const issueIdOf = (context: unknown): string | null => {
  const id = (context as { extension?: { issue?: { id?: unknown } } })?.extension?.issue?.id;
  return typeof id === 'string' || typeof id === 'number' ? String(id) : null;
};

const fail = (e: unknown): PanelResult => {
  console.error('incident panel error', e);
  return { ok: false, error: 'Something went wrong. Check the app logs.' };
};

/** The stored verdict with each vendor incident's current state from the last poll, and the time of that poll. */
async function withLatestRecords(v: StoredVerdict): Promise<{ verdict: StoredVerdict; recordsAt: string | null }> {
  const ids = [...new Set(v.findings.map((f) => f.vendorId))];
  if (!ids.length) return { verdict: v, recordsAt: null };
  const [lists, summaries] = await Promise.all([Promise.all(ids.map(repo.getIncidents)), Promise.all(ids.map(repo.getSummary))]);
  const findings = freshenFindings(v.findings, new Map(ids.map((id, i) => [id, lists[i]!])));
  const { headline } = summarize({ verdict: v.verdict, alertAt: v.openedAt, findings, vendorsChecked: v.vendorsChecked.length });
  // The oldest of the vendors' check times; unknown when a vendor was removed since.
  const times = summaries.map((s) => s?.fetchedAt);
  const recordsAt = times.every((t): t is string => Boolean(t)) ? times.sort()[0]! : null;
  return { verdict: { ...v, findings, headline }, recordsAt };
}

resolver.define('getVerdict', async ({ context }): Promise<PanelResult> => {
  try {
    const issueId = issueIdOf(context);
    if (!issueId || !(await userCanSee(issueId))) return { ok: false, error: 'This work item is not available.' };
    const stored = await repo.getVerdict(issueId);
    if (!stored) return { ok: true, verdict: null, note: null };
    return { ok: true, note: null, ...(await withLatestRecords(stored)) };
  } catch (e) {
    return fail(e);
  }
});

/** Checks again now; posts a new comment only when the verdict changed. */
resolver.define('checkNow', async ({ context }): Promise<PanelResult> => {
  try {
    const issueId = issueIdOf(context);
    if (!issueId || !(await userCanSee(issueId))) return { ok: false, error: 'This work item is not available.' };
    if (!(await userCanComment(issueId))) return { ok: false, error: 'You need permission to comment on this work item to check again.' };
    const r = await checkIssue(issueId, 'if-changed');
    if (r.kind === 'not-found' || r.kind === 'already-handled') return { ok: false, error: 'This work item is not available.' };
    if (r.kind === 'not-incident') return { ok: true, verdict: null, note: `Is It Us? checks incidents only; this is a ${r.issueType ?? 'work item'}.` };
    return {
      ok: true,
      verdict: r.verdict,
      note: r.commented ? 'The verdict changed, so a new comment was posted.' : 'Checked again; the verdict matches the last comment.',
    };
  } catch (e) {
    return fail(e);
  }
});

export const handler = resolver.getDefinitions();
