// The files that ship with the app: notices, icon and the installer settings.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PATHS } from '../../src/renderer/src/components/iconPaths';
// @ts-expect-error: a plain JavaScript build script, without types.
import { noticesText, SHIPPED } from '../../scripts/make-notices.mjs';

const ROOT = path.resolve(import.meta.dirname, '../..');

/**
 * Packages a shipped package names, whose code never reaches the app. Transformers.js's Node.js
 * parts: the app uses its browser build. ONNX Runtime Web's own building blocks: the app uses its
 * ready-made single file (electron.vite.config.ts), which carries what it needs.
 */
const NOT_SHIPPED: Record<string, string[]> = {
  '@huggingface/transformers': ['sharp', 'onnxruntime-node'],
  'onnxruntime-web': ['flatbuffers', 'guid-typescript', 'long', 'platform', 'protobufjs'],
};
const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

describe('third-party notices', () => {
  it('THIRD-PARTY-NOTICES.md is up to date (run "npm run notices" if not)', () => {
    expect(readFileSync(path.join(ROOT, 'THIRD-PARTY-NOTICES.md'), 'utf8').replace(/\r\n/g, '\n')).toBe(noticesText(ROOT));
  });

  it("lists Mediabunny's MPL-2.0 licence, and no GPL or AGPL package ships", () => {
    const text = noticesText(ROOT);
    expect(text).toContain('## mediabunny 1.66.2');
    expect(text).toContain('Licence: MPL-2.0');
    expect(text).not.toMatch(/Licence: A?GPL/);
  });

  it('lists every package that ships: what the app imports, and what those packages need', () => {
    // Every package named in the app's code (imports, and the font files the styles point at).
    const files = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? files(path.join(dir, d.name)) : [path.join(dir, d.name)]));
    const used = new Set<string>();
    for (const f of files(path.join(ROOT, 'src'))) {
      const text = readFileSync(f, 'utf8');
      for (const m of text.matchAll(/(?:from|import)\s*\(?\s*'([^'.][^']*)'/g)) {
        if (m[1].startsWith('node:')) continue;
        // electron.vite.config.ts names ONNX Runtime Web's folder this way, for its .wasm file.
        if (m[1].startsWith('ort-runtime/')) {
          used.add('onnxruntime-web');
          continue;
        }
        used.add(m[1].startsWith('@') ? m[1].split('/').slice(0, 2).join('/') : m[1].split('/')[0]);
      }
      for (const m of text.matchAll(/node_modules\/((?:@[^/]+\/)?[^/']+)/g)) used.add(m[1]);
    }
    // And what those packages need when they run.
    const all = new Set<string>();
    const visit = (name: string) => {
      if (all.has(name)) return;
      all.add(name);
      const deps = JSON.parse(readFileSync(path.join(ROOT, 'node_modules', name, 'package.json'), 'utf8')).dependencies ?? {};
      // @types packages are type descriptions for TypeScript, with no code: nothing of them ships.
      for (const d of Object.keys(deps)) if (name !== 'electron' && !d.startsWith('@types/') && !NOT_SHIPPED[name]?.includes(d)) visit(d);
    };
    for (const name of used) visit(name);
    expect([...used].sort()).toEqual(['@huggingface/transformers', 'electron', 'inter-ui', 'mediabunny', 'onnxruntime-web', 'react', 'react-dom', 'zod']);
    expect([...all].sort()).toEqual((SHIPPED as { name: string }[]).map((s) => s.name).sort());
  });
});

describe('what the speech packages bring with them, and leave behind (stop 3f)', () => {
  it("uses Transformers.js's browser build, which needs neither of its Node.js-only packages", () => {
    const web = readFileSync(path.join(ROOT, 'node_modules/@huggingface/transformers/dist/transformers.web.js'), 'utf8');
    expect(web).not.toMatch(/from\s*["'](sharp|onnxruntime-node)["']/);
    expect(JSON.parse(readFileSync(path.join(ROOT, 'node_modules/@huggingface/transformers/package.json'), 'utf8')).exports.default.default).toBe('./dist/transformers.web.js');
  });

  it("uses ONNX Runtime Web's ready-made processor-only file, which carries what it needs", () => {
    const config = readFileSync(path.join(ROOT, 'electron.vite.config.ts'), 'utf8');
    expect(config).toContain("'onnxruntime-web/webgpu': path('node_modules/onnxruntime-web/dist/ort.wasm.bundle.min.mjs')");
    const bundle = readFileSync(path.join(ROOT, 'node_modules/onnxruntime-web/dist/ort.wasm.bundle.min.mjs'), 'utf8');
    // No import of another package, written either way.
    expect(bundle).not.toMatch(/\bimport\s*[\w{}*\s,$]*?\bfrom\s*["'][^"'./]/);
    expect(bundle).not.toMatch(/\bimport\s*\(\s*["'][^"'./]/);
    expect(bundle).not.toMatch(/protobuf|flatbuffers/);
  });

  it('lists the speech model and its licence', () => {
    const text = noticesText(ROOT);
    expect(text).toContain('## Whisper base (onnx-community/whisper-base_timestamped, version 608c49e)');
    expect(text).toContain('Copyright (c) 2022 OpenAI');
    expect(text).toContain('## onnxruntime-web 1.31.1');
  });
});

describe('names and the installer', () => {
  it('uses the approved names, with no Ω in file names or IDs', () => {
    expect(pkg.name).toBe('pixelphant-studio');
    expect(pkg.productName).toBe('PixelPhantΩ Studio');
    const builder = readFileSync(path.join(ROOT, 'electron-builder.yml'), 'utf8');
    expect(builder).toContain('appId: com.bc6.pixelphant');
    expect(builder).toContain('artifactName: PixelPhant-Studio-Setup-${version}.${ext}');
    expect(builder).toContain('executableName: PixelPhant Studio');
  });

  it('ships no FFmpeg (Phase 0 plan, question 1)', () => {
    expect(JSON.stringify(pkg).toLowerCase()).not.toContain('ffmpeg');
    expect(readFileSync(path.join(ROOT, 'electron-builder.yml'), 'utf8').toLowerCase()).not.toContain('ffmpeg');
  });
});

describe('the icon', () => {
  it('build/icon.ico holds every Windows size, 16 to 256 px (run "npm run icons" if not)', () => {
    const ico = readFileSync(path.join(ROOT, 'build/icon.ico'));
    const count = ico.readUInt16LE(4);
    const sizes = Array.from({ length: count }, (_, i) => ico.readUInt8(6 + 16 * i) || 256);
    expect(sizes).toEqual([16, 20, 24, 32, 40, 48, 64, 96, 128, 256]);
    expect(existsSync(path.join(ROOT, 'build/icon.png'))).toBe(true);
  });

  it('the small mask has one slit, the full one three', () => {
    const slits = (shapes: { d: string }[]) => shapes.filter((s) => /^M[\d.]+ [\d.]+ V[\d.]+$/.test(s.d)).length;
    expect(slits(PATHS.logo)).toBe(3);
    expect(slits(PATHS.logoSmall)).toBe(1);
  });
});
