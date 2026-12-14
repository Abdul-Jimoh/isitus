import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { mergeIncidents } from '../../src/domain/snapshot';
import type { VendorIncident } from '../../src/domain/types';

const iso = fc
  .integer({ min: Date.UTC(2024, 0, 1), max: Date.UTC(2026, 11, 31) })
  .map((t) => new Date(t).toISOString());

const incident: fc.Arbitrary<VendorIncident> = fc.record({
  id: fc.constantFrom('a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'),
  name: fc.string({ maxLength: 20 }),
  status: fc.constantFrom('investigating', 'resolved'),
  impact: fc.constantFrom('none', 'minor', 'major', 'critical'),
  createdAt: iso,
  startedAt: iso,
  updatedAt: iso,
  resolvedAt: fc.option(iso, { nil: null }),
  url: fc.constant('https://example.test/i'),
  componentIds: fc.array(fc.string({ maxLength: 6 }), { maxLength: 4 }),
  updates: fc.array(fc.record({ status: fc.string({ maxLength: 8 }), body: fc.string({ maxLength: 900 }), createdAt: iso }), {
    maxLength: 6,
  }),
});

describe('mergeIncidents', () => {
  it('keeps one entry per incident, newest first, within the count and size caps', () => {
    fc.assert(
      fc.property(fc.array(incident), fc.array(incident), fc.integer({ min: 1, max: 8 }), (prev, fresh, cap) => {
        const out = mergeIncidents(mergeIncidents([], prev), fresh, cap, 4000);
        expect(new Set(out.map((i) => i.id)).size).toBe(out.length);
        expect(out.length).toBeLessThanOrEqual(cap);
        expect(JSON.stringify(out).length).toBeLessThanOrEqual(4000);
        for (let k = 1; k < out.length; k++) expect(out[k - 1]!.startedAt >= out[k]!.startedAt).toBe(true);
        for (const i of out) {
          expect(i.updates.length).toBeLessThanOrEqual(3);
          for (const u of i.updates) expect(u.body.length).toBeLessThanOrEqual(600);
        }
      }),
    );
  });

  it('takes the newer copy of an incident and never lets an older one overwrite it', () => {
    const base: VendorIncident = {
      id: 'x', name: 'Old', status: 'investigating', impact: 'minor', createdAt: '2026-12-01T00:00:00Z',
      startedAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T01:00:00Z', resolvedAt: null,
      url: 'u', componentIds: [], updates: [],
    };
    const newer = { ...base, name: 'New', status: 'resolved', updatedAt: '2026-12-01T05:00:00Z' };
    expect(mergeIncidents([base], [newer])[0]!.name).toBe('New');
    expect(mergeIncidents(mergeIncidents([], [newer]), [base])[0]!.name).toBe('New');
  });

  it('keeps incidents the vendor no longer lists', () => {
    const a: VendorIncident = {
      id: 'old', name: 'Old', status: 'resolved', impact: 'major', createdAt: '2025-01-01T00:00:00Z',
      startedAt: '2025-01-01T00:00:00Z', updatedAt: '2025-01-01T00:00:00Z', resolvedAt: '2025-01-01T02:00:00Z',
      url: 'u', componentIds: [], updates: [],
    };
    expect(mergeIncidents([a], []).map((i) => i.id)).toEqual(['old']);
  });
});
