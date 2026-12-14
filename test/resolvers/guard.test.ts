import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { adminOnly, hasAdminister, NOT_ADMIN } from '../../src/resolvers/guard';

const res = (ok: boolean, body: unknown) => ({ ok, json: async () => body });
const fail = () => ({ ok: false as const, error: 'failed' });

describe('admin guard', () => {
  it('reads ADMINISTER from the my-permissions response and denies anything unclear', async () => {
    expect(await hasAdminister(res(true, { permissions: { ADMINISTER: { havePermission: true } } }))).toBe(true);
    expect(await hasAdminister(res(true, { permissions: { ADMINISTER: { havePermission: false } } }))).toBe(false);
    expect(await hasAdminister(res(true, { permissions: {} }))).toBe(false);
    expect(await hasAdminister(res(true, null))).toBe(false);
    expect(await hasAdminister(res(false, { permissions: { ADMINISTER: { havePermission: true } } }))).toBe(false);
  });

  it('runs the handler only for admins, and denies when the check throws', async () => {
    let calls = 0;
    const handler = async () => {
      calls++;
      return { ok: true };
    };
    expect(await adminOnly(async () => true, fail, handler)({})).toEqual({ ok: true });
    expect(await adminOnly(async () => false, fail, handler)({})).toEqual({ ok: false, error: NOT_ADMIN });
    expect(await adminOnly(async () => Promise.reject(new Error('x')), fail, handler)({})).toEqual(fail());
    expect(calls).toBe(1);
  });

  it('registers every admin resolver through the guard', () => {
    const src = readFileSync(new URL('../../src/resolvers/admin.ts', import.meta.url), 'utf8');
    expect(src.match(/resolver\.define\(/g)).toHaveLength(1);
    expect(src).toContain('resolver.define(name, adminOnly(isJiraAdmin, fail, fn))');
    expect((src.match(/^define\('/gm) ?? []).length).toBeGreaterThan(10);
  });
});
