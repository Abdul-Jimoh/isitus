import api, { route } from '@forge/api';
import { isIncidentType } from '../domain/incident';
import { internalComment } from '../jira/comment';
import { findAffectedServicesField, toServiceRefs } from '../jira/services';
import { repo, type StoredVerdict } from '../storage/repo';
import { forgeFetch } from '../sync/forge';
import { assessIncident } from './assess';
import { dueForRecheck } from './freshness';
import { lastPostedVerdict, shouldPost, type CommentMode } from './posting';

interface IssueFields {
  issuetype?: { name?: string };
  created?: string;
  [field: string]: unknown;
}

const issueOpenedAt = (f: IssueFields) => (f.created ? new Date(f.created).toISOString() : new Date().toISOString());

export type CheckOutcome =
  | { kind: 'not-found' }
  | { kind: 'not-incident'; issueKey: string; issueType: string | null }
  | { kind: 'already-handled'; issueKey: string }
  | { kind: 'checked'; verdict: StoredVerdict; changed: boolean; commented: boolean };

/**
 * Checks one Jira incident against the watched vendors and stores the verdict.
 * comment: 'first' posts once per work item, guarded by an atomic claim so a repeated event
 * cannot post twice; 'if-changed' posts when the verdict differs from the last one posted;
 * 'never' only stores it and keeps the record of what was posted.
 */
export async function checkIssue(issueIdOrKey: string, comment: CommentMode): Promise<CheckOutcome> {
  const fieldId = await findAffectedServicesField();
  const fields = ['issuetype', 'created', ...(fieldId ? [fieldId] : [])].join(',');
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueIdOrKey}?fields=${fields}`, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    console.warn('incident: issue read failed', issueIdOrKey, res.status);
    return { kind: 'not-found' };
  }
  const issue = (await res.json()) as { id: string; key: string; fields: IssueFields };
  const typeName = issue.fields.issuetype?.name ?? null;
  if (!isIncidentType(typeName)) return { kind: 'not-incident', issueKey: issue.key, issueType: typeName };

  if (comment === 'first' && !(await repo.claimFirstComment(issue.id))) {
    console.log('incident: first comment already claimed', issue.key);
    return { kind: 'already-handled', issueKey: issue.key };
  }

  // Watched before checking, so a check that fails here is retried by the rechecks for the next hour.
  if (comment === 'first') await repo.watchIncident({ issueId: issue.id, openedAt: issueOpenedAt(issue.fields) });

  const previous = await repo.getVerdict(issue.id);
  const lastPosted = lastPostedVerdict(previous);
  const openedAt = issueOpenedAt(issue.fields);
  const affected = fieldId ? toServiceRefs(issue.fields[fieldId]) : [];
  const a = await assessIncident({ fetch: forgeFetch, store: repo }, { openedAt, affected });
  const changed = lastPosted !== a.result.verdict;

  let commentId = previous?.commentId ?? null;
  let postedVerdict = lastPosted;
  let commented = false;
  if (shouldPost(comment, lastPosted, a.result.verdict)) {
    const post = await api.asApp().requestJira(route`/rest/api/3/issue/${issue.id}/comment`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(internalComment(a.comment)),
    });
    if (post.ok) {
      commentId = ((await post.json()) as { id?: string }).id ?? null;
      postedVerdict = a.result.verdict;
      commented = true;
    } else {
      console.warn('incident: comment failed', issue.key, post.status, (await post.text()).slice(0, 300));
    }
  }

  const verdict: StoredVerdict = {
    issueId: issue.id,
    issueKey: issue.key,
    openedAt,
    checkedAt: new Date().toISOString(),
    verdict: a.result.verdict,
    title: a.text.title,
    headline: a.text.headline,
    findings: a.result.findings.slice(0, 10),
    vendorsChecked: a.vendorNames,
    staleVendors: a.staleVendors,
    unreadVendors: a.unreadVendors,
    unlinkedVendors: a.unlinkedVendors,
    unknownServices: a.unknownServices,
    commentId,
    postedVerdict,
  };
  await repo.saveVerdict(verdict);
  console.log(
    'incident verdict',
    JSON.stringify({ key: issue.key, verdict: verdict.verdict, findings: a.result.findings.length, affected: affected.length, stale: a.staleVendors, unread: a.unreadVendors, commented }),
  );
  return { kind: 'checked', verdict, changed, commented };
}

/**
 * Checks recent incidents again, since vendors often post after the team's incident opens.
 * A new comment is added only when the verdict changed.
 */
export async function recheckRecent(now = Date.now()): Promise<void> {
  const { due, done } = dueForRecheck(await repo.listWatched(), now);
  await Promise.all(done.map((w) => repo.unwatchIncident(w.issueId)));
  for (const w of due) {
    try {
      await checkIssue(w.issueId, 'if-changed');
    } catch (e) {
      console.error('incident: recheck failed', w.issueId, e);
    }
  }
}

/** The work item's id when the calling user can see it, else null. Jira answers 404 for items the user cannot browse. */
export async function visibleIssue(issueIdOrKey: string): Promise<{ id: string; key: string } | null> {
  const res = await api.asUser().requestJira(route`/rest/api/3/issue/${issueIdOrKey}?fields=issuetype`, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) return null;
  const body = (await res.json()) as { id?: string; key?: string };
  return body.id && body.key ? { id: body.id, key: body.key } : null;
}

export const userCanSee = async (issueIdOrKey: string) => (await visibleIssue(issueIdOrKey)) !== null;

/** True when the calling user may comment on the work item. */
export async function userCanComment(issueId: string): Promise<boolean> {
  const res = await api.asUser().requestJira(route`/rest/api/3/mypermissions?issueId=${issueId}&permissions=ADD_COMMENTS`, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) return false;
  const body = (await res.json()) as { permissions?: { ADD_COMMENTS?: { havePermission?: unknown } } };
  return body.permissions?.ADD_COMMENTS?.havePermission === true;
}
