import api, { route } from '@forge/api';
import type { IssueInfo } from '../domain/history';

interface BulkIssue {
  id: string;
  key: string;
  fields: { summary?: string; status?: { name?: string }; resolutiondate?: string | null };
}

/**
 * Reads summary, status and resolution time for incidents by id, 100 at a time.
 * Issues that were deleted are simply missing from the map. Returns null if Jira could not be read at all.
 */
export async function readIssueInfo(ids: readonly string[]): Promise<Map<string, IssueInfo> | null> {
  const out = new Map<string, IssueInfo>();
  for (let i = 0; i < ids.length; i += 100) {
    const res = await api.asApp().requestJira(route`/rest/api/3/issue/bulkfetch`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ issueIdsOrKeys: ids.slice(i, i + 100), fields: ['summary', 'status', 'resolutiondate'] }),
    });
    if (!res.ok) {
      console.warn('history: issue bulk read failed', res.status, (await res.text()).slice(0, 300));
      return null;
    }
    const body = (await res.json()) as { issues?: BulkIssue[] };
    for (const issue of body.issues ?? []) {
      const resolved = issue.fields.resolutiondate;
      out.set(issue.id, {
        summary: issue.fields.summary ?? '',
        status: issue.fields.status?.name ?? '',
        resolvedAt: resolved ? new Date(resolved).toISOString() : null,
      });
    }
  }
  return out;
}
