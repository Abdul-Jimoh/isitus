import { fetch } from '@forge/api';
import { Queue } from '@forge/events';
import { graph } from '@forge/teamwork-graph';
import { COMPONENT_TYPE, INCIDENT_TYPE, type GraphObject } from '../domain/graph-objects';
import type { FetchLike } from '../statuspage/client';
import { repo } from '../storage/repo';
import { pollAll, type GraphPort, type PollReport, type SendResult } from './poll';

export const forgeFetch: FetchLike = (url) => fetch(url);
const syncQueue = new Queue({ key: 'isitus-sync' });

/** The graph returns entity ids as an object whose shape is not documented; find our id inside it. */
const idIn = (entityId: unknown, ours: ReadonlySet<string>): string | null => {
  if (typeof entityId === 'string') return ours.has(entityId) ? entityId : null;
  if (entityId && typeof entityId === 'object') {
    for (const v of Object.values(entityId)) if (typeof v === 'string' && ours.has(v)) return v;
  }
  return null;
};

export function forgeGraph(connectionId: string): GraphPort {
  return {
    async setObjects(objects: GraphObject[], vendorId: string): Promise<SendResult> {
      const ids = new Set(objects.map((o) => o.id));
      const res = await graph.setObjects({
        // Our objects follow the API, which differs from the SDK types (document category casing).
        objects: objects as unknown as Parameters<typeof graph.setObjects>[0]['objects'],
        properties: { vendor: vendorId },
        connectionId,
      });
      if (!res.success) throw new Error(`Teamwork Graph refused the batch: ${res.error ?? 'unknown error'}`);
      const rejected = (res.results?.rejected ?? []).map((r) => ({
        id: idIn(r.key?.entityId, ids) ?? 'unknown',
        reason: r.errors.map((e) => `${e.key}: ${e.message}`).join('; '),
      }));
      if (rejected.length) return { accepted: [], rejected };
      const accepted = (res.results?.accepted ?? []).map((a) => idIn(a.entityId, ids)).filter((x): x is string => Boolean(x));
      // Nothing rejected but ids unreadable: the whole batch was stored.
      return { accepted: accepted.length ? accepted : [...ids], rejected: [] };
    },
    async deleteObjects(objectType: string, ids: string[]) {
      const res = await graph.deleteObjectsByExternalId({ objectType, externalIds: ids, connectionId });
      if (!res.success) throw new Error(`Teamwork Graph delete failed: ${res.error ?? 'unknown error'}`);
    },
    async deleteVendor(vendorId: string) {
      for (const objectType of [COMPONENT_TYPE, INCIDENT_TYPE]) {
        const res = await graph.deleteObjectsByProperties({ properties: { vendor: vendorId }, objectType, connectionId });
        if (!res.success) throw new Error(`Teamwork Graph delete failed: ${res.error ?? 'unknown error'}`);
      }
    },
  };
}

export async function runPoll(): Promise<PollReport> {
  const connection = await repo.getConnection();
  const report = await pollAll({
    fetch: forgeFetch,
    store: repo,
    graph: connection ? forgeGraph(connection.connectionId) : null,
    now: () => new Date().toISOString(),
  });
  await repo.savePollReport(report);
  const failed = report.vendors.filter((v) => !v.ok);
  console.log(
    'poll',
    JSON.stringify({
      vendors: report.vendors.length,
      failed: failed.map((v) => `${v.vendorId}: ${v.error}`),
      sent: report.vendors.reduce((n, v) => n + v.sent, 0),
      rejected: report.vendors.reduce((n, v) => n + v.rejected, 0),
      graph: report.graphConnected,
    }),
  );
  return report;
}

/** Runs a poll outside the caller's time limit (UI resolvers get 25 seconds). */
export const requestSync = (reason: string) => syncQueue.push({ body: { reason } });
