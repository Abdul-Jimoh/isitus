import { describe, expect, it } from 'vitest';
import { dailyStrip, recordStart } from '../../src/domain/strip';
import type { VendorIncident } from '../../src/domain/types';

const now = new Date('2026-12-18T12:00:00Z');
const inc = (id: string, impact: VendorIncident['impact'], startedAt: string, resolvedAt: string | null): VendorIncident => ({
  id, name: `Incident ${id}`, status: resolvedAt ? 'resolved' : 'investigating', impact,
  createdAt: startedAt, startedAt, updatedAt: startedAt, resolvedAt, url: `https://s/${id}`, componentIds: [], updates: [],
});

describe('dailyStrip', () => {
  it('marks each UTC day with the worst incident open that day', () => {
    const strip = dailyStrip(
      [
        inc('a', 'minor', '2026-12-16T23:00:00Z', '2026-12-17T01:00:00Z'),
        inc('b', 'major', '2026-12-17T10:00:00Z', '2026-12-17T11:00:00Z'),
        inc('c', 'none', '2026-12-15T10:00:00Z', '2026-12-15T11:00:00Z'),
        inc('d', 'critical', '2026-12-18T09:00:00Z', null),
      ],
      5,
      now,
      null,
    );
    expect(strip.map((d) => [d.day, d.level, d.count])).toEqual([
      ['2026-12-14', 'ok', 0],
      ['2026-12-15', 'ok', 0],
      ['2026-12-16', 'minor', 1],
      ['2026-12-17', 'major', 2],
      ['2026-12-18', 'critical', 1],
    ]);
    expect(strip[3]!.incidents).toEqual(['Incident b', 'Incident a']);
  });

  it('shows days before the stored history as no record, and clips old incidents', () => {
    const gap = dailyStrip([inc('a', 'minor', '2026-12-16T09:00:00Z', '2026-12-16T10:00:00Z')], 5, now, '2026-12-16T08:00:00Z');
    expect(gap.map((d) => d.level)).toEqual(['no-record', 'no-record', 'minor', 'ok', 'ok']);
    const long = dailyStrip([inc('b', 'minor', '2026-11-01T00:00:00Z', '2026-12-15T06:00:00Z')], 5, now, null);
    expect(long.map((d) => d.level)).toEqual(['minor', 'minor', 'ok', 'ok', 'ok']);
  });
});

describe('recordStart', () => {
  it('is the oldest kept incident only when the store dropped older ones', () => {
    const list = [inc('a', 'minor', '2026-12-10T00:00:00Z', null), inc('b', 'minor', '2026-12-01T00:00:00Z', null)];
    expect(recordStart(list, true)).toBe('2026-12-01T00:00:00Z');
    expect(recordStart(list, false)).toBeNull();
    expect(recordStart([], true)).toBeNull();
  });
});
