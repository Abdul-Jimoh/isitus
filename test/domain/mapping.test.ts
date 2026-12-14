import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { applyMapping, withoutService } from '../../src/domain/mapping';
import type { ComponentMapping } from '../../src/domain/types';

const comps = new Set(['a', 'b', 'c']);
const svcs = new Set(['s1', 's2', 's3']);

describe('applyMapping', () => {
  it('replaces, adds and clears', () => {
    let m = applyMapping({}, ['a', 'b'], ['s1'], 'replace', comps, svcs);
    expect(m).toEqual({ a: ['s1'], b: ['s1'] });
    m = applyMapping(m, ['a'], ['s2'], 'add', comps, svcs);
    expect(m).toEqual({ a: ['s1', 's2'], b: ['s1'] });
    m = applyMapping(m, ['a'], ['s3'], 'replace', comps, svcs);
    expect(m.a).toEqual(['s3']);
    m = applyMapping(m, ['a', 'b'], [], 'clear', comps, svcs);
    expect(m).toEqual({});
  });

  it('ignores unknown components and services', () => {
    expect(applyMapping({}, ['a', 'zz'], ['s1', 'nope'], 'replace', comps, svcs)).toEqual({ a: ['s1'] });
  });

  it('does not mutate its input', () => {
    const before = { a: ['s1'] };
    applyMapping(before, ['a'], [], 'clear', comps, svcs);
    expect(before).toEqual({ a: ['s1'] });
  });

  it('only ever holds valid, sorted, non-empty, duplicate-free entries', () => {
    const id = fc.constantFrom('a', 'b', 'c', 'x');
    const sv = fc.constantFrom('s1', 's2', 's3', 'bad');
    const op = fc.record({
      c: fc.array(id),
      s: fc.array(sv),
      mode: fc.constantFrom('replace' as const, 'add' as const, 'clear' as const),
    });
    fc.assert(
      fc.property(fc.array(op), (ops) => {
        const m = ops.reduce<ComponentMapping>((acc, o) => applyMapping(acc, o.c, o.s, o.mode, comps, svcs), {});
        for (const [k, v] of Object.entries(m)) {
          expect(comps.has(k)).toBe(true);
          expect(v.length).toBeGreaterThan(0);
          expect(new Set(v).size).toBe(v.length);
          expect([...v].sort()).toEqual(v);
          for (const s of v) expect(svcs.has(s)).toBe(true);
        }
      }),
    );
  });
});

describe('withoutService', () => {
  it('removes the service and drops components left empty', () => {
    expect(withoutService({ a: ['s1', 's2'], b: ['s1'] }, 's1')).toEqual({ a: ['s2'] });
  });
});

describe('applyMapping with stale stored ids', () => {
  it('never keeps a service id that no longer exists, whatever was stored before', () => {
    const anyIds = fc.array(fc.constantFrom('s1', 's2', 's3', 'gone1', 'gone2'), { maxLength: 5 });
    const stored = fc.dictionary(fc.constantFrom('a', 'b', 'c'), anyIds);
    fc.assert(
      fc.property(stored, fc.subarray(['a', 'b', 'c']), anyIds, fc.constantFrom('replace', 'add', 'clear'), (cur, cids, sids, mode) => {
        const next = applyMapping(cur as ComponentMapping, cids, sids, mode as 'replace' | 'add' | 'clear', comps, svcs);
        for (const id of cids) for (const s of next[id] ?? []) expect(svcs.has(s)).toBe(true);
      }),
    );
  });
});
