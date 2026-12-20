import { describe, expect, it } from 'vitest';
import { coverageGrid } from '../../src/domain/coverage';
import type { Service, VendorComponent } from '../../src/domain/types';

const svc = (id: string, name: string): Service => ({ id, name, ownerTeam: null, jsmServiceId: null });
const comp = (id: string, name: string, status: VendorComponent['status'] = 'operational'): VendorComponent => ({
  id,
  name,
  status,
  groupId: null,
  isGroup: false,
  position: 0,
});

describe('coverageGrid', () => {
  it('lists mapped leaf components per service and vendor, with incidents that hit them', () => {
    const g = coverageGrid(
      [svc('s1', 'SMS alerts'), svc('s2', 'Search'), svc('s3', 'Checkout')],
      [
        {
          id: 'twilio',
          name: 'Twilio',
          mapping: { c1: ['s1'], c2: ['s1', 's3'] },
          components: [comp('c1', 'SMS', 'degraded_performance'), comp('c2', 'Verify'), comp('c3', 'Voice')],
          activeIncidents: [
            { name: 'SMS delays', url: 'https://s/1', impact: 'minor', componentIds: ['c1'] },
            { name: 'Our status page has moved', url: 'https://s/2', impact: 'none', componentIds: [] },
          ],
        },
        { id: 'cf', name: 'Cloudflare', mapping: {}, components: [comp('k1', 'CDN')], activeIncidents: [] },
      ],
    );
    expect(g.vendors.map((v) => v.id)).toEqual(['cf', 'twilio']);
    expect(g.covered).toBe(2);
    expect(g.rows.map((r) => r.service.name)).toEqual(['Checkout', 'SMS alerts', 'Search']);
    const sms = g.rows.find((r) => r.service.id === 's1')!;
    expect(sms.cells.twilio).toEqual({
      components: [
        { name: 'SMS', status: 'degraded_performance' },
        { name: 'Verify', status: 'operational' },
      ],
      incidents: [{ name: 'SMS delays', url: 'https://s/1' }],
    });
    expect(g.rows.find((r) => r.service.id === 's3')!.cells.twilio!.incidents).toEqual([]);
    expect(g.rows.find((r) => r.service.id === 's2')!.vendorCount).toBe(0);
  });
});
