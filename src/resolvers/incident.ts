import Resolver from '@forge/resolver';
import { checkIssue, userCanComment, userCanSee } from '../incident/run';
import { repo, type StoredVerdict } from '../storage/repo';

type PanelResult =
  | { ok: true; verdict: StoredVerdict | null; note: string | null }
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

resolver.define('getVerdict', async ({ context }): Promise<PanelResult> => {
  try {
    const issueId = issueIdOf(context);
    if (!issueId || !(await userCanSee(issueId))) return { ok: false, error: 'This work item is not available.' };
    return { ok: true, verdict: (await repo.getVerdict(issueId)) ?? null, note: null };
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
