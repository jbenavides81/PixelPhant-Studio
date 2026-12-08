import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';
import { LEVELS, luma, TARGETS, targetAt, vectorAt } from '../../src/shared/scopes';
import { blockedRequests, closeApp, expectSpeed, FIXTURES, hashes, importFiles, launch, newProject } from './helpers';

// Stop 3c: scopes (docs/Plan_Phase3.md, section 2.3): the waveform, vectorscope and histogram of
// the timeline's frame, read from the scope canvases in the app: a grey ramp and colour bars give
// the expected shapes and positions; they follow colour changes, undo and Before and after; and
// playing 4K with the Scopes tab open drops no frames.

const fx = (name: string) => path.join(FIXTURES, name);
const key = (win: Page, k: string) => win.keyboard.press(k);
const row = (win: Page, id: string) => win.getByTestId('timeline').locator(`[data-track="${id}"]`);
const clipIn = (win: Page, track: string, name: string) => row(win, track).locator(`[data-testid="clip"][data-name="${name}"]`);
const mediaRow = (win: Page, name: string) => win.getByTestId('media-list').locator(`[data-name="${name}"]`);

async function dropOn(win: Page, name: string, frame: number, track: string) {
  await win.getByRole('tab', { name: /Project media/ }).click();
  const zoom = Number(await win.getByTestId('timeline').getAttribute('data-zoom'));
  await row(win, track).scrollIntoViewIfNeeded();
  const r = (await row(win, track).boundingBox())!;
  const t = (await win.getByTestId('timeline').boundingBox())!;
  await mediaRow(win, name).locator('.pp-media-main').dragTo(win.getByTestId('timeline'), { targetPosition: { x: Math.max(1, frame * zoom), y: r.y - t.y + r.height / 2 } });
  await expect(row(win, track).locator(`[data-testid="clip"][data-name="${name}"][data-at="${frame}"]`)).toHaveCount(1);
}

async function goToFrame(win: Page, frame: number) {
  await win.getByTestId('show-timeline').click();
  await win.getByLabel('Position').fill(String(frame));
  await expect(win.getByTestId('timeline-screen')).toHaveAttribute('data-frame', String(frame));
}

interface Read {
  /** For each column asked for, the brightness levels lit in the waveform (0 to 255). */
  wave: number[][];
  /** The vectorscope's pixels at the points asked for (the brightest within 2 pixels). */
  vector: number[][];
  /** For each histogram column asked for, how tall red, green and blue are, as part of the full height. */
  hist: number[][];
  updates: number;
}

/** What the scope canvases show, once they've stopped changing. */
async function scopes(win: Page, ask: { wave?: number[]; vector?: [number, number][]; hist?: number[] }): Promise<Read> {
  await expect(win.getByTestId('timeline-screen')).toHaveAttribute('data-rate', '0');
  const read = () =>
    win.evaluate((a) => {
      const data = (id: string) => {
        const c = document.querySelector<HTMLCanvasElement>(`[data-testid="${id}"]`)!;
        return { w: c.width, h: c.height, d: c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data };
      };
      const w = data('scope-waveform');
      const v = data('scope-vectorscope');
      const h = data('scope-histogram');
      const wave = (a.wave ?? []).map((fx) => {
        const x = Math.min(w.w - 1, Math.floor(fx * w.w));
        const lit: number[] = [];
        for (let y = 0; y < w.h; y++) if (w.d[(y * w.w + x) * 4 + 1] > 150) lit.push(w.h - 1 - y);
        return lit;
      });
      const vector = (a.vector ?? []).map(([px, py]) => {
        let best = [0, 0, 0];
        for (let dy = -2; dy <= 2; dy++)
          for (let dx = -2; dx <= 2; dx++) {
            const i = ((Math.round(py) + dy) * v.w + Math.round(px) + dx) * 4;
            const p = [v.d[i], v.d[i + 1], v.d[i + 2]];
            if (p[0] + p[1] + p[2] > best[0] + best[1] + best[2]) best = p;
          }
        return best;
      });
      const hist = (a.hist ?? []).map((x) =>
        [0, 1, 2].map((k) => {
          let n = 0;
          for (let y = 0; y < h.h; y++) if (h.d[(y * h.w + x) * 4 + k] > 100) n++;
          return Math.round((n / h.h) * 100) / 100;
        }),
      );
      return { wave, vector, hist, updates: Number(document.querySelector('[data-testid="scopes"]')!.getAttribute('data-updates')) };
    }, ask);
  let last = '';
  for (let i = 0; i < 60; i++) {
    await win.waitForTimeout(60);
    const now = await read();
    const s = JSON.stringify({ ...now, updates: 0 });
    if (s === last && now.updates > 0) return now;
    last = s;
  }
  return read();
}

/** Brightness levels lit, within `by` of `level` and nowhere else. */
const onlyNear = (lit: number[], level: number, by = 3) => lit.length > 0 && lit.every((l) => Math.abs(l - level) <= by);

const BARS = [
  [191, 191, 191],
  [191, 191, 0],
  [0, 191, 191],
  [0, 191, 0],
  [191, 0, 191],
  [191, 0, 0],
  [0, 0, 191],
];

test('scopes: a grey ramp and colour bars give the right shapes; they follow colour, undo and Before and after', async ({}, info) => {
  test.setTimeout(240_000);
  const before = hashes(FIXTURES);
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  await importFiles(app, win, ['u-ramp.png', 't-bars.png', 'k-red.png'].map(fx));
  await expect(win.getByTestId('media-count')).toHaveText('3 files', { timeout: 30_000 });
  await dropOn(win, 'u-ramp.png', 0, 'v1');
  await dropOn(win, 't-bars.png', 150, 'v1');
  await dropOn(win, 'k-red.png', 300, 'v1');

  await win.getByTestId('tab-scopes').click();
  await expect(win.getByTestId('scopes')).toBeVisible();

  // The grey ramp: the waveform is a straight line from bottom left to top right; the vectorscope only its middle; the histogram flat.
  await goToFrame(win, 30);
  const cols = [0.05, 0.25, 0.5, 0.75, 0.95];
  const ramp = await scopes(win, { wave: cols, vector: [[LEVELS / 2, LEVELS / 2], [vectorAt(...targetAt([1, 0, 0], 0.75), LEVELS)[0], vectorAt(...targetAt([1, 0, 0], 0.75), LEVELS)[1]]], hist: [20, 128, 230] });
  console.log(`ramp: waveform ${JSON.stringify(ramp.wave.map((l) => [Math.min(...l), Math.max(...l)]))}, histogram ${JSON.stringify(ramp.hist)}`);
  cols.forEach((c, i) => expect(onlyNear(ramp.wave[i], c * 255, 4), `column ${c}: ${ramp.wave[i]}`).toBe(true));
  expect(Math.min(...ramp.vector[0])).toBeGreaterThan(150);
  expect(ramp.vector[1]).toEqual([0, 0, 0]);
  // Every level is used about as much, so the three columns are about the same height, red, green and blue together.
  for (const h of ramp.hist) {
    expect(h[0]).toBeGreaterThan(0.4);
    expect(h[0]).toBe(h[1]);
    expect(h[1]).toBe(h[2]);
  }

  // Colour bars: seven steps in the waveform, a point on each square, and the histogram at 0 and 191 only.
  await goToFrame(win, 180);
  const centres = BARS.map((_, i) => (i + 0.5) / 7);
  const squares = TARGETS.map((t) => vectorAt(...targetAt(t.rgb, 0.75), LEVELS));
  const bars = await scopes(win, { wave: centres, vector: [...squares, [LEVELS / 2, LEVELS / 2]], hist: [0, 100, 191, 250] });
  console.log(`bars: waveform ${JSON.stringify(bars.wave.map((l) => [Math.min(...l), Math.max(...l)]))}, vectorscope ${JSON.stringify(bars.vector)}, histogram ${JSON.stringify(bars.hist)}`);
  BARS.forEach(([r, g, b], i) => expect(onlyNear(bars.wave[i], luma(r, g, b)), `bar ${i}: ${bars.wave[i]}`).toBe(true));
  TARGETS.forEach((t, i) => {
    const p = bars.vector[i];
    // Bright, in the target's own colour: its channels on where the colour has them, off where it hasn't.
    expect(Math.max(...p), t.name).toBeGreaterThan(150);
    t.rgb.forEach((on, k) => (on ? expect(p[k], `${t.name} ${k}`).toBeGreaterThan(150) : expect(p[k], `${t.name} ${k}`).toBeLessThan(60)));
  });
  expect(Math.min(...bars.vector[6])).toBeGreaterThan(150);
  for (const k of [0, 1, 2]) expect(bars.hist[2][k]).toBeGreaterThan(0.95);
  for (const k of [0, 1, 2]) expect(bars.hist[0][k]).toBeGreaterThan(0.6);
  expect(bars.hist[1]).toEqual([0, 0, 0]);
  expect(bars.hist[3]).toEqual([0, 0, 0]);

  // One colour, 200, 40, 40: red at 200, green and blue together at 40.
  await goToFrame(win, 330);
  const red = await scopes(win, { wave: [0.5], hist: [40, 200] });
  expect(onlyNear(red.wave[0], luma(200, 40, 40))).toBe(true);
  expect(red.hist).toEqual([
    [0, 1, 1],
    [1, 0, 0],
  ]);

  // Black and white: the scopes change with the colour, and Ctrl+Z puts them back.
  await win.getByTestId('tab-clip').click();
  await clipIn(win, 'v1', 'k-red.png').click({ position: { x: 60, y: 30 } });
  await win.getByTestId('colour-look-black-and-white').click();
  await win.getByTestId('tab-scopes').click();
  const grey = await scopes(win, { wave: [0.5], hist: [200] });
  expect(grey.hist[0]).toEqual([0, 0, 0]);
  const greyLevel = grey.wave[0];
  expect(greyLevel.length).toBeGreaterThan(0);
  // With the Scopes tab showing, undo changes them straight away.
  const updates = grey.updates;
  await win.getByTestId('timeline-screen').click();
  await key(win, 'Control+z');
  const back = await scopes(win, { hist: [40, 200] });
  expect(back.updates).toBeGreaterThan(updates);
  expect(back.hist).toEqual([
    [0, 1, 1],
    [1, 0, 0],
  ]);
  await key(win, 'Control+y');
  expect((await scopes(win, { hist: [200] })).hist[0]).toEqual([0, 0, 0]);

  // Before and after: the scopes show the finished picture, not the "before" half.
  await win.getByTestId('compare').click();
  await expect(win.getByTestId('compare-line')).toBeVisible();
  const split = await scopes(win, { hist: [200] });
  expect(split.hist[0]).toEqual([0, 0, 0]);
  await win.getByTestId('compare').click();

  // Showing a file from Project media: the scopes say they show the timeline.
  await win.getByRole('tab', { name: /Project media/ }).click();
  await mediaRow(win, 'k-red.png').locator('.pp-media-main').click();
  await win.getByTestId('tab-scopes').click();
  await expect(win.getByTestId('scopes-file-note')).toBeVisible();
  await win.getByTestId('show-timeline').click();
  await expect(win.getByTestId('scopes-file-note')).toHaveCount(0);

  expect(await blockedRequests(app)).toEqual([]);
  await closeApp(app);
  expect(hashes(FIXTURES)).toEqual(before);
});

test('scopes: playing 4K with the Scopes tab open drops no more frames than with it closed', async ({}, info) => {
  test.setTimeout(240_000);
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  await importFiles(app, win, [fx('d-4k30.mp4')]);
  await expect(win.getByTestId('media-count')).toHaveText('1 file', { timeout: 30_000 });
  // The 4K test video is 3 seconds long: three of it, one after another.
  for (const at of [0, 90, 180]) await dropOn(win, 'd-4k30.mp4', at, 'v1');
  await expect(row(win, 'v1').locator('[data-testid="clip"]')).toHaveCount(3);
  const play = async (seconds: number) => {
    await win.getByTestId('preview-name').click();
    await key(win, 'Home');
    await expect(win.getByTestId('timeline-screen')).toHaveAttribute('data-frame', '0');
    const from = Number(await win.getByTestId('scopes').getAttribute('data-updates').catch(() => '0'));
    await key(win, 'Space');
    await expect(win.getByTestId('timeline-screen')).toHaveAttribute('data-rate', '1');
    await win.waitForTimeout(seconds * 1000);
    const screen = win.getByTestId('timeline-screen');
    const shown = Number(await screen.getAttribute('data-shown'));
    const dropped = Number(await screen.getAttribute('data-dropped'));
    const to = Number(await win.getByTestId('scopes').getAttribute('data-updates'));
    await key(win, 'k');
    await expect(screen).toHaveAttribute('data-rate', '0');
    return { shown, dropped, updates: to - from };
  };
  // Without the scopes and with them, in turn, three times each: this PC drops the odd frame now
  // and then without them too, so the two are compared, like with like.
  const off = { shown: 0, dropped: 0 };
  const on = { shown: 0, dropped: 0, updates: 0 };
  for (let k = 0; k < 3; k++) {
    await win.getByRole('tab', { name: /Project media/ }).click();
    const a = await play(8);
    await win.getByTestId('tab-scopes').click();
    const b = await play(8);
    console.log(`4K30, play ${k + 1}: without scopes ${a.shown} shown, ${a.dropped} dropped; with scopes ${b.shown} shown, ${b.dropped} dropped, scopes updated ${b.updates} times (${(b.updates / 8).toFixed(1)} a second)`);
    off.shown += a.shown;
    off.dropped += a.dropped;
    on.shown += b.shown;
    on.dropped += b.dropped;
    on.updates += b.updates;
    expect(b.updates).toBeGreaterThan(80);
  }
  console.log(`4K30 in all: without scopes ${off.shown} shown, ${off.dropped} dropped; with scopes ${on.shown} shown, ${on.dropped} dropped`);
  expect(on.shown).toBeGreaterThan(0);
  expectSpeed('4K30 with the scopes open', () => {
    expect(on.shown).toBeGreaterThan(600);
    expect(on.dropped).toBeLessThanOrEqual(off.dropped + 2);
    expect(on.dropped / (on.shown + on.dropped)).toBeLessThan(0.01);
  });
  expect(await blockedRequests(app)).toEqual([]);
  await closeApp(app);
});
