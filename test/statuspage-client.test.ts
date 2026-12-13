import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fetchIncidents, fetchSummary, StatusPageFetchError, type FetchLike } from '../src/statuspage/client';

const fixture = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'));

const respond =
  (body: unknown, status = 200): FetchLike =>
  async () => ({ ok: status < 400, status, json: async () => body });

describe('status page client', () => {
  it('calls the page-id host for Statuspage sources', async () => {
    const seen: string[] = [];
    const f: FetchLike = async (url) => {
      seen.push(url);
      return { ok: true, status: 200, json: async () => fixture('github-summary.json') };
    };
    const s = await fetchSummary(f, { kind: 'statuspage', pageId: 'kctbh9vrtdwd' });
    expect(seen).toEqual(['https://kctbh9vrtdwd.statuspage.io/api/v2/summary.json']);
    expect(s.name).toBe('GitHub');
  });

  it('reports HTTP, network and format failures as typed errors', async () => {
    const src = { kind: 'domain', domain: 'status.openai.com' } as const;
    await expect(fetchSummary(respond({}, 404), src)).rejects.toMatchObject({ kind: 'http', status: 404 });
    await expect(fetchSummary(async () => Promise.reject(new Error('x')), src)).rejects.toMatchObject({ kind: 'network' });
    await expect(fetchSummary(respond({ hello: 1 }), src)).rejects.toBeInstanceOf(StatusPageFetchError);
    const bad: FetchLike = async () => ({ ok: true, status: 200, json: async () => Promise.reject(new SyntaxError()) });
    await expect(fetchSummary(bad, src)).rejects.toMatchObject({ kind: 'format' });
  });

  it('fetches and parses incidents', async () => {
    const i = await fetchIncidents(respond(fixture('openai-incidents.json')), { kind: 'domain', domain: 'status.openai.com' }, 'https://status.openai.com');
    expect(i[0]?.url).toMatch(/^https:\/\/status\.openai\.com\/incidents\//);
  });
});
