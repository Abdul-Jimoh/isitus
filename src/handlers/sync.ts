import { recheckRecent } from '../incident/run';
import { repo } from '../storage/repo';
import { requestSync, runPoll } from '../sync/forge';

export async function pollHandler() {
  await runPoll();
  await recheckRecent();
}

export async function syncWorker() {
  await runPoll();
}

interface ConnectionChange {
  action?: string;
  connectionId?: string;
}

export async function onConnectionChange(request: ConnectionChange & { body?: ConnectionChange }) {
  const change = request.body ?? request;
  const action = (change.action ?? '').toUpperCase();
  console.log('connection change', action);
  if (action === 'DELETED') {
    await repo.deleteConnection();
    return;
  }
  if (!change.connectionId) return;
  const previous = await repo.getConnection();
  if (previous?.connectionId !== change.connectionId) {
    // A new connection starts with an empty graph, so everything must be sent again.
    await Promise.all((await repo.listVendors()).map((v) => repo.clearSentHashes(v.id)));
  }
  await repo.saveConnection({ connectionId: change.connectionId, connectedAt: new Date().toISOString() });
  await requestSync('connected');
}
