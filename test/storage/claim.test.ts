import { describe, expect, it } from 'vitest';
import { claimOnce, type ClaimStore } from '../../src/storage/claim';

function fakeStore(failWrites = false): ClaimStore & { data: Map<string, unknown> } {
  const data = new Map<string, unknown>();
  return {
    data,
    async set(key, value) {
      if (failWrites) throw new Error('storage unavailable');
      if (data.has(key)) throw new Error('key exists');
      data.set(key, value);
    },
    async get(key) {
      return data.get(key);
    },
  };
}

describe('claimOnce', () => {
  it('lets only the first of two overlapping callers through', async () => {
    const s = fakeStore();
    const results = await Promise.all([claimOnce(s, 'posted:1', 'a'), claimOnce(s, 'posted:1', 'b')]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await claimOnce(s, 'posted:1', 'c')).toBe(false);
  });

  it('rethrows a write failure that left no claim behind', async () => {
    await expect(claimOnce(fakeStore(true), 'posted:1', 'a')).rejects.toThrow('storage unavailable');
  });
});
