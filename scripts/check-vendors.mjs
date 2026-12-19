// Checks that every catalogue vendor's polled feed is the one its public status page shows today.
// Run: npm run check:vendors   (needs network; exits 1 when a feed is frozen, moved or unreadable)
import { CATALOGUE } from '../src/catalogue/vendors.ts';
import { apiBase } from '../src/domain/source.ts';

async function json(url) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(12_000), headers: { Accept: 'application/json' } });
      if (res.ok) return { data: await res.json(), host: new URL(res.url).host };
    } catch {
      // Timeouts and dropped connections are common across 45 sites; try again.
    }
  }
  return null;
}
const newest = (r) => r.data.incidents.slice(0, 3).map((i) => i.id).join();

async function check(v) {
  const base = apiBase(v.source);
  const pub = `${v.statusPageUrl}/api/v2`;
  const [polled, shown] = await Promise.all([json(`${base}/incidents.json`), json(`${pub}/incidents.json`)]);
  if (!polled) return [v.name, 'FAIL', `cannot read ${base}`];
  if (!shown) return [v.name, 'note', `public page has no readable API: ${pub}`];
  if (newest(polled) !== newest(shown)) return [v.name, 'FAIL', `${base} does not match ${v.statusPageUrl}; the vendor may have moved`];
  if (shown.host !== new URL(pub).host) return [v.name, 'note', `public page now redirects to ${shown.host}`];
  return [v.name, 'ok', ''];
}

const queue = [...CATALOGUE];
const results = [];
await Promise.all(Array.from({ length: 10 }, async () => {
  for (let v = queue.shift(); v; v = queue.shift()) results.push(await check(v));
}));
for (const [name, state, why] of results.sort((a, b) => a[0].localeCompare(b[0]))) if (state !== 'ok') console.log(`${state}  ${name}: ${why}`);
const failed = results.filter((r) => r[1] === 'FAIL').length;
console.log(`${results.length} vendors checked, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
