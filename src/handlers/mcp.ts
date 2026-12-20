import { resolveServiceIds } from '../domain/incident';
import { findVendor, historyForTool, parseRangeDays, parseSince, statusWithoutIncident, verdictForTool } from '../domain/mcp-text';
import { assessIncident } from '../incident/assess';
import { snapshotFull } from '../domain/snapshot';
import { recordStart } from '../domain/strip';
import { repo } from '../storage/repo';
import { forgeFetch } from '../sync/forge';

/**
 * MCP tools for external agents (coding agents, ops agents) connected through Atlassian's MCP
 * endpoint. They read only the vendors' public status and the team's component-to-service map
 * from app storage; they never read or change Jira work items. A site admin must enable them.
 */
interface ToolPayload {
  service?: unknown;
  since?: unknown;
  vendor?: unknown;
  range?: unknown;
}

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/** is_it_us(service, since): is a vendor outage behind trouble on this service at this time? */
export async function isItUsTool(payload: ToolPayload): Promise<string> {
  const now = new Date();
  const since = parseSince(payload.since, now);
  if (!since.ok) return since.error;
  const service = text(payload.service);
  if (service) {
    const services = await repo.listServices();
    if (!resolveServiceIds([{ id: '', name: service }], services).length) {
      const names = services.map((s) => s.name).sort().slice(0, 40);
      return names.length
        ? `No service named "${service}". Known services: ${names.join(', ')}.`
        : 'No services are set up yet. An admin adds them on the Is It Us? settings page in Jira.';
    }
  }
  const at = since.value.toISOString();
  const a = await assessIncident({ fetch: forgeFetch, store: repo }, { openedAt: at, affected: service ? [{ id: '', name: service }] : [] });
  if (!a.vendorNames.length && !a.unreadVendors.length && !a.unlinkedVendors.length) return 'No vendors are watched yet. An admin adds them on the Is It Us? settings page in Jira.';
  const answer = verdictForTool({
    service: service || null,
    at,
    verdict: a.result.verdict,
    title: a.text.title,
    headline: a.text.headline,
    findings: a.result.findings,
    vendorsChecked: a.vendorNames,
    staleVendors: a.staleVendors,
    unreadVendors: a.unreadVendors,
    unlinkedVendors: a.unlinkedVendors,
    unknownServices: a.unknownServices,
  });
  // Component status only describes the present, so it is mentioned only for recent times.
  if (now.getTime() - since.value.getTime() > 60 * 60_000) return answer;
  const notes = statusWithoutIncident(await currentStatus(), new Set(a.result.findings.map((f) => f.vendorName)));
  return notes.length ? `${answer}\nAlso right now:\n${notes.map((n) => `- ${n}`).join('\n')}` : answer;
}

async function currentStatus() {
  const vendors = await repo.listVendors();
  const rows = await Promise.all(
    vendors.map(async (v) => {
      const [cached, mapping] = await Promise.all([repo.getSummary(v.id), repo.getMapping(v.id)]);
      if (!cached) return null;
      return {
        name: v.name,
        statusPageUrl: v.statusPageUrl,
        indicator: cached.summary.indicator,
        description: cached.summary.description,
        components: cached.summary.components,
        mappedIds: new Set(Object.entries(mapping).filter(([, ids]) => ids.length).map(([cid]) => cid)),
      };
    }),
  );
  return rows.filter((r) => r !== null);
}

/** vendor_incident_history(vendor, range): a vendor's incidents over the last N days. */
export async function vendorHistoryTool(payload: ToolPayload): Promise<string> {
  const range = parseRangeDays(payload.range);
  if (!range.ok) return range.error;
  const name = text(payload.vendor);
  if (!name) return 'Name a vendor, for example Twilio.';
  const vendors = await repo.listVendors();
  const vendor = findVendor(vendors, name);
  if (!vendor) {
    return vendors.length
      ? `"${name}" does not match one watched vendor. Watched vendors: ${vendors.map((v) => v.name).sort().join(', ')}.`
      : 'No vendors are watched yet. An admin adds them on the Is It Us? settings page in Jira.';
  }
  const now = new Date();
  const [incidents, record] = await Promise.all([repo.getIncidents(vendor.id), repo.getRecord(vendor.id)]);
  return historyForTool(vendor, incidents, range.value, now, recordStart(record, incidents, snapshotFull(incidents), now.toISOString()));
}
