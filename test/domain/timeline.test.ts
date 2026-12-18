import { describe, expect, it } from 'vitest';
import { timelineLayout } from '../../src/domain/timeline';
import type { Finding } from '../../src/domain/match';

const alertAt = '2026-12-17T14:00:00Z';
const f = (id: string, startedAt: string, resolvedAt: string | null, kind: Finding['kind'] = 'service'): Finding => ({
  kind, vendorId: 'twilio', vendorName: 'Twilio', incidentId: id, incidentName: `Inc ${id}`, url: `https://s/${id}`,
  impact: 'minor', status: resolvedAt ? 'resolved' : 'investigating', startedAt, resolvedAt, minutesBeforeAlert: 0, componentNames: [], services: [],
});

describe('timelineLayout', () => {
  it('spans 30 minutes before to an hour after when incidents are close', () => {
    const t = timelineLayout([f('a', '2026-12-17T13:54:00Z', null)], alertAt, new Date('2026-12-17T16:00:00Z'));
    expect(t.start).toBe('2026-12-17T13:25:00.000Z');
    expect(t.end).toBe('2026-12-17T15:00:00.000Z');
    expect(t.alert).toBeCloseTo((35 / 95) * 100, 5);
    expect(t.windowLeft).toBeCloseTo((20 / 95) * 100, 5);
    expect(t.windowWidth).toBeCloseTo((60 / 95) * 100, 5);
    const bar = t.bars[0]!;
    expect(bar.left).toBeCloseTo((29 / 95) * 100, 5);
    expect(bar.left + bar.width).toBeCloseTo(100, 5);
    expect(bar.clippedEnd).toBe(true);
    expect(bar.clippedStart).toBe(false);
    expect(t.ticks.map((x) => x.label)).toEqual(['−35 min', 'alert', '+30 min', '+60 min']);
  });

  it('reaches back to early incidents, at most six hours, and marks clipping', () => {
    const t = timelineLayout(
      [f('old', '2026-12-17T02:00:00Z', '2026-12-17T13:50:00Z', 'other-component'), f('b', '2026-12-17T12:00:00Z', '2026-12-17T12:30:00Z')],
      alertAt,
      new Date('2026-12-17T16:00:00Z'),
    );
    expect(t.start).toBe('2026-12-17T08:00:00.000Z');
    expect(t.bars[0]).toMatchObject({ clippedStart: true, clippedEnd: false, left: 0, onService: false });
    expect(t.ticks.map((x) => x.label)).toEqual(['−6 h', '−3 h', 'alert', '+30 min', '+60 min']);
  });

  it('keeps very short incidents visible', () => {
    const t = timelineLayout([f('s', '2026-12-17T14:00:00Z', '2026-12-17T14:00:30Z')], alertAt, new Date('2026-12-17T16:00:00Z'));
    expect(t.bars[0]!.width).toBe(1.5);
  });
});
