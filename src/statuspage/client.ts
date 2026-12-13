import { apiBase } from '../domain/source';
import { parseIncidents, parseSummary, StatusPageFormatError } from '../domain/statuspage';
import type { VendorIncident, VendorSource, VendorSummary } from '../domain/types';

export type FetchLike = (url: string) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export class StatusPageFetchError extends Error {
  constructor(
    message: string,
    readonly kind: 'http' | 'network' | 'format',
    readonly status?: number,
  ) {
    super(message);
  }
}

async function getJson(fetchFn: FetchLike, url: string): Promise<unknown> {
  let res;
  try {
    res = await fetchFn(url);
  } catch (e) {
    throw new StatusPageFetchError(`Could not reach ${new URL(url).host}`, 'network');
  }
  if (!res.ok) {
    const hint = res.status === 404 ? ' (no status page at this address)' : '';
    throw new StatusPageFetchError(`${new URL(url).host} answered ${res.status}${hint}`, 'http', res.status);
  }
  try {
    return await res.json();
  } catch {
    throw new StatusPageFetchError(`${new URL(url).host} did not return a status API response`, 'format');
  }
}

function asFormatError(e: unknown): never {
  if (e instanceof StatusPageFormatError) {
    throw new StatusPageFetchError(`Not a Statuspage-compatible response: ${e.message}`, 'format');
  }
  throw e;
}

export async function fetchSummary(fetchFn: FetchLike, source: VendorSource): Promise<VendorSummary> {
  const raw = await getJson(fetchFn, `${apiBase(source)}/summary.json`);
  try {
    return parseSummary(raw);
  } catch (e) {
    return asFormatError(e);
  }
}

export async function fetchIncidents(
  fetchFn: FetchLike,
  source: VendorSource,
  statusPageUrl: string,
): Promise<VendorIncident[]> {
  const raw = await getJson(fetchFn, `${apiBase(source)}/incidents.json`);
  try {
    return parseIncidents(raw, statusPageUrl);
  } catch (e) {
    return asFormatError(e);
  }
}
