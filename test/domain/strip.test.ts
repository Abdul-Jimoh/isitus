import { describe, expect, it } from 'vitest';
import { advanceRecord, dailyStrip, recordStart } from '../../src/domain/strip';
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
      '2026-12-01T00:00:00Z',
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
    const long = dailyStrip([inc('b', 'minor', '2026-11-01T00:00:00Z', '2026-12-15T06:00:00Z')], 5, now, '2026-10-01T00:00:00Z');
    expect(long.map((d) => d.level)).toEqual(['minor', 'minor', 'ok', 'ok', 'ok']);
  });
});

describe('advanceRecord', () => {
  const feed = [inc('a', 'minor', '2026-12-10T00:00:00Z', null), inc('b', 'minor', '2026-12-01T00:00:00Z', null)];
  const at = '2026-12-18T12:00:00.000Z';
  it('starts at the oldest incident the feed still lists', () => {
    expect(advanceRecord(undefined, feed, at)).toEqual({ from: '2026-12-01T00:00:00.000Z', through: at });
  });
  it('keeps the earlier start when the feed reaches back to the last poll', () => {
    const prev = { from: '2026-10-05T00:00:00.000Z', through: '2026-12-18T11:55:00.000Z' };
    expect(advanceRecord(prev, feed, at)).toEqual({ from: prev.from, through: at });
    expect(advanceRecord(prev, [], at)).toEqual({ from: prev.from, through: at });
  });
  it('starts again when incidents between the last poll and the feed may be missing', () => {
    const prev = { from: '2026-08-27T00:00:00.000Z', through: '2026-11-04T00:00:00.000Z' };
    expect(advanceRecord(prev, feed, at).from).toBe('2026-12-01T00:00:00.000Z');
  });
  it('claims nothing for a feed that was never seen with an incident', () => {
    expect(advanceRecord(undefined, [], at)).toEqual({ from: at, through: at });
  });
});

describe('recordStart', () => {
  const list = [inc('a', 'minor', '2026-12-10T00:00:00Z', null), inc('b', 'minor', '2026-12-01T00:00:00Z', null)];
  const span = { from: '2026-11-01T00:00:00.000Z', through: '2026-12-18T11:55:00.000Z' };
  it('moves to the oldest kept incident when the store dropped older ones', () => {
    expect(recordStart(span, list, true, 'now')).toBe('2026-12-01T00:00:00.000Z');
    expect(recordStart(span, list, false, 'now')).toBe(span.from);
  });
  it('claims nothing before the first poll', () => {
    expect(recordStart(undefined, list, false, 'now')).toBe('now');
  });
});
