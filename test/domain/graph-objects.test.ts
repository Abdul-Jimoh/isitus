import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  buildComponentObjects,
  buildIncidentObject,
  changedObjects,
  contentHash,
  type GraphContext,
} from '../../src/domain/graph-objects';
import { leafComponents, parseIncidents, parseSummary } from '../../src/domain/statuspage';
import type { Vendor } from '../../src/domain/types';

const fixture = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8'));

const summary = parseSummary(fixture('github-summary.json'));
const incidents = parseIncidents(fixture('github-incidents.json'), 'https://www.githubstatus.com');
const vendor: Vendor = {
  id: 'sp-kctbh9vrtdwd',
  name: 'GitHub',
  statusPageUrl: 'https://www.githubstatus.com',
  source: { kind: 'statuspage', pageId: 'kctbh9vrtdwd' },
  catalogueId: 'github',
  addedAt: '2026-12-13T10:00:00.000Z',
};
const withComponents = incidents.find((i) => i.componentIds.length > 0)!;
const mappedComponent = withComponents.componentIds[0]!;

const ctx = (over: Partial<GraphContext> = {}): GraphContext => ({
  vendor,
  summary,
  mapping: { [mappedComponent]: ['svc-1'] },
  services: [{ id: 'svc-1', name: 'Build pipeline', ownerTeam: 'Platform team', jsmServiceId: null }],
  now: '2026-12-14T12:00:00.000Z',
  ...over,
});

describe('Teamwork Graph objects', () => {
  it('makes one software-service object per leaf component, with unique ids and schema 2.0', () => {
    const objs = buildComponentObjects(ctx());
    expect(objs).toHaveLength(leafComponents(summary.components).length);
    expect(new Set(objs.map((o) => o.id)).size).toBe(objs.length);
    for (const o of objs) {
      expect(o.schemaVersion).toBe('2.0');
      expect(o.displayName.startsWith('GitHub › ')).toBe(true);
    }
    const mapped = objs.find((o) => o.id.endsWith(`:${mappedComponent}`))!;
    expect(mapped.description).toContain('Build pipeline (owned by Platform team)');
  });

  it('writes incidents as web-page documents naming the affected components and your services', () => {
    const doc = buildIncidentObject(ctx(), withComponents);
    const attrs = doc['atlassian:document'] as { type: { category: string }; content: { text: string }; labels: string[] };
    expect(attrs.type.category).toBe('web-page');
    expect(doc.url).toBe(withComponents.url);
    expect(attrs.content.text).toContain('Your affected services: Build pipeline (owned by Platform team).');
    expect(attrs.content.text).toContain(withComponents.url);
    expect(attrs.labels).toContain(`impact-${withComponents.impact}`);
    for (const l of attrs.labels) expect(l).toMatch(/^[a-z0-9-]+$/);
  });

  it('says plainly when no mapped service is affected', () => {
    const doc = buildIncidentObject(ctx({ mapping: {} }), withComponents);
    expect((doc['atlassian:document'] as { content: { text: string } }).content.text).toContain(
      'None of your mapped services are affected.',
    );
  });

  it('hashes content only, so a later poll with nothing new sends nothing', () => {
    const first = buildComponentObjects(ctx());
    const later = buildComponentObjects(ctx({ now: '2026-12-14T12:05:00.000Z' }));
    const sent = Object.fromEntries(first.map((o) => [o.id, contentHash(o)]));
    expect(changedObjects(later, sent)).toEqual([]);
  });

  it('resends exactly the component whose mapping changed', () => {
    const before = buildComponentObjects(ctx());
    const sent = Object.fromEntries(before.map((o) => [o.id, contentHash(o)]));
    const after = buildComponentObjects(ctx({ mapping: {} }));
    expect(changedObjects(after, sent).map((o) => o.id)).toEqual([`isitus:component:${vendor.id}:${mappedComponent}`]);
  });
});
