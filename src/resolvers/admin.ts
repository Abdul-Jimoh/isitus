import Resolver from '@forge/resolver';
import api, { fetch, route } from '@forge/api';
import { CATALOGUE, CATALOGUE_VERIFIED_ON } from '../catalogue/vendors';
import { applyMapping, mappedCount, withoutService, type MappingMode } from '../domain/mapping';
import { resolveInput, sourceKey } from '../domain/source';
import { isRetiredPage, leafComponents } from '../domain/statuspage';
import type { Service, Vendor, VendorSummary } from '../domain/types';
import { discoverJsmServices } from '../jira/services';
import { readIssueInfo } from '../jira/issues';
import { dailyStrip, recordStart } from '../domain/strip';
import { coverageGrid } from '../domain/coverage';
import { snapshotFull } from '../domain/snapshot';
import { buildHistory, historyCsv, periodFor, type IssueInfo, type PeriodKey } from '../domain/history';
import { fetchIncidents, fetchSummary, StatusPageFetchError, type FetchLike } from '../statuspage/client';
import { repo } from '../storage/repo';
import { forgeGraph, requestSync } from '../sync/forge';
import { adminOnly, hasAdminister } from './guard';

const forgeFetch: FetchLike = (url) => fetch(url);
const SUMMARY_TTL_MS = 60_000;

class BadRequest extends Error {}

const reqString = (p: Record<string, unknown>, key: string, max = 500): string => {
  const v = p[key];
  if (typeof v !== 'string' || !v.trim() || v.length > max) throw new BadRequest(`${key} is required`);
  return v.trim();
};
const optString = (p: Record<string, unknown>, key: string, max = 200): string | null => {
  const v = p[key];
  if (v === undefined || v === null || v === '') return null;
  if (typeof v !== 'string' || v.length > max) throw new BadRequest(`${key} must be text`);
  return v.trim() || null;
};
const stringArray = (p: Record<string, unknown>, key: string, max = 1000): string[] => {
  const v = p[key];
  if (!Array.isArray(v) || v.length > max || !v.every((x) => typeof x === 'string')) {
    throw new BadRequest(`${key} must be a list`);
  }
  return v as string[];
};

type Ok<T> = { ok: true } & T;
type Err = { ok: false; error: string };

const fail = (e: unknown): Err => {
  if (e instanceof BadRequest || e instanceof StatusPageFetchError) return { ok: false, error: e.message };
  console.error('admin resolver error', e);
  return { ok: false, error: 'Something went wrong. Check the app logs.' };
};

async function summaryFor(vendor: Vendor, maxAgeMs = SUMMARY_TTL_MS): Promise<{ summary: VendorSummary; fetchedAt: string }> {
  const cached = await repo.getSummary(vendor.id);
  if (cached && Date.now() - Date.parse(cached.fetchedAt) < maxAgeMs) return cached;
  const summary = await fetchSummary(forgeFetch, vendor.source);
  const fresh = { summary, fetchedAt: new Date().toISOString() };
  await repo.saveSummary(vendor.id, fresh);
  return fresh;
}

const resolver = new Resolver();

/** The admin page is only shown to Jira admins; the resolvers check again so a direct invoke cannot bypass it. */
const isJiraAdmin = async () =>
  hasAdminister(
    await api.asUser().requestJira(route`/rest/api/3/mypermissions?permissions=ADMINISTER`, {
      headers: { Accept: 'application/json' },
    }),
  );

type Handler = Parameters<typeof resolver.define>[1];
const define = (name: string, fn: Handler) => resolver.define(name, adminOnly(isJiraAdmin, fail, fn));

const STRIP_DAYS = 90;

define('getOverview', async () => {
  try {
    const [vendors, services] = await Promise.all([repo.listVendors(), repo.listServices()]);
    const serviceName = new Map(services.map((s) => [s.id, s.name]));
    const now = new Date();
    const rows = await Promise.all(
      vendors.map(async (v) => {
        const [mapping, incidents, record] = await Promise.all([repo.getMapping(v.id), repo.getIncidents(v.id), repo.getRecord(v.id)]);
        const strip = dailyStrip(incidents, STRIP_DAYS, now, recordStart(record, incidents, snapshotFull(incidents), now.toISOString()));
        const namesFor = (componentIds: string[]) =>
          [...new Set(componentIds.flatMap((c) => mapping[c] ?? []))].map((id) => serviceName.get(id)).filter((n): n is string => Boolean(n));
        const services = [...new Set(Object.values(mapping).flat())]
          .map((id) => ({ id, name: serviceName.get(id) }))
          .filter((s): s is { id: string; name: string } => Boolean(s.name))
          .sort((a, b) => a.name.localeCompare(b.name));
        try {
          const { summary, fetchedAt } = await summaryFor(v);
          if (isRetiredPage(summary.activeIncidents)) throw new StatusPageFetchError('This vendor says the page is no longer updated, so its status cannot be trusted. Look for its new status page.', 'format');
          const leaves = leafComponents(summary.components);
          return {
            vendor: v,
            fetchedAt,
            indicator: summary.indicator,
            description: summary.description,
            activeIncidents: summary.activeIncidents.map((i) => ({
              id: i.id,
              name: i.name,
              impact: i.impact,
              url: i.url,
              hitServices: namesFor(i.componentIds),
            })),
            degradedComponents: leaves.filter((c) => c.status !== 'operational' && c.status !== 'under_maintenance').map((c) => c.name).slice(0, 5),
            componentCount: leaves.length,
            mappedCount: mappedCount(mapping, leaves),
            services,
            strip,
            error: null as string | null,
          };
        } catch (e) {
          return {
            vendor: v,
            fetchedAt: null,
            indicator: 'unknown' as const,
            description: '',
            activeIncidents: [],
            degradedComponents: [],
            componentCount: 0,
            mappedCount: Object.keys(mapping).length,
            services,
            strip,
            error: e instanceof StatusPageFetchError ? e.message : 'Status could not be read',
          };
        }
      }),
    );
    rows.sort((a, b) => a.vendor.name.localeCompare(b.vendor.name));
    const [connection, poll] = await Promise.all([repo.getConnection(), repo.getPollReport()]);
    return {
      ok: true,
      vendors: rows,
      serviceCount: services.length,
      sync: {
        connected: Boolean(connection),
        connectedAt: connection?.connectedAt ?? null,
        lastPollAt: poll?.finishedAt ?? null,
        failedVendors: (poll?.vendors ?? []).filter((v) => !v.ok).map((v) => ({ vendorId: v.vendorId, error: v.error })),
        objectsSent: (poll?.vendors ?? []).reduce((n, v) => n + v.sent, 0),
        objectsRejected: (poll?.vendors ?? []).reduce((n, v) => n + v.rejected, 0),
      },
    };
  } catch (e) {
    return fail(e);
  }
});

define('syncNow', async () => {
  try {
    await requestSync('manual');
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
});

define('getCatalogue', async () => {
  try {
    const added = new Set((await repo.listVendors()).map((v) => v.id));
    return {
      ok: true,
      verifiedOn: CATALOGUE_VERIFIED_ON,
      vendors: CATALOGUE.map((v) => ({ ...v, added: added.has(sourceKey(v.source)) })),
    };
  } catch (e) {
    return fail(e);
  }
});

async function resolveAndFetch(input: string) {
  const r = resolveInput(input, CATALOGUE);
  if (!r.ok) {
    if (r.reason === 'domain-not-allowed') {
      throw new BadRequest(
        `${r.domain} is not on the app's allowed list. If it is an Atlassian Statuspage page, paste its page ID instead: open https://${r.domain}/api/v2/summary.json and copy "page" → "id".`,
      );
    }
    throw new BadRequest('Paste a status page URL or a Statuspage page ID.');
  }
  const summary = await fetchSummary(forgeFetch, r.source);
  return { resolved: r, summary };
}

define('previewVendor', async ({ payload }) => {
  try {
    const { resolved, summary } = await resolveAndFetch(reqString(payload, 'input'));
    const id = sourceKey(resolved.source);
    return {
      ok: true,
      preview: {
        name: resolved.catalogue?.name ?? summary.name,
        indicator: summary.indicator,
        description: summary.description,
        componentCount: leafComponents(summary.components).length,
        alreadyAdded: Boolean(await repo.getVendor(id)),
      },
    };
  } catch (e) {
    return fail(e);
  }
});

define('addVendor', async ({ payload }) => {
  try {
    const { resolved, summary } = await resolveAndFetch(reqString(payload, 'input'));
    const id = sourceKey(resolved.source);
    const existing = await repo.getVendor(id);
    if (existing) return { ok: true, vendorId: id, existed: true };
    const vendor: Vendor = {
      id,
      name: resolved.catalogue?.name ?? summary.name,
      statusPageUrl: resolved.catalogue?.statusPageUrl ?? summary.url,
      source: resolved.source,
      catalogueId: resolved.catalogue?.id ?? null,
      addedAt: new Date().toISOString(),
    };
    await repo.saveVendor(vendor);
    await requestSync('vendor added').catch((e) => console.error('sync request failed', e));
    await repo.saveSummary(id, { summary, fetchedAt: new Date().toISOString() });
    return { ok: true, vendorId: id, existed: false };
  } catch (e) {
    return fail(e);
  }
});

define('removeVendor', async ({ payload }) => {
  try {
    const vendorId = reqString(payload, 'vendorId');
    const connection = await repo.getConnection();
    if (connection) {
      try {
        await forgeGraph(connection.connectionId).deleteVendor(vendorId);
      } catch (e) {
        // The vendor is still removed here; its graph objects stop updating and can be cleared on reconnect.
        console.error('graph delete for removed vendor failed', vendorId, e);
      }
    }
    await repo.deleteVendor(vendorId);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
});

define('getVendor', async ({ payload }) => {
  try {
    const vendor = await repo.getVendor(reqString(payload, 'vendorId'));
    if (!vendor) return { ok: false, error: 'This vendor is no longer in your list.' };
    const [{ summary, fetchedAt }, mapping, services] = await Promise.all([
      summaryFor(vendor, payload.refresh === true ? 0 : SUMMARY_TTL_MS),
      repo.getMapping(vendor.id),
      repo.listServices(),
    ]);
    return { ok: true, vendor, summary, fetchedAt, mapping, services };
  } catch (e) {
    return fail(e);
  }
});

define('setMapping', async ({ payload }) => {
  try {
    const vendorId = reqString(payload, 'vendorId');
    const mode = reqString(payload, 'mode') as MappingMode;
    if (!['replace', 'add', 'clear'].includes(mode)) throw new BadRequest('mode is invalid');
    const vendor = await repo.getVendor(vendorId);
    if (!vendor) throw new BadRequest('This vendor is no longer in your list.');
    const [{ summary }, current, services] = await Promise.all([
      summaryFor(vendor, 24 * 60 * 60_000),
      repo.getMapping(vendorId),
      repo.listServices(),
    ]);
    const next = applyMapping(
      current,
      stringArray(payload, 'componentIds'),
      stringArray(payload, 'serviceIds', 100),
      mode,
      new Set(leafComponents(summary.components).map((c) => c.id)),
      new Set(services.map((s) => s.id)),
    );
    await repo.saveMapping(vendorId, next);
    return { ok: true, mapping: next };
  } catch (e) {
    return fail(e);
  }
});

/** A vendor's public history for the replay page, for any catalogue or watched vendor. Nothing is stored. */
define('getReplay', async ({ payload }) => {
  try {
    const id = reqString(payload, 'vendor');
    const known = CATALOGUE.find((v) => v.id === id || sourceKey(v.source) === id);
    const watched = await repo.getVendor(known ? sourceKey(known.source) : id);
    if (!watched && !known) throw new BadRequest('This vendor is not in the catalogue.');
    const vendor: Vendor = watched ?? {
      id: sourceKey(known!.source),
      name: known!.name,
      statusPageUrl: known!.statusPageUrl,
      source: known!.source,
      catalogueId: known!.id,
      addedAt: new Date().toISOString(),
    };
    const [summary, incidents, mapping, services] = await Promise.all([
      fetchSummary(forgeFetch, vendor.source),
      fetchIncidents(forgeFetch, vendor.source, vendor.statusPageUrl),
      watched ? repo.getMapping(vendor.id) : {},
      repo.listServices(),
    ]);
    // The update texts are long and the replay does not show them.
    return { ok: true, data: { vendor, components: leafComponents(summary.components), incidents: incidents.map((i) => ({ ...i, updates: [] })), mapping, services } };
  } catch (e) {
    return fail(e);
  }
});

define('getCoverage', async () => {
  try {
    const [vendors, services] = await Promise.all([repo.listVendors(), repo.listServices()]);
    const inputs = await Promise.all(
      vendors.map(async (v) => {
        const mapping = await repo.getMapping(v.id);
        // A stale summary is fine here; when none can be read, mapped components show as unknown.
        const cached = await summaryFor(v, 10 * 60_000).catch(() => null);
        const components = cached?.summary.components ?? [];
        return { id: v.id, name: v.name, mapping, components, activeIncidents: cached?.summary.activeIncidents ?? [] };
      }),
    );
    return { ok: true, coverage: coverageGrid(services, inputs) };
  } catch (e) {
    return fail(e);
  }
});

define('listServices', async () => {
  try {
    return { ok: true, services: (await repo.listServices()).sort((a, b) => a.name.localeCompare(b.name)) };
  } catch (e) {
    return fail(e);
  }
});

const newId = () => `svc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

define('addService', async ({ payload }) => {
  try {
    const name = reqString(payload, 'name', 120);
    const existing = await repo.listServices();
    if (existing.some((s) => s.name.toLowerCase() === name.toLowerCase())) {
      throw new BadRequest(`A service called "${name}" already exists.`);
    }
    const service: Service = { id: newId(), name, ownerTeam: optString(payload, 'ownerTeam'), jsmServiceId: null };
    await repo.saveService(service);
    return { ok: true, service };
  } catch (e) {
    return fail(e);
  }
});

define('updateService', async ({ payload }) => {
  try {
    const id = reqString(payload, 'id');
    const service = (await repo.listServices()).find((s) => s.id === id);
    if (!service) throw new BadRequest('Service not found.');
    const updated: Service = { ...service, ownerTeam: optString(payload, 'ownerTeam') };
    await repo.saveService(updated);
    return { ok: true, service: updated };
  } catch (e) {
    return fail(e);
  }
});

define('removeService', async ({ payload }) => {
  try {
    const id = reqString(payload, 'id');
    // Strip mappings first: if this fails part-way, the service still exists and a retry finishes the job.
    for (const v of await repo.listVendors()) {
      const m = await repo.getMapping(v.id);
      if (Object.values(m).some((sids) => sids.includes(id))) await repo.saveMapping(v.id, withoutService(m, id));
    }
    await repo.deleteService(id);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
});

define('discoverJsmServices', async () => {
  try {
    const { fieldId, services } = await discoverJsmServices();
    const known = new Set((await repo.listServices()).map((s) => s.jsmServiceId).filter(Boolean));
    return { ok: true, fieldId, services: services.map((s) => ({ ...s, imported: known.has(s.id) })) };
  } catch (e) {
    return fail(e);
  }
});

define('importJsmServices', async ({ payload }) => {
  try {
    const wanted = new Set(stringArray(payload, 'ids', 500));
    const { services } = await discoverJsmServices();
    const existing = await repo.listServices();
    const known = new Set(existing.map((s) => s.jsmServiceId));
    const toAdd = services.filter((s) => wanted.has(s.id) && !known.has(s.id));
    await Promise.all(
      toAdd.map((s) => repo.saveService({ id: `jsm-${s.id}`, name: s.name, ownerTeam: null, jsmServiceId: s.id })),
    );
    return { ok: true, imported: toAdd.length };
  } catch (e) {
    return fail(e);
  }
});

define('getHistory', async ({ payload }) => {
  try {
    const key = (payload.period ?? '30d') as PeriodKey;
    if (!['30d', '90d', 'quarter'].includes(key)) throw new BadRequest('period is invalid');
    const now = new Date();
    const period = periodFor(key, now);
    const from = Date.parse(period.from);
    const stored = (await repo.listVerdicts()).filter((v) => Date.parse(v.openedAt) >= from);
    const byId = await readIssueInfo(stored.map((v) => v.issueId));
    // Jira reports by id; the report keys rows by the issue key stored with the verdict.
    const issues = byId
      ? new Map(stored.flatMap((v): [string, IssueInfo][] => (byId.has(v.issueId) ? [[v.issueKey, byId.get(v.issueId)!]] : [])))
      : null;
    const report = buildHistory(stored, issues, period, now);
    return { ok: true, report, csv: historyCsv(report) };
  } catch (e) {
    return fail(e);
  }
});

export const handler = resolver.getDefinitions();
