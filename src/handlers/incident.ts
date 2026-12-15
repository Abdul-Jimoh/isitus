import api, { route } from '@forge/api';
import { isIncidentType } from '../domain/incident';
import { assessIncident } from '../incident/assess';
import { findAffectedServicesField, toServiceRefs } from '../jira/services';
import { repo } from '../storage/repo';
import { forgeFetch } from '../sync/forge';

interface IssueEvent {
  issue?: { id?: string; key?: string };
}

interface IssueFields {
  issuetype?: { name?: string };
  created?: string;
  [field: string]: unknown;
}

/**
 * Runs when a Jira work item is created. For JSM incidents it checks the watched vendors and
 * posts the verdict as a comment from the app. Anything that is not an incident is ignored.
 */
export async function onIssueCreated(event: IssueEvent) {
  const issueId = event.issue?.id;
  if (!issueId) return;
  if (await repo.getVerdict(issueId)) return; // already handled (events can be delivered twice)

  const fieldId = await findAffectedServicesField();
  const fields = ['issuetype', 'created', ...(fieldId ? [fieldId] : [])].join(',');
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueId}?fields=${fields}`, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    console.warn('incident: issue read failed', issueId, res.status);
    return;
  }
  const issue = (await res.json()) as { id: string; key: string; fields: IssueFields };
  if (!isIncidentType(issue.fields.issuetype?.name)) return;

  const openedAt = issue.fields.created ? new Date(issue.fields.created).toISOString() : new Date().toISOString();
  const affected = fieldId ? toServiceRefs(issue.fields[fieldId]) : [];
  const a = await assessIncident({ fetch: forgeFetch, store: repo }, { openedAt, affected });

  const post = await api.asApp().requestJira(route`/rest/api/3/issue/${issue.id}/comment`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ body: a.comment }),
  });
  const commentId = post.ok ? ((await post.json()) as { id?: string }).id ?? null : null;
  if (!post.ok) console.warn('incident: comment failed', issue.key, post.status, (await post.text()).slice(0, 300));

  await repo.saveVerdict({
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
  });
  console.log('incident verdict', JSON.stringify({ key: issue.key, verdict: a.result.verdict, findings: a.result.findings.length, affected: affected.length, stale: a.staleVendors }));
}
