import { describe, expect, it } from 'vitest';
import { replay, replayable, replayMoment, replaySetup, SAMPLE_SERVICE, type ReplayData } from '../../src/domain/replay';
import { parseIncidents, parseSummary } from '../../src/domain/statuspage';
import type { Vendor } from '../../src/domain/types';
import ghIncidents from '../fixtures/github-incidents.json';
import ghSummary from '../fixtures/github-summary.json';
import aiIncidents from '../fixtures/openai-incidents.json';
import aiSummary from '../fixtures/openai-summary.json';

const vendor = (name: string): Vendor => ({ id: name, name, statusPageUrl: 'https://example.com', source: { kind: 'domain', domain: 'example.com' }, catalogueId: null, addedAt: '' });
const data = (name: string, incidents: unknown, summary: unknown): ReplayData => ({
  vendor: vendor(name),
  components: parseSummary(summary).components,
  incidents: parseIncidents(incidents, 'https://example.com'),
  mapping: {},
  services: [],
});
const github = data('GitHub', ghIncidents, ghSummary);
const openai = data('OpenAI', aiIncidents, aiSummary);
const named = replayable(github.incidents).filter((i) => i.componentIds.length);

describe('replay', () => {
  it('offers only finished outages, newest first', () => {
    const list = replayable(github.incidents);
    expect(list.length).toBeGreaterThan(10);
    expect(list.every((i) => i.resolvedAt && i.impact !== 'none' && i.impact !== 'maintenance')).toBe(true);
    expect(list.map((i) => i.startedAt)).toEqual([...list].sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt)).map((i) => i.startedAt));
  });

  it('says likely upstream for every real GitHub outage that hits the component depended on, before and after it was posted', () => {
    expect(named.length).toBeGreaterThan(10);
    for (const i of named) {
      const setup = replaySetup(github, i, 'hit')!;
      for (const m of ['before-post', 'during'] as const) {
        const r = replay(github, setup, replayMoment(i, m));
        expect(r.verdict).toBe('likely-upstream');
        expect(r.findings.some((f) => f.incidentId === i.id && f.services[0]!.id === SAMPLE_SERVICE.id)).toBe(true);
      }
    }
  });

  it('never blames the replayed outage two hours after it ended, or for a component it did not hit', () => {
    for (const i of named) {
      const after = replay(github, replaySetup(github, i, 'hit')!, replayMoment(i, 'after'));
      expect(after.findings.some((f) => f.incidentId === i.id)).toBe(false);
      const other = replaySetup(github, i, 'other');
      if (!other) continue;
      const f = replay(github, other, replayMoment(i, 'during')).findings.find((x) => x.incidentId === i.id)!;
      expect(f.kind).toBe('other-component');
    }
  });

  it('treats an outage with no named components as vendor-wide, with no other component to choose', () => {
    const i = replayable(openai.incidents).find((x) => !x.componentIds.length)!;
    expect(replaySetup(openai, i, 'other')).toBeNull();
    const setup = replaySetup(openai, i, 'hit')!;
    expect(setup.component).toBeNull();
    expect(replay(openai, setup, replayMoment(i, 'during')).findings.find((f) => f.incidentId === i.id)!.kind).toBe('vendor-wide');
  });

  it('uses the saved mapping only when something is mapped to an existing service', () => {
    const i = named[0]!;
    expect(replaySetup(github, i, 'saved')).toBeNull();
    const svc = { id: 's1', name: 'Deploys', ownerTeam: null, jsmServiceId: null };
    const mapped: ReplayData = { ...github, mapping: { [i.componentIds[0]!]: ['s1'] }, services: [svc] };
    expect(replaySetup(mapped, i, 'saved')!.services).toEqual([svc]);
    expect(replaySetup({ ...mapped, services: [] }, i, 'saved')).toBeNull();
  });
});
