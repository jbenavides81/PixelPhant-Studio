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
    // Trial mode's window is cross-origin isolated too, as the built app (src/main/network.ts).
    server: { headers: { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp', 'Cross-Origin-Resource-Policy': 'same-origin' } },
    resolve: {
      alias: {
        // Speech to text (stop 3f) runs on the processor only, so Transformers.js gets ONNX
        // Runtime's processor-only build instead of the graphics-card one (half the size).
        'onnxruntime-web/webgpu': path('node_modules/onnxruntime-web/dist/ort.wasm.bundle.min.mjs'),
        'ort-runtime': path('node_modules/onnxruntime-web/dist'),
      },
    },
    // Trial mode's development server prepares the speech library before the window opens. It's
    // only imported by the speech worker, so the server otherwise finds it the first time captions
    // are made from speech, and reloads the window to use it, losing what was on screen
    // (docs/Plan_ReloadRecovery.md). ONNX Runtime's files are only ever loaded by address (`?url`),
    // so they're left as they are: preparing them made the server reload the window too.
    optimizeDeps: { include: ['@huggingface/transformers'], exclude: ['ort-runtime'] },
    worker: { format: 'es' },
    build: {
      outDir: path('out/renderer'),
      rollupOptions: { input: { index: path('src/renderer/index.html') } },
    },
  },
});
