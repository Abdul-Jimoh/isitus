import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CATALOGUE } from '../src/catalogue/vendors';
import { MOVED_PAGES } from '../src/domain/source';

// Forge rejects calls to undeclared domains at runtime, so every own-domain
// catalogue vendor must be listed in the manifest.
describe('manifest egress', () => {
  const manifest = readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8');
  it('declares the statuspage.io wildcard', () => {
    expect(manifest).toContain('address: "*.statuspage.io"');
  });
  it('declares every own-domain catalogue vendor', () => {
    for (const v of CATALOGUE) {
      if (v.source.kind === 'domain') expect(manifest).toContain(`address: ${v.source.domain}`);
    }
  });
  it('declares the new domain of every page that left Statuspage', () => {
    for (const domain of Object.values(MOVED_PAGES)) expect(manifest).toContain(`address: ${domain}`);
  });
});
