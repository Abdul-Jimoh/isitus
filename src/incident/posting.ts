import type { Verdict } from '../domain/match';

/**
 * first: the incident was just created; post once (the caller holds the claim).
 * if-changed: post when the verdict differs from the last one posted on the work item.
 * never: store only (Rovo lookups), never post.
 */
export type CommentMode = 'first' | 'if-changed' | 'never';

export function shouldPost(mode: CommentMode, lastPosted: Verdict | null, next: Verdict): boolean {
  if (mode === 'first') return true;
  if (mode === 'if-changed') return lastPosted !== next;
  return false;
}

/** The verdict last posted as a comment. Records saved before postedVerdict existed only had commentId. */
export function lastPostedVerdict(stored: { verdict: Verdict; commentId: string | null; postedVerdict?: Verdict | null } | undefined): Verdict | null {
  if (!stored) return null;
  if (stored.postedVerdict !== undefined) return stored.postedVerdict;
  return stored.commentId ? stored.verdict : null;
}
