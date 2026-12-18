import { defineConfig } from 'vitest/config';

// Tests live under test/ at the repo root; vite.config.ts is only for the Custom UI bundle.
export default defineConfig({ test: { root: '.', include: ['test/**/*.test.ts'] } });
