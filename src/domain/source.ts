import type { CatalogueVendor, VendorSource } from './types';

// Statuspage page ids are 12 lowercase alphanumerics, e.g. kctbh9vrtdwd (GitHub).
const PAGE_ID = /^[a-z0-9]{12}$/;

/**
 * Pages that left Statuspage but kept its API on their own domain. The old <pageId>.statuspage.io
 * address still answers, with data frozen on the day of the move, so it must never be read.
 */
export const MOVED_PAGES: Readonly<Record<string, string>> = {
  // Cloudflare, since 2026-11-04; the notice is pinned on the old page.
  yh6f0r4529hb: 'www.cloudflarestatus.com',
};

export function apiBase(source: VendorSource): string {
  if (source.kind === 'domain') return `https://${source.domain}/api/v2`;
  const moved = MOVED_PAGES[source.pageId];
  return moved ? `https://${moved}/api/v2` : `https://${source.pageId}.statuspage.io/api/v2`;
}

export type ResolvedInput =
  | { ok: true; source: VendorSource; catalogue: CatalogueVendor | null }
  | { ok: false; reason: 'empty' | 'unrecognised' | 'domain-not-allowed'; domain?: string };

function hostOf(input: string): string | null {
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(input) ? input : `https://${input}`;
  try {
    const url = new URL(withScheme);
    return url.hostname.includes('.') ? url.hostname.toLowerCase() : null;
  } catch {
    return null;
  }
}

const bareHost = (h: string): string => h.replace(/^www\./, '');

/**
 * Turns what an admin pastes (a catalogue vendor's status URL, a
 * <pageId>.statuspage.io URL, or a bare page id) into a source the app is
 * allowed to fetch. Other domains are refused, because Forge only lets the app
 * call domains declared in its manifest.
 */
export function resolveInput(raw: string, catalogue: readonly CatalogueVendor[]): ResolvedInput {
  const input = raw.trim();
  if (!input) return { ok: false, reason: 'empty' };

  const lower = input.toLowerCase();
  if (PAGE_ID.test(lower)) {
    const known = catalogue.find((v) => v.source.kind === 'statuspage' && v.source.pageId === lower) ?? null;
    return { ok: true, source: { kind: 'statuspage', pageId: lower }, catalogue: known };
  }

  const host = hostOf(input);
  if (!host) return { ok: false, reason: 'unrecognised' };

  const sp = /^([a-z0-9]{12})\.statuspage\.io$/.exec(host);
  if (sp?.[1]) {
    const pageId = sp[1];
    const known = catalogue.find((v) => v.source.kind === 'statuspage' && v.source.pageId === pageId) ?? null;
    return { ok: true, source: { kind: 'statuspage', pageId }, catalogue: known };
  }

  const known = catalogue.find((v) => [new URL(v.statusPageUrl).hostname, ...(v.formerHosts ?? [])].some((h) => bareHost(h) === bareHost(host)));
  if (known) return { ok: true, source: known.source, catalogue: known };

  return { ok: false, reason: 'domain-not-allowed', domain: host };
}

export const sourceKey = (s: VendorSource): string =>
  s.kind === 'statuspage' ? `sp-${s.pageId}` : `d-${s.domain.replace(/[^a-z0-9]+/g, '-')}`;
