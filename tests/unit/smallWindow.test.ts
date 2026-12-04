// Small windows (docs/Plan_SmallScreens.md): the stylesheet and the code agree on what a small
// window is, and the app's first window size isn't one.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { SMALL_WINDOW_QUERY } from '../../src/renderer/src/smallWindow';

const css = readFileSync(path.resolve(import.meta.dirname, '../../src/renderer/src/styles.css'), 'utf8');

describe('small windows', () => {
  it('use the same query in the stylesheet as in the code, once', () => {
    const queries = [...css.matchAll(/@media ([^{]+)\{/g)].map((m) => m[1].trim());
    expect(queries.filter((q) => q === SMALL_WINDOW_QUERY)).toHaveLength(1);
  });

  it("don't include the app's first window size (1280 × 860: 1266 × 797 inside), and do include GitHub's 1024 × 768 screen", () => {
    const [width, height] = [...SMALL_WINDOW_QUERY.matchAll(/max-(?:width|height): (\d+)px/g)].map((m) => Number(m[1]));
    const small = (w: number, h: number) => w <= width || h <= height;
    expect(small(1266, 797)).toBe(false);
    expect(small(1010, 665)).toBe(true);
    // A maximized window on a 1366 × 768 laptop.
    expect(small(1366, 680)).toBe(true);
  });
});
