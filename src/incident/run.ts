import api, { route } from '@forge/api';
import { isIncidentType } from '../domain/incident';
import { findAffectedServicesField, toServiceRefs } from '../jira/services';
import { repo, type StoredVerdict } from '../storage/repo';
import { forgeFetch } from '../sync/forge';
import { assessIncident } from './assess';

interface IssueFields {
  issuetype?: { name?: string };
  created?: string;
  [field: string]: unknown;
}

export type CheckOutcome =
  | { kind: 'not-found' }
  | { kind: 'not-incident'; issueKey: string; issueType: string | null }
  | { kind: 'checked'; verdict: StoredVerdict; changed: boolean; commented: boolean };

/**
 * Checks one Jira incident against the watched vendors and stores the verdict.
 * comment: 'always' posts the verdict; 'if-changed' posts only when the verdict differs from the
 * stored one; 'never' only stores it.
 */
export async function checkIssue(issueIdOrKey: string, comment: 'always' | 'if-changed' | 'never'): Promise<CheckOutcome> {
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

  const previous = await repo.getVerdict(issue.id);
  const openedAt = issue.fields.created ? new Date(issue.fields.created).toISOString() : new Date().toISOString();
  const affected = fieldId ? toServiceRefs(issue.fields[fieldId]) : [];
  const a = await assessIncident({ fetch: forgeFetch, store: repo }, { openedAt, affected });
  const changed = previous?.verdict !== a.result.verdict;

  let commentId = previous?.commentId ?? null;
  let commented = false;
  if (comment === 'always' || (comment === 'if-changed' && changed)) {
    const post = await api.asApp().requestJira(route`/rest/api/3/issue/${issue.id}/comment`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ body: a.comment }),
    });
    if (post.ok) {
      commentId = ((await post.json()) as { id?: string }).id ?? null;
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
    commentId,
  };
  await repo.saveVerdict(verdict);
  console.log(
    'incident verdict',
    JSON.stringify({ key: issue.key, verdict: verdict.verdict, findings: a.result.findings.length, affected: affected.length, stale: a.staleVendors, commented }),
  );
  return { kind: 'checked', verdict, changed, commented };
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
