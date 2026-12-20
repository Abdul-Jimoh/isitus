import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ claimed: false, posts: [] as string[], watched: [] as string[], failRead: false }));

vi.mock('@forge/api', () => ({
  route: (s: TemplateStringsArray, ...v: unknown[]) => String.raw({ raw: s }, ...v),
  default: {
    asApp: () => ({
      requestJira: async (_path: string, init: { method?: string; body?: string }) => {
        if (init.method === 'POST') {
          state.posts.push(init.body!);
          return { ok: true, json: async () => ({ id: '1' }) };
        }
        return { ok: true, json: async () => ({ id: '10', key: 'ITO-1', fields: { issuetype: { name: 'Incident' }, created: '2026-12-20T10:00:00Z' } }) };
      },
    }),
  },
}));
vi.mock('../../src/jira/services', () => ({ findAffectedServicesField: async () => null, toServiceRefs: () => [] }));
vi.mock('../../src/sync/forge', () => ({ forgeFetch: vi.fn() }));
vi.mock('../../src/storage/repo', () => ({
  repo: {
    claimFirstComment: async () => (state.claimed ? false : (state.claimed = true)),
    getVerdict: async () => undefined,
    saveVerdict: async () => {},
    watchIncident: async (w: { issueId: string }) => void state.watched.push(w.issueId),
    listVendors: async () => {
      if (state.failRead) throw new Error('storage unavailable');
      return [];
    },
    listServices: async () => [],
  },
}));

const { checkIssue } = await import('../../src/incident/run');

beforeEach(() => {
  state.claimed = false;
  state.posts = [];
  state.watched = [];
  state.failRead = false;
});

describe('checkIssue', () => {
  it('posts one internal first comment, even when the same event arrives twice', async () => {
    const [a, b] = await Promise.all([checkIssue('10', 'first'), checkIssue('10', 'first')]);
    expect([a.kind, b.kind].sort()).toEqual(['already-handled', 'checked']);
    expect(state.posts).toHaveLength(1);
    expect(JSON.parse(state.posts[0]!).properties).toEqual([{ key: 'sd.public.comment', value: { internal: true } }]);
  });

  it('keeps the incident on the recheck list when the first check fails', async () => {
    state.failRead = true;
    await expect(checkIssue('10', 'first')).rejects.toThrow('storage unavailable');
    expect(state.watched).toEqual(['10']);
    expect(state.posts).toHaveLength(0);
  });
});
