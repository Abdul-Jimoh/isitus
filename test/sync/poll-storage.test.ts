import { describe, expect, it } from 'vitest';
import { pollResultsForStorage, type PollReport, type VendorPollResult } from '../../src/sync/poll';
import { writeIfChanged } from '../../src/storage/write-if-changed';

const v = (vendorId: string): VendorPollResult => ({ vendorId, ok: true, error: null, incidents: 3, sent: 0, rejected: 0, removed: 0 });

describe('pollResultsForStorage', () => {
  it('does not rewrite when only the times and the vendor order differ', async () => {
    const first: PollReport = { startedAt: '2026-12-17T10:00:00Z', finishedAt: '2026-12-17T10:00:04Z', graphConnected: true, vendors: [v('twilio'), v('github')] };
    const second: PollReport = { startedAt: '2026-12-17T10:05:00Z', finishedAt: '2026-12-17T10:05:03Z', graphConnected: true, vendors: [v('github'), v('twilio')] };
    let stored: PollReport | undefined;
    const write = async (x: PollReport) => { stored = x; };
    expect(await writeIfChanged(async () => stored, write, pollResultsForStorage(first))).toBe(true);
    expect(await writeIfChanged(async () => stored, write, pollResultsForStorage(second))).toBe(false);
    expect(await writeIfChanged(async () => stored, write, pollResultsForStorage({ ...second, vendors: [v('github'), { ...v('twilio'), ok: false, error: 'HTTP 503' }] }))).toBe(true);
  });
});
