import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseIncidents } from '../../src/domain/statuspage';
import type { Vendor } from '../../src/domain/types';
import { replayVendor, summarizeReplay } from '../../src/replay/replay';

const fixture = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8'));

const VENDORS: { file: string; name: string; url: string; capturedAt: string }[] = [
  { file: 'github-incidents.json', name: 'GitHub', url: 'https://www.githubstatus.com', capturedAt: '2026-12-13T12:00:00Z' },
  { file: 'openai-incidents.json', name: 'OpenAI', url: 'https://status.openai.com', capturedAt: '2026-12-13T12:00:00Z' },
  { file: 'twilio-incidents.json', name: 'Twilio', url: 'https://status.twilio.com', capturedAt: '2026-12-14T23:00:00Z' },
  { file: 'cloudflare-incidents.json', name: 'Cloudflare', url: 'https://www.cloudflarestatus.com', capturedAt: '2026-12-14T23:00:00Z' },
  { file: 'vercel-incidents.json', name: 'Vercel', url: 'https://www.vercel-status.com', capturedAt: '2026-12-14T23:00:00Z' },
  { file: 'sentry-incidents.json', name: 'Sentry', url: 'https://status.sentry.io', capturedAt: '2026-12-14T23:00:00Z' },
  { file: 'jira-software-incidents.json', name: 'Jira', url: 'https://jira-software.status.atlassian.com', capturedAt: '2026-12-14T23:00:00Z' },
];

const RESULTS = new URL('../../replay/results.json', import.meta.url);

describe('replay on real vendor incident history', () => {
  const rows = VENDORS.map((v) => {
    const vendor: Vendor = {
      id: v.name.toLowerCase(),
      name: v.name,
      statusPageUrl: v.url,
      source: { kind: 'domain', domain: new URL(v.url).host },
      catalogueId: null,
      addedAt: v.capturedAt,
    };
    return replayVendor(vendor, parseIncidents(fixture(v.file), v.url), v.capturedAt);
  });
  const results = { generatedFrom: 'test/fixtures (see SOURCES.txt)', ...summarizeReplay(rows), vendors: rows };

  it('matches the committed results table (UPDATE_REPLAY=1 rewrites it)', () => {
    if (process.env.UPDATE_REPLAY === '1' || !existsSync(RESULTS)) {
      writeFileSync(RESULTS, `${JSON.stringify(results, null, 2)}\n`);
    }
    expect(JSON.parse(readFileSync(RESULTS, 'utf8'))).toEqual(JSON.parse(JSON.stringify(results)));
  });

  it('catches every alert raised while a vendor incident is active on the mapped component', () => {
    for (const r of rows) {
      for (const label of ['5 min after start', '10 min before the vendor post']) {
        expect(r.byOffset[label]!.falseNegative, `${r.vendor} ${label}`).toBe(0);
      }
    }
  });
});
