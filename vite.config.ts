import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// One bundle for every Custom UI module; main.tsx picks the screen from the module key.
export default defineConfig({
  root: 'ui',
  base: './',
  plugins: [react()],
  build: { outDir: 'dist', emptyOutDir: true, sourcemap: false, chunkSizeWarningLimit: 600 },
});
