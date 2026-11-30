import { appendFileSync, cpSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { kitProblems, readManifest } from '../../src/kit/kitCheck';

// Stop 4c: the BC6 app kit (docs/Plan_Phase4.md section 5). src/kit/ is an exact copy of the kit,
// checked against its kit.json. A change goes into bc6-app-kit, then npm run kit:update.

const KIT = path.resolve(import.meta.dirname, '../../src/kit');

describe('the BC6 app kit', () => {
  it('src/kit/ is an exact copy of the kit named in its kit.json', () => {
    const manifest = readManifest(KIT);
    expect(manifest.name).toBe('bc6-app-kit');
    expect(manifest.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(Object.keys(manifest.files).length).toBeGreaterThan(5);
    expect(kitProblems(KIT)).toEqual([]);
  });

  it('a file changed by hand makes this fail, naming the file', () => {
    const copy = path.join(mkdtempSync(path.join(tmpdir(), 'pp-kit-')), 'kit');
    cpSync(KIT, copy, { recursive: true });
    appendFileSync(path.join(copy, 'themes.ts'), '\n// a quick fix\n');
    expect(kitProblems(copy)).toEqual([
      `kit${path.sep}themes.ts isn't the same as in kit ${readManifest(KIT).version}: it was changed by hand. Make the change in bc6-app-kit, then run npm run kit:update.`,
    ]);
  });
});
