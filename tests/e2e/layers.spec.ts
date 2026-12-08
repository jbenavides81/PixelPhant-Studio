import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test';
import path from 'node:path';
import { answerDialogs, blockedRequests, closeApp, dragOntoTimeline, FIXTURES, expectSpeed, hashes, importFiles, launch, menu, newProject, tempDir } from './helpers';
import { readBack } from './readBack';

// Stop 2b: picture layers (docs/Plan_Phase2.md, section 2.2): position, size, crop, opacity and
// blend modes, in the preview and the export.

const fx = (name: string) => path.join(FIXTURES, name);
const key = (win: Page, k: string) => win.keyboard.press(k);

async function importAll(app: ElectronApplication, win: Page, names: string[]) {
  await importFiles(app, win, names.map(fx));
  await expect(win.getByTestId('media-count')).toHaveText(names.length === 1 ? '1 file' : `${names.length} files`, { timeout: 30_000 });
  for (const n of names) await expect(win.getByTestId('media-list').locator(`[data-name="${n}"]`)).toHaveAttribute('data-state', 'ready');
}

const row = (win: Page, id: string) => win.getByTestId('timeline').locator(`[data-track="${id}"]`);
const head = (win: Page, id: string) => win.locator(`[data-track-head="${id}"]`);
const clipIn = (win: Page, track: string, name: string) => row(win, track).locator(`[data-testid="clip"][data-name="${name}"]`);

async function dropOn(win: Page, name: string, frame: number, track: string) {
  await row(win, track).scrollIntoViewIfNeeded();
  const r = (await row(win, track).boundingBox())!;
  const t = (await win.getByTestId('timeline').boundingBox())!;
  await dragOntoTimeline(win, win.getByTestId('media-list').locator(`[data-name="${name}"]`).locator('.pp-media-main'), frame, r.y - t.y + r.height / 2);
}

async function addVideoTrack(win: Page) {
  await win.getByTestId('add-track').click();
  await win.getByTestId('track-menu').getByTestId('menu-add-video-track').click();
}

async function goToFrame(win: Page, frame: number) {
  await win.getByTestId('show-timeline').click();
  await win.getByLabel('Position').fill(String(frame));
  await expect(win.getByTestId('timeline-screen')).toHaveAttribute('data-frame', String(frame));
}

/** Types a value into a Clip tab field and leaves it (one undo step). */
async function setField(win: Page, id: string, value: number) {
  const f = win.getByTestId(id);
  await f.fill(String(value));
  await f.press('Tab');
}

/** The colours of the timeline's picture at canvas points, once it has stopped changing. */
async function pixels(win: Page, points: [number, number][]): Promise<number[][]> {
  await expect(win.getByTestId('timeline-screen')).toHaveAttribute('data-rate', '0');
  const read = () =>
    win.evaluate((pts) => {
      const c = document.querySelector<HTMLCanvasElement>('[data-testid="timeline-canvas"]')!;
      const g = c.getContext('2d')!;
      return pts.map(([x, y]) => [...g.getImageData(x, y, 1, 1).data.slice(0, 3)]);
    }, points);
  let last = '';
  for (let i = 0; i < 60; i++) {
    await win.waitForTimeout(50);
    const now = JSON.stringify(await read());
    if (now === last) return JSON.parse(now);
    last = now;
  }
  return JSON.parse(last);
}

const close = (a: number[], b: number[], within = 3) => a.every((v, i) => Math.abs(v - b[i]) <= within);
const show = (c: number[][]) => c.map((x) => `(${x.join(',')})`).join(' ');

async function mouseDrag(win: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await win.mouse.move(from.x, from.y);
  await win.mouse.down();
  await win.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 });
  await win.mouse.move(to.x, to.y, { steps: 6 });
  await win.mouse.up();
}

async function centre(l: Locator) {
  const b = (await l.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

const box = async (win: Page) => {
  const b = win.getByTestId('layer-box');
  return Promise.all(['data-x', 'data-y', 'data-width', 'data-height'].map(async (a) => Number(await b.getAttribute(a))));
};

/** a-1080p30.mp4 on Video 1 and i-still.png on Video 2, both from frame 0; the still selected, the Clip tab open. */
async function twoLayers(app: ElectronApplication, win: Page) {
  await newProject(win);
  await importAll(app, win, ['a-1080p30.mp4', 'i-still.png']);
  await dropOn(win, 'a-1080p30.mp4', 0, 'v1');
  await addVideoTrack(win);
  await dropOn(win, 'i-still.png', 0, 'v2');
  await expect(clipIn(win, 'v2', 'i-still.png')).toHaveAttribute('data-at', '0');
  await win.getByTestId('tab-clip').click();
  await clipIn(win, 'v2', 'i-still.png').click({ position: { x: 60, y: 30 } });
  await expect(win.getByTestId('clip-panel-name')).toHaveText('i-still.png');
}

test('picture in picture: typed, dragged, resized and nudged; it snaps; one undo step a drag; exact to the pixel, and in the export', async ({}, info) => {
  test.setTimeout(240_000);
  const before = hashes(FIXTURES);
  const { app, win } = await launch(info.project.name);
  await twoLayers(app, win);
  await goToFrame(win, 15);

  // The still at half size in the top left quarter, by typing.
  await setField(win, 'layer-size', 50);
  await setField(win, 'layer-x', 480);
  await setField(win, 'layer-y', 270);
  await expect.poll(() => box(win)).toEqual([0, 0, 960, 540]);
  // Each typed field was one undo step.
  await win.getByTestId('timeline-screen').click();
  await key(win, 'Control+z');
  // Undoing the last one (the middle, from the top) puts it back at 540: the top edge at 270.
  await expect.poll(() => box(win)).toEqual([0, 270, 960, 540]);
  await key(win, 'Control+y');
  await expect.poll(() => box(win)).toEqual([0, 0, 960, 540]);

  // To the pixel: column 959 is the still, column 960 the video under it; row 539 the still, 540 the video.
  const pts: [number, number][] = [
    [959, 400],
    [960, 400],
    [400, 539],
    [400, 540],
  ];
  const both = await pixels(win, pts);
  await head(win, 'v1').getByTestId('track-hidden').click();
  const stillOnly = await pixels(win, pts);
  await head(win, 'v1').getByTestId('track-hidden').click();
  await head(win, 'v2').getByTestId('track-hidden').click();
  const videoOnly = await pixels(win, pts);
  await head(win, 'v2').getByTestId('track-hidden').click();
  console.log(`both ${show(both)}; still ${show(stillOnly)}; video ${show(videoOnly)}`);
  expect(close(both[0], stillOnly[0])).toBe(true);
  expect(close(both[1], videoOnly[1])).toBe(true);
  expect(close(both[2], stillOnly[2])).toBe(true);
  expect(close(both[3], videoOnly[3])).toBe(true);
  expect(close(stillOnly[0], videoOnly[0], 20)).toBe(false);

  // Drag the outline 100 × 50 screen pixels: one undo step puts it back.
  const outline = win.getByTestId('layer-box');
  const scale = (await outline.boundingBox())!.width / 960;
  const c = await centre(outline);
  // With Shift, nothing snaps.
  await win.keyboard.down('Shift');
  await mouseDrag(win, c, { x: c.x + 100, y: c.y + 50 });
  await win.keyboard.up('Shift');
  const moved = await box(win);
  console.log(`dragged: ${moved}, scale ${scale.toFixed(4)}, wanted ${(100 / scale).toFixed(1)}, ${(50 / scale).toFixed(1)}`);
  expect(Math.abs(moved[0] - 100 / scale)).toBeLessThanOrEqual(2);
  expect(Math.abs(moved[1] - 50 / scale)).toBeLessThanOrEqual(2);
  await win.getByTestId('timeline-screen').click();
  await key(win, 'Control+z');
  await expect.poll(() => box(win)).toEqual([0, 0, 960, 540]);

  // Dragged close to the frame's middle, it snaps there.
  const c2 = await centre(outline);
  await mouseDrag(win, c2, { x: c2.x + 480 * scale + 5, y: c2.y + 270 * scale - 4 });
  await expect.poll(() => box(win)).toEqual([480, 270, 960, 540]);

  // Drag the bottom right corner out: it grows, keeping its shape, and the top left corner stays.
  const h = await centre(win.getByTestId('layer-handle-se'));
  await mouseDrag(win, h, { x: h.x + 192 * scale, y: h.y });
  const grown = await box(win);
  expect(grown[0]).toBe(480);
  expect(grown[1]).toBe(270);
  expect(Math.abs(grown[2] - 1152)).toBeLessThanOrEqual(4);
  expect(Math.abs(grown[2] / grown[3] - 16 / 9)).toBeLessThan(0.01);
  await expect(win.getByTestId('layer-size')).toHaveValue(/^6\d(\.\d)?$/);

  // By keyboard on the outline: three pixels right, ten down.
  // Size keeps the middle where it is; back to the middle of the frame.
  await setField(win, 'layer-size', 50);
  await setField(win, 'layer-x', 960);
  await setField(win, 'layer-y', 540);
  await expect.poll(() => box(win)).toEqual([480, 270, 960, 540]);
  await outline.focus();
  for (let i = 0; i < 3; i++) await key(win, 'ArrowRight');
  await key(win, 'Shift+ArrowDown');
  await expect.poll(() => box(win)).toEqual([483, 280, 960, 540]);
  // The arrows moved the picture, not the playhead.
  await expect(win.getByTestId('timeline-screen')).toHaveAttribute('data-frame', '15');

  // Crop the right half off: what's left doesn't move.
  await setField(win, 'layer-crop-right', 960);
  await expect.poll(() => box(win)).toEqual([483, 280, 480, 540]);
  await win.getByTestId('layer-reset').click();
  await expect(outline).toHaveCount(1);
  await expect.poll(() => box(win)).toEqual([0, 0, 1920, 1080]);
  await key(win, 'Control+z');
  await expect.poll(() => box(win)).toEqual([483, 280, 480, 540]);
  // Back to the quarter for the export.
  await setField(win, 'layer-crop-right', 0);
  await setField(win, 'layer-x', 480);
  await setField(win, 'layer-y', 270);
  await expect.poll(() => box(win)).toEqual([0, 0, 960, 540]);

  // The export puts it in the same place: a few pixels in from each edge, it matches the preview.
  const near: [number, number][] = [
    [954, 400],
    [966, 400],
    [400, 534],
    [400, 546],
  ];
  await goToFrame(win, 15);
  const preview = await pixels(win, near);
  const dir = tempDir();
  await answerDialogs(app, { saveAs: path.join(dir, 'Layers.pphant'), messageResponse: 0 });
  await menu(app, 'save-project');
  await expect(win.getByTestId('save-state')).toHaveText('All changes saved');
  await answerDialogs(app, { messageResponse: 1 });
  await menu(app, 'export');
  const dialog = win.getByTestId('export-dialog');
  await expect(dialog.getByRole('button', { name: 'Export', exact: true })).toBeEnabled({ timeout: 10_000 });
  await dialog.getByRole('button', { name: 'Export', exact: true }).click();
  await expect(dialog.getByTestId('export-done')).toBeVisible({ timeout: 120_000 });
  const r = readBack(
    path.join(dir, 'Layers.mp4'),
    false,
    near.map(([x, y]) => [(x + 0.5) / 1920, (y + 0.5) / 1080]),
  );
  const exported = r.video!.colours![15];
  console.log(`export ${show(exported)}; preview ${show(preview)}`);
  for (let i = 0; i < near.length; i++) expect(close(exported[i], preview[i], 10)).toBe(true);

  expect(await blockedRequests(app)).toEqual([]);
  await closeApp(app);
  expect(hashes(FIXTURES)).toEqual(before);
});

test('blend modes and opacity follow their formulas in the preview, and the export looks the same', async ({}, info) => {
  test.setTimeout(240_000);
  const { app, win } = await launch(info.project.name);
  await twoLayers(app, win);
  await goToFrame(win, 15);
  const pt: [number, number][] = [[1500, 700]];
  // Each layer alone: the video, and the still over black.
  await head(win, 'v2').getByTestId('track-hidden').click();
  const [a] = await pixels(win, pt);
  await head(win, 'v2').getByTestId('track-hidden').click();
  await head(win, 'v1').getByTestId('track-hidden').click();
  const [s] = await pixels(win, pt);
  await head(win, 'v1').getByTestId('track-hidden').click();
  console.log(`video ${a}, still ${s}`);

  // Video 2's blend mode and opacity, from its track menu.
  await head(win, 'v2').getByTestId('track-menu-button').click();
  await win.getByTestId('track-menu').getByTestId('menu-track-layer').click();
  await expect(win.getByTestId('track-layer')).toContainText('Video 2');
  const blend = win.getByTestId('track-blend');
  const expected: [string, (x: number, y: number) => number][] = [
    ['add', (x, y) => Math.min(255, x + y)],
    ['multiply', (x, y) => (x * y) / 255],
    ['screen', (x, y) => 255 - ((255 - x) * (255 - y)) / 255],
    ['normal', (_x, y) => y],
  ];
  for (const [mode, f] of expected) {
    await blend.selectOption(mode);
    const [got] = await pixels(win, pt);
    const want = a.map((x, i) => f(x, s[i]));
    console.log(`${mode}: ${got} (formula ${want.map((v) => v.toFixed(1))})`);
    expect(close(got, want)).toBe(true);
  }
  // Half see-through: half of each.
  await setField(win, 'track-opacity', 50);
  const [half] = await pixels(win, pt);
  expect(close(half, a.map((x, i) => x * 0.5 + s[i] * 0.5))).toBe(true);
  // The clip's own opacity multiplies the track's: 50% of 50%.
  await clipIn(win, 'v2', 'i-still.png').click({ position: { x: 60, y: 30 } });
  await setField(win, 'layer-opacity', 50);
  const [quarter] = await pixels(win, pt);
  expect(close(quarter, a.map((x, i) => x * 0.75 + s[i] * 0.25))).toBe(true);

  // Multiply at 60%, exported: frame 15 looks as the preview does.
  await win.getByTestId('track-blend').selectOption('multiply');
  await setField(win, 'track-opacity', 60);
  await setField(win, 'layer-opacity', 100);
  const [preview] = await pixels(win, pt);
  const dir = tempDir();
  await answerDialogs(app, { saveAs: path.join(dir, 'Blend.pphant'), messageResponse: 0 });
  await menu(app, 'save-project');
  // Saved first, so the export goes next to the project, in the test's own folder.
  await expect(win.getByTestId('save-state')).toHaveText('All changes saved');
  await answerDialogs(app, { messageResponse: 1 });
  await menu(app, 'export');
  const dialog = win.getByTestId('export-dialog');
  await expect(dialog.getByRole('button', { name: 'Export', exact: true })).toBeEnabled({ timeout: 10_000 });
  await dialog.getByRole('button', { name: 'Export', exact: true }).click();
  await expect(dialog.getByTestId('export-done')).toBeVisible({ timeout: 120_000 });
  const r = readBack(path.join(dir, 'Blend.mp4'), false, [[1500.5 / 1920, 700.5 / 1080]]);
  console.log(`export ${r.video!.colours![15][0]}; preview ${preview}`);
  expect(close(r.video!.colours![15][0], preview, 8)).toBe(true);
  await closeApp(app);
});

test('speed: four 1080p layers, and two 4K layers, playing', async ({}, info) => {
  test.setTimeout(240_000);
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  await importAll(app, win, ['a-1080p30.mp4', 'd-4k30.mp4']);
  for (let i = 0; i < 3; i++) await addVideoTrack(win);
  await win.getByTestId('tab-clip').click();
  // Four copies of a, each in a quarter of the frame.
  const quarters = [
    [480, 270],
    [1440, 270],
    [480, 810],
    [1440, 810],
  ];
  for (let n = 1; n <= 4; n++) {
    await win.getByRole('tab', { name: /Project media/ }).click();
    await dropOn(win, 'a-1080p30.mp4', 0, `v${n}`);
    await win.getByTestId('tab-clip').click();
    await clipIn(win, `v${n}`, 'a-1080p30.mp4').click({ position: { x: 80, y: 30 } });
    await setField(win, 'layer-size', 50);
    await setField(win, 'layer-x', quarters[n - 1][0]);
    await setField(win, 'layer-y', quarters[n - 1][1]);
  }
  const play = async (from: number, seconds: number) => {
    await goToFrame(win, from);
    // Not on the picture: clicking it would select its outline.
    await win.getByTestId('preview-name').click();
    await key(win, 'Space');
    await expect(win.getByTestId('timeline-screen')).toHaveAttribute('data-rate', '1');
    await win.waitForTimeout(seconds * 1000);
    const screen = win.getByTestId('timeline-screen');
    const shown = Number(await screen.getAttribute('data-shown'));
    const dropped = Number(await screen.getAttribute('data-dropped'));
    await key(win, 'k');
    return { shown, dropped };
  };
  const four = await play(0, 6);
  console.log(`four 1080p30 layers: ${four.shown} frames shown, ${four.dropped} dropped`);
  expect(four.shown + four.dropped).toBeGreaterThan(0);
  expectSpeed('four 1080p30 layers', () => {
    expect(four.shown).toBeGreaterThan(150);
    expect(four.dropped / (four.shown + four.dropped)).toBeLessThan(0.02);
  });

  // Two 4K layers (d is 3 seconds long), at frame 400 after the four.
  await win.getByRole('tab', { name: /Project media/ }).click();
  await dropOn(win, 'd-4k30.mp4', 400, 'v1');
  await dropOn(win, 'd-4k30.mp4', 400, 'v2');
  const k4 = await play(400, 2.5);
  console.log(`two 4K30 layers: ${k4.shown} frames shown, ${k4.dropped} dropped`);
  expect(k4.shown).toBeGreaterThan(0);
  expectSpeed('two 4K30 layers', () => expect(k4.shown).toBeGreaterThan(30));
  await closeApp(app);
});
