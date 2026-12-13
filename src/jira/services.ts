import api, { route } from '@forge/api';

export interface JsmServiceRef {
  id: string;
  name: string;
}

interface JiraField {
  id: string;
  name: string;
  schema?: { custom?: string };
}

// JSM's "Affected services" field type; its values are service registry entries.
const SERVICE_FIELD_TYPE = 'service-entity';

export async function findAffectedServicesField(): Promise<string | null> {
  const res = await api.asApp().requestJira(route`/rest/api/3/field`, { headers: { Accept: 'application/json' } });
  if (!res.ok) return null;
  const fields = (await res.json()) as JiraField[];
  const f =
    fields.find((x) => x.schema?.custom?.includes(SERVICE_FIELD_TYPE)) ??
    fields.find((x) => x.name.toLowerCase() === 'affected services');
  return f?.id ?? null;
}

export function toServiceRefs(value: unknown): JsmServiceRef[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((v) => {
    if (typeof v !== 'object' || v === null) return [];
    const o = v as Record<string, unknown>;
    const id = typeof o.id === 'string' ? o.id : typeof o.serviceId === 'string' ? o.serviceId : null;
    const name = typeof o.name === 'string' ? o.name : null;
    return id && name ? [{ id, name }] : [];
  });
}

/**
 * Collects the services that recent work items list as affected. JSM has no
 * public REST list of its service registry, so the services teams actually
 * use on incidents are the practical source.
 */
export async function discoverJsmServices(
  maxIssues = 200,
): Promise<{ fieldId: string | null; services: JsmServiceRef[] }> {
  const fieldId = await findAffectedServicesField();
  if (!fieldId) return { fieldId: null, services: [] };
  const found = new Map<string, JsmServiceRef>();
  let nextPageToken: string | undefined;
  let seen = 0;
  do {
    const res = await api.asApp().requestJira(route`/rest/api/3/search/jql`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jql: `cf[${fieldId.replace('customfield_', '')}] is not EMPTY ORDER BY created DESC`,
        fields: [fieldId],
        maxResults: 100,
        ...(nextPageToken ? { nextPageToken } : {}),
      }),
    });
    if (!res.ok) {
      console.warn('discoverJsmServices search failed', res.status, (await res.text()).slice(0, 300));
      break;
    }
    const body = (await res.json()) as { issues?: { fields: Record<string, unknown> }[]; nextPageToken?: string };
    for (const issue of body.issues ?? []) for (const s of toServiceRefs(issue.fields[fieldId])) found.set(s.id, s);
    seen += body.issues?.length ?? 0;
    nextPageToken = body.nextPageToken;
  } while (nextPageToken && seen < maxIssues);
  return { fieldId, services: [...found.values()].sort((a, b) => a.name.localeCompare(b.name)) };
}
