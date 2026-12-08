// BC6 style rules, enforced on every screen file:
// colours only from theme variables; Inter at weights 400 and 600; nothing smaller than 13px;
// no italics, all-caps, gradients or shadows. Colour values live only in src/shared/themes.ts (outside the scanned folder).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { screenFiles, STYLE_PROBLEM_KINDS, styleProblems, type StyleRules } from '../../src/kit/styleGuard';

// The rules themselves are the BC6 app kit's (src/kit/styleGuard.ts).
const ROOT = path.resolve(import.meta.dirname, '../..');
const SCAN = path.join(ROOT, 'src/renderer/src');
const RULES: StyleRules = {
  standardPx: 14, // the smallest text size setting (BC6 "Small")
  // The slanted caption fonts (stop 3d) draw the owner's caption text inside the video frame, like
  // the title palette: only that one file's list of them is left alone.
  italicsAllowed: (file) => file.endsWith(path.join('media', 'captionFonts.ts')),
};
const problems = (file: string) => styleProblems(file, RULES);

describe('style rules', () => {
  const all = screenFiles(SCAN);

  it('finds the screen files', () => {
    expect(all.length).toBeGreaterThan(5);
  });

  for (const file of all) {
    it(path.relative(ROOT, file).replace(/\\/g, '/'), () => {
      expect(problems(file)).toEqual([]);
    });
  }

  it('catches each kind of problem (the guard itself works)', () => {
    const found = problems(path.join(ROOT, 'tests/unit/style-guard.sample.css.txt')).join('\n');
    for (const kind of STYLE_PROBLEM_KINDS) {
      expect(found).toContain(kind);
    }
  });
});

describe('fitting small screens', () => {
  it('a dialog taller than the window scrolls, so its buttons can always be reached (found on GitHub\'s 1024 by 768 screen)', () => {
    const css = readFileSync(path.join(SCAN, 'styles.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const dialog = /\.pp-dialog \{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(dialog).toMatch(/max-height: calc\(100vh - 2rem\);/);
    expect(dialog).toMatch(/overflow-y: auto;/);
  });
});
