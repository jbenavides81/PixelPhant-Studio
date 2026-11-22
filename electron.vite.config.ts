import { defineConfig } from 'electron-vite';
import { resolve } from 'node:path';

// Paths are worked out from this file's folder, so building works whichever folder the command
// is started from.
const here = import.meta.dirname ?? process.cwd();
const path = (...parts: string[]) => resolve(here, ...parts);

export default defineConfig({
  main: {
    build: {
      outDir: path('out/main'),
      rollupOptions: { input: { index: path('src/main/index.ts') } },
    },
  },
  preload: {
    build: {
      outDir: path('out/preload'),
      // Sandboxed preload scripts must be a single CommonJS file.
      rollupOptions: {
        input: { index: path('src/preload/index.ts') },
        output: { format: 'cjs', entryFileNames: '[name].cjs' },
      },
    },
  },
  renderer: {
    root: path('src/renderer'),
    worker: { format: 'es' },
    build: {
      outDir: path('out/renderer'),
      rollupOptions: { input: { index: path('src/renderer/index.html') } },
    },
  },
});
