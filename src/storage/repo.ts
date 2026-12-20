import { kvs, WhereConditions } from '@forge/kvs';
import type { ComponentMapping, Service, Vendor, VendorIncident, VendorSummary } from '../domain/types';
import type { Finding, Verdict } from '../domain/match';
import { pollResultsForStorage, type PollReport } from '../sync/poll';
import type { RecordSpan } from '../domain/strip';
import type { WatchedIncident } from '../incident/freshness';
import { writeIfChanged } from './write-if-changed';
import { claimOnce } from './claim';

const K = {
  vendor: (id: string) => `vendor:${id}`,
  mapping: (vendorId: string) => `mapping:${vendorId}`,
  summary: (vendorId: string) => `summary:${vendorId}`,
  checked: (vendorId: string) => `checked:${vendorId}`,
  service: (id: string) => `service:${id}`,
  incidents: (vendorId: string) => `incidents:${vendorId}`,
  record: (vendorId: string) => `record:${vendorId}`,
  sent: (vendorId: string) => `graphsent:${vendorId}`,
  connection: 'graph:connection',
  pollReport: 'poll:last',
  pollAt: 'poll:at',
  verdict: (issueId: string) => `verdict:${issueId}`,
  watched: (issueId: string) => `watched:${issueId}`,
  firstComment: (issueId: string) => `posted:${issueId}`,
};

/** The verdict posted on one Jira incident; read by the issue panel and the history page. */
export interface StoredVerdict {
  issueId: string;
  issueKey: string;
  openedAt: string;
  checkedAt: string;
  verdict: Verdict;
  title: string;
  headline: string;
  findings: Finding[];
  vendorsChecked: string[];
  staleVendors: string[];
  /** Missing on records saved before these were kept. */
  unreadVendors?: string[];
  unlinkedVendors?: string[];
  unknownServices?: string[];
  commentId: string | null;
  /** The verdict in the last comment posted; null when none was posted. Missing on older records. */
  postedVerdict?: Verdict | null;
}

type PollTimes = Pick<PollReport, 'startedAt' | 'finishedAt'>;

export interface GraphConnection {
  connectionId: string;
  connectedAt: string;
}

const setIfChanged = <T>(key: string, value: T) =>
  writeIfChanged(() => kvs.get<T>(key), (v) => kvs.set(key, v), value);

async function listByPrefix<T>(prefix: string): Promise<T[]> {
  const out: T[] = [];
  let cursor: string | undefined;
  do {
    let q = kvs.query().where('key', WhereConditions.beginsWith(prefix)).limit(100);
    if (cursor) q = q.cursor(cursor);
    const page = await q.getMany<T>();
    out.push(...page.results.map((r) => r.value));
    cursor = page.nextCursor;
  } while (cursor);
  return out;
}

export interface CachedSummary {
  fetchedAt: string;
  summary: VendorSummary;
}

export const repo = {
  listVendors: () => listByPrefix<Vendor>('vendor:'),
  getVendor: (id: string) => kvs.get<Vendor>(K.vendor(id)),
  saveVendor: (v: Vendor) => kvs.set(K.vendor(v.id), v),
  async deleteVendor(id: string) {
    await Promise.all(
      [K.vendor(id), K.mapping(id), K.summary(id), K.checked(id), K.incidents(id), K.record(id), K.sent(id)].map((k) => kvs.delete(k)),
    );
  },

  getMapping: async (vendorId: string) => (await kvs.get<ComponentMapping>(K.mapping(vendorId))) ?? {},
  saveMapping: (vendorId: string, m: ComponentMapping) => kvs.set(K.mapping(vendorId), m),

  /** The summary is rewritten only when it changes; the time it was last checked lives in a small key of its own. */
  async getSummary(vendorId: string): Promise<CachedSummary | undefined> {
    const [cached, checked] = await Promise.all([
      kvs.get<VendorSummary>(K.summary(vendorId)),
      kvs.get<string>(K.checked(vendorId)),
    ]);
    if (!cached) return undefined;
    // Older installs stored { fetchedAt, summary } under the summary key.
    const legacy = cached as unknown as Partial<CachedSummary>;
    const summary = legacy.summary && legacy.fetchedAt ? legacy.summary : cached;
    return { summary, fetchedAt: checked ?? legacy.fetchedAt ?? new Date(0).toISOString() };
  },
  async saveSummary(vendorId: string, c: CachedSummary) {
    await setIfChanged(K.summary(vendorId), c.summary);
    await kvs.set(K.checked(vendorId), c.fetchedAt);
  },

  listServices: () => listByPrefix<Service>('service:'),
  saveService: (s: Service) => kvs.set(K.service(s.id), s),
  deleteService: (id: string) => kvs.delete(K.service(id)),

  getIncidents: async (vendorId: string) => (await kvs.get<VendorIncident[]>(K.incidents(vendorId))) ?? [],
  saveIncidents: (vendorId: string, incidents: VendorIncident[]) => setIfChanged(K.incidents(vendorId), incidents),

  getRecord: (vendorId: string) => kvs.get<RecordSpan>(K.record(vendorId)),
  saveRecord: (vendorId: string, r: RecordSpan) => kvs.set(K.record(vendorId), r),

  getSentHashes: async (vendorId: string) => (await kvs.get<Record<string, string>>(K.sent(vendorId))) ?? {},
  saveSentHashes: (vendorId: string, h: Record<string, string>) => setIfChanged(K.sent(vendorId), h),
  clearSentHashes: (vendorId: string) => kvs.delete(K.sent(vendorId)),

  getConnection: () => kvs.get<GraphConnection>(K.connection),
  saveConnection: (c: GraphConnection) => kvs.set(K.connection, c),
  deleteConnection: () => kvs.delete(K.connection),

  /** The last poll's results, with its times taken from the small poll:at key. */
  async getPollReport(): Promise<PollReport | undefined> {
    const [r, at] = await Promise.all([kvs.get<PollReport>(K.pollReport), kvs.get<PollTimes>(K.pollAt)]);
    return r ? { ...r, ...(at ?? {}) } : undefined;
  },
  /** Writes the per-vendor results only when they changed; the poll times are a small separate write. */
  async savePollReport(r: PollReport): Promise<void> {
    await setIfChanged(K.pollReport, pollResultsForStorage(r));
    await kvs.set<PollTimes>(K.pollAt, { startedAt: r.startedAt, finishedAt: r.finishedAt });
  },

  getVerdict: (issueId: string) => kvs.get<StoredVerdict>(K.verdict(issueId)),
  saveVerdict: (v: StoredVerdict) => kvs.set(K.verdict(v.issueId), v),
  /** New incidents that polls check again while a late vendor post could still change the verdict. */
  listWatched: () => listByPrefix<WatchedIncident>('watched:'),
  watchIncident: (w: WatchedIncident) => kvs.set(K.watched(w.issueId), w),
  unwatchIncident: (issueId: string) => kvs.delete(K.watched(issueId)),
  listVerdicts: () => listByPrefix<StoredVerdict>('verdict:'),
  /** True for exactly one caller per work item: the one allowed to post the first comment. */
  claimFirstComment: (issueId: string) =>
    claimOnce(
      { set: (k, v, o) => kvs.set(k, v, o), get: (k) => kvs.get(k) },
      K.firstComment(issueId),
      new Date().toISOString(),
    ),
};
