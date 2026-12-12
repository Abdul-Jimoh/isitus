import api, { route, fetch } from '@forge/api';
import { kvs } from '@forge/kvs';
import { graph } from '@forge/teamwork-graph';

const STATUS = 'https://www.githubstatus.com/api/v2';
const EVERYONE = [{ accessControls: [{ principals: [{ type: 'EVERYONE' }] }] }];

const getJson = async (url) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} -> ${res.status}`);
  return res.json();
};

async function ingest(connectionId) {
  const { components } = await getJson(`${STATUS}/components.json`);
  const { incidents } = await getJson(`${STATUS}/incidents.json`);
  const actions = components.find((c) => c.name === 'Actions');
  const incident = incidents.find((i) => i.components.some((c) => c.id === actions.id));
  const now = new Date().toISOString();

  const service = {
    schemaVersion: '2.0',
    id: `githubstatus:component:${actions.id}`,
    updateSequenceNumber: Date.now(),
    displayName: 'GitHub › Actions',
    description: `Vendor component on GitHub's public status page. Current status: ${actions.status}.`,
    url: 'https://www.githubstatus.com',
    createdAt: actions.created_at,
    lastUpdatedAt: now,
    permissions: EVERYONE,
    'atlassian:software-service': { serviceType: 'vendor-component', tags: ['vendor', 'github'] },
  };

  const updates = incident.incident_updates
    .map((u) => `${u.created_at} [${u.status}] ${u.body}`)
    .join('\n');
  const doc = {
    schemaVersion: '1.0',
    id: `githubstatus:incident:${incident.id}`,
    updateSequenceNumber: Date.now(),
    displayName: `GitHub incident: ${incident.name}`,
    description: `Impact ${incident.impact}. Affected: ${incident.components.map((c) => c.name).join(', ')}.`,
    url: incident.shortlink,
    createdAt: incident.created_at,
    lastUpdatedAt: incident.updated_at,
    permissions: EVERYONE,
    'atlassian:document': {
      type: { category: 'web-page', mimeType: 'text/plain' },
      content: { mimeType: 'text/plain', text: updates },
      labels: ['vendor-incident', 'github', `impact-${incident.impact}`],
    },
  };

  const result = await graph.setObjects({ objects: [service, doc], connectionId });
  await kvs.set('lastIngest', { at: now, serviceId: service.id, docId: doc.id, incident: incident.name, result });
  console.log('setObjects', JSON.stringify(result));
  return result;
}

export async function onConnectionChange(request) {
  const body = request.body ?? request;
  console.log('onConnectionChange', JSON.stringify(body));
  if (body.action === 'DELETED') {
    await kvs.delete('connectionId');
    return;
  }
  await kvs.set('connectionId', body.connectionId);
  await ingest(body.connectionId);
}

export async function ingestNow() {
  const connectionId = await kvs.get('connectionId');
  if (!connectionId) return 'No connection yet: connect the app under Admin > Apps > Connected apps.';
  return JSON.stringify(await ingest(connectionId));
}

export async function indexStatus() {
  const connectionId = await kvs.get('connectionId');
  const last = await kvs.get('lastIngest');
  if (!connectionId || !last) return 'Nothing ingested yet.';
  const check = (objectType, externalId) =>
    graph.getObjectIndexStatusByExternalId({ objectType, externalId, connectionId });
  const out = {
    lastIngest: last.at,
    service: await check('atlassian:software-service', last.serviceId),
    document: await check('atlassian:document', last.docId),
  };
  console.log('indexStatus', JSON.stringify(out));
  return JSON.stringify(out);
}

export async function graphRead() {
  const res = await api.asUser().requestTeamworkGraph('query isitus_probe { __typename }', {}, 'isitus_probe');
  const text = await res.text();
  console.log('graphRead', res.status, text);
  return `status ${res.status}: ${text.slice(0, 1500)}`;
}

export async function postComment(payload) {
  const issueKey = payload.issueKey;
  const body = {
    body: {
      type: 'doc',
      version: 1,
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Is It Us? spike: test comment posted as the app.' }] }],
    },
  };
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  console.log('postComment', res.status, text.slice(0, 500));
  return `status ${res.status}: ${text.slice(0, 300)}`;
}
