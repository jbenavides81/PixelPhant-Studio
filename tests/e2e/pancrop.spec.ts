import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test';
import path from 'node:path';
import { answerDialogs, blockedRequests, closeApp, FIXTURES, hashes, importFiles, launch, menu, newProject, tempDir } from './helpers';
import { readBack } from './readBack';

// Stop 2b2: slide-to-change numbers, and the Position and crop view (docs/Plan_PanCrop.md).

const fx = (name: string) => path.join(FIXTURES, name);
const key = (win: Page, k: string) => win.keyboard.press(k);

async function importAll(app: ElectronApplication, win: Page, names: string[]) {
  await importFiles(app, win, names.map(fx));
  await expect(win.getByTestId('media-count')).toHaveText(names.length === 1 ? '1 file' : `${names.length} files`, { timeout: 30_000 });
  for (const n of names) await expect(win.getByTestId('media-list').locator(`[data-name="${n}"]`)).toHaveAttribute('data-state', 'ready');
}

const row = (win: Page, id: string) => win.getByTestId('timeline').locator(`[data-track="${id}"]`);
const clipIn = (win: Page, track: string, name: string) => row(win, track).locator(`[data-testid="clip"][data-name="${name}"]`);

async function dropOn(win: Page, name: string, frame: number, track: string) {
  const zoom = Number(await win.getByTestId('timeline').getAttribute('data-zoom'));
  await row(win, track).scrollIntoViewIfNeeded();
  const r = (await row(win, track).boundingBox())!;
  const t = (await win.getByTestId('timeline').boundingBox())!;
  await win
    .getByTestId('media-list')
    .locator(`[data-name="${name}"]`)
    .locator('.pp-media-main')
    .dragTo(win.getByTestId('timeline'), { targetPosition: { x: Math.max(1, frame * zoom), y: r.y - t.y + r.height / 2 } });
}

async function centre(l: Locator) {
  // Scrolled into view first, as you would in a small window.
  await l.scrollIntoViewIfNeeded();
  const b = (await l.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

async function mouseDrag(win: Page, from: { x: number; y: number }, to: { x: number; y: number }, shift = false) {
  if (shift) await win.keyboard.down('Shift');
  await win.mouse.move(from.x, from.y);
  await win.mouse.down();
  await win.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 5 });
  await win.mouse.move(to.x, to.y, { steps: 8 });
  await win.mouse.up();
  if (shift) await win.keyboard.up('Shift');
}

const value = async (win: Page, id: string) => Number(await win.getByTestId(id).inputValue());

async function setField(win: Page, id: string, v: number) {
  const f = win.getByTestId(id);
  await f.click();
  await f.fill(String(v));
  await f.press('Tab');
}

/** A 1080p project: a on Video 1, the still on Video 2 (both from frame 0); the still selected, the Clip tab open, the playhead at 15. */
async function setUp(app: ElectronApplication, win: Page) {
  await newProject(win);
  await importAll(app, win, ['a-1080p30.mp4', 'i-still.png']);
  await dropOn(win, 'a-1080p30.mp4', 0, 'v1');
  await win.getByTestId('add-track').click();
  await win.getByTestId('track-menu').getByTestId('menu-add-video-track').click();
  await dropOn(win, 'i-still.png', 0, 'v2');
  await win.getByLabel('Position').fill('15');
  await clipIn(win, 'v2', 'i-still.png').click({ position: { x: 60, y: 30 } });
  await win.getByTestId('tab-clip').click();
  await expect(win.getByTestId('clip-panel-name')).toHaveText('i-still.png');
}

test('numbers slide: drag a label or the number (Shift faster), one undo step; double-click puts it back; sliders; keys', async ({}, info) => {
  test.setTimeout(120_000);
  const { app, win } = await launch(info.project.name);
  await setUp(app, win);

  // Drag the "Middle, from the left" label 40 pixels right: 40 pixels further right.
  const label = win.locator('.pp-slide', { has: win.getByTestId('layer-x') }).locator('.pp-slide-label');
  const c = await centre(label);
  await mouseDrag(win, c, { x: c.x + 40, y: c.y });
  await expect.poll(() => value(win, 'layer-x')).toBe(1000);
  // Dragging the number itself works the same, and up counts as more too: 20 right and 10 up.
  const n = await centre(win.getByTestId('layer-x'));
  await mouseDrag(win, n, { x: n.x + 20, y: n.y - 10 });
  await expect.poll(() => value(win, 'layer-x')).toBe(1030);
  // With Shift, 10 times as much: 5 pixels left is 50 less.
  await mouseDrag(win, n, { x: n.x - 5, y: n.y }, true);
  await expect.poll(() => value(win, 'layer-x')).toBe(980);
  // Each slide was one undo step.
  await win.getByTestId('timeline-screen').click();
  await key(win, 'Control+z');
  await expect.poll(() => value(win, 'layer-x')).toBe(1030);
  await key(win, 'Control+z');
  await expect.poll(() => value(win, 'layer-x')).toBe(1000);
  await key(win, 'Control+z');
  await expect.poll(() => value(win, 'layer-x')).toBe(960);

  // Size slides half a percent a pixel; double-click puts it back to 100%.
  // (Scrolled into view first: the Clip tab scrolls when it's taller than the panel.)
  await win.getByTestId('layer-size').scrollIntoViewIfNeeded();
  const size = await centre(win.locator('.pp-slide', { has: win.getByTestId('layer-size') }).locator('.pp-slide-label'));
  await mouseDrag(win, size, { x: size.x - 60, y: size.y });
  await expect.poll(() => value(win, 'layer-size')).toBe(70);
  await win.getByTestId('layer-size').dblclick();
  await expect.poll(() => value(win, 'layer-size')).toBe(100);
  await win.getByTestId('timeline-screen').click();
  await key(win, 'Control+z');
  await expect.poll(() => value(win, 'layer-size')).toBe(70);

  // A click without moving lets you type.
  await win.getByTestId('layer-y').click();
  await expect(win.getByTestId('layer-y')).toBeFocused();
  await win.keyboard.type('300');
  await key(win, 'Tab');
  await expect.poll(() => value(win, 'layer-y')).toBe(300);
  // Keys: Shift+Up is 10 steps, Page Down 100.
  await win.getByTestId('layer-y').focus();
  await key(win, 'Shift+ArrowUp');
  await expect.poll(() => value(win, 'layer-y')).toBe(310);
  await key(win, 'PageDown');
  await expect.poll(() => value(win, 'layer-y')).toBe(210);
  await key(win, 'Tab');

  // The opacity slider: a click at its middle is about 50%, and one undo step.
  const slider = win.getByTestId('layer-opacity-slider');
  await slider.scrollIntoViewIfNeeded();
  const s = (await slider.boundingBox())!;
  await win.mouse.click(s.x + s.width / 2, s.y + s.height / 2);
  await expect.poll(async () => Math.abs((await value(win, 'layer-opacity')) - 50)).toBeLessThanOrEqual(3);
  await win.getByTestId('timeline-screen').click();
  await key(win, 'Control+z');
  await expect.poll(() => value(win, 'layer-opacity')).toBe(100);
  expect(await blockedRequests(app)).toEqual([]);
  await closeApp(app);
});

test('Position and crop opens four ways and closes with Done or Escape; the timeline still works under it', async ({}, info) => {
  test.setTimeout(120_000);
  const { app, win } = await launch(info.project.name);
  await setUp(app, win);
  const view = win.getByTestId('pancrop');
  const closeWith = async (how: 'done' | 'escape') => {
    if (how === 'done') await win.getByTestId('pancrop-done').click();
    else await key(win, 'Escape');
    await expect(view).toHaveCount(0);
    await expect(win.getByTestId('timeline-screen')).toBeVisible();
  };
  // 1. The button on the clip.
  await clipIn(win, 'v2', 'i-still.png').getByTestId('clip-pancrop').click();
  await expect(view).toBeVisible();
  await expect(win.getByTestId('pancrop-name')).toHaveText('i-still.png');
  // The timeline is still there: clicking its ruler moves the playhead, and the view stays.
  const ruler = (await win.getByTestId('ruler').boundingBox())!;
  await win.mouse.click(ruler.x + 40, ruler.y + 10);
  await expect(view).toBeVisible();
  await closeWith('done');
  // 2. The clip menu.
  await clipIn(win, 'v2', 'i-still.png').click({ button: 'right', position: { x: 60, y: 30 } });
  await win.getByTestId('clip-menu').getByTestId('menu-pancrop').click();
  await expect(view).toBeVisible();
  await closeWith('escape');
  // 3. The Clip tab.
  await win.getByTestId('open-pancrop').click();
  await expect(view).toBeVisible();
  await closeWith('done');
  // 4. Ctrl+Shift+C on the selected clip; it opens on a's picture, from its sound too.
  await clipIn(win, 'a1', 'a-1080p30.mp4').click({ position: { x: 60, y: 30 } });
  await key(win, 'Control+Shift+C');
  await expect(view).toBeVisible();
  await expect(win.getByTestId('pancrop-name')).toHaveText('a-1080p30.mp4');
  // The preview's third choice shows it too.
  await expect(win.getByTestId('show-pancrop')).toHaveAttribute('aria-pressed', 'true');
  await closeWith('escape');
  await closeApp(app);
});

test('in the view: move, resize and crop by mouse and keyboard; Fill, Fit, Centre; crop keeping the frame shape; Zoom to the crop; exact in the export', async ({}, info) => {
  test.setTimeout(240_000);
  const before = hashes(FIXTURES);
  const { app, win } = await launch(info.project.name);
  await setUp(app, win);
  await setField(win, 'layer-size', 50);
  await win.getByTestId('open-pancrop').click();
  const stage = win.getByTestId('pancrop-stage');
  const k = async () => Number(await stage.getAttribute('data-scale'));
  const box = win.getByTestId('pancrop-box');

  // Move: drag the picture 30 screen pixels right (Shift: no snapping). The view's scale, from the
  // picture's outline once it has settled: 960 frame pixels wide at 50%.
  let settled = -1;
  for (let i = 0; i < 40; i++) {
    const now = await k();
    if (now === settled) break;
    settled = now;
    await win.waitForTimeout(500);
  }
  await expect.poll(async () => (await box.boundingBox())!.width / 960 - (await k())).toBeCloseTo(0, 3);
  const scale = await k();
  const b = await centre(box);
  await mouseDrag(win, b, { x: b.x + 30, y: b.y }, true);
  await expect.poll(async () => Math.abs((await value(win, 'layer-x')) - (960 + 30 / scale))).toBeLessThanOrEqual(2);
  await win.getByTestId('pancrop-centre').click();
  await expect.poll(() => value(win, 'layer-x')).toBe(960);
  // Resize from the bottom right corner: bigger, the top left corner stays.
  const se = await centre(win.getByTestId('pancrop-handle-se'));
  await mouseDrag(win, se, { x: se.x + 96 * scale, y: se.y });
  // 960 frame pixels wide at 50%; 96 wider is 55%.
  await expect.poll(async () => Math.abs((await value(win, 'layer-size')) - 55)).toBeLessThanOrEqual(1);
  // Crop from the frame: at 50%, the right edge 48 frame pixels in is 96 of the picture's own pixels.
  await setField(win, 'layer-size', 50);
  await win.getByTestId('pancrop-centre').click();
  const e = await centre(win.getByTestId('pancrop-handle-e'));
  await mouseDrag(win, e, { x: e.x - 48 * scale, y: e.y });
  await expect.poll(async () => Math.abs((await value(win, 'layer-crop-right')) - 96)).toBeLessThanOrEqual(3);
  // Keyboard: the picture, then the left edge.
  await box.focus();
  await key(win, 'ArrowRight');
  await key(win, 'Shift+ArrowDown');
  await expect.poll(() => value(win, 'layer-x')).toBe(961);
  await expect.poll(() => value(win, 'layer-y')).toBe(550);
  await win.getByTestId('pancrop-handle-w').focus();
  await key(win, 'Shift+ArrowRight');
  await expect.poll(() => value(win, 'layer-crop-left')).toBe(20);

  // Fill and Fit, with half the picture cropped off: 960 × 1080 left of 1920 × 1080.
  await setField(win, 'layer-crop-left', 0);
  await setField(win, 'layer-crop-right', 960);
  await win.getByTestId('pancrop-fill').click();
  await expect.poll(() => value(win, 'layer-size')).toBe(200);
  await expect.poll(() => value(win, 'layer-x')).toBe(1920);
  await win.getByTestId('pancrop-fit').click();
  await expect.poll(() => value(win, 'layer-size')).toBe(100);
  // The kept left half, as large as fits (100%), in the middle: the picture's middle 480 to the right.
  await expect.poll(() => value(win, 'layer-x')).toBe(1440);
  await win.getByTestId('pancrop-reset').click();
  await expect.poll(() => value(win, 'layer-size')).toBe(100);

  // Crop tab: dragging the right edge in, keeping the frame's shape, takes the height with it.
  await win.getByTestId('pancrop-tab-crop').click();
  await expect(win.getByTestId('pancrop-keep-shape')).toBeChecked();
  const ck = await k();
  const ce = await centre(win.getByTestId('pancrop-handle-e'));
  await mouseDrag(win, ce, { x: ce.x - 480 * ck, y: ce.y });
  const crop = async () => Promise.all(['left', 'top', 'right', 'bottom'].map((s) => value(win, `layer-crop-${s}`)));
  await expect.poll(async () => (await crop())[2]).toBeGreaterThan(470);
  const [l, t, r, bt] = await crop();
  expect(Math.abs((1920 - l - r) / (1080 - t - bt) - 16 / 9)).toBeLessThan(0.01);
  expect(t).toBe(bt);
  // Without the frame's shape, only that edge moves.
  await win.getByTestId('pancrop-keep-shape').uncheck();
  const ce2 = await centre(win.getByTestId('pancrop-handle-e'));
  await mouseDrag(win, ce2, { x: ce2.x - 100 * ck, y: ce2.y });
  const after = await crop();
  expect(after[1]).toBe(t);
  expect(after[3]).toBe(bt);
  expect(after[2] - r).toBeGreaterThan(90);
  // Turning it back on gives the crop the frame's shape at once.
  await win.getByTestId('pancrop-keep-shape').check();
  const shaped = await crop();
  expect(Math.abs((1920 - shaped[0] - shaped[2]) / (1080 - shaped[1] - shaped[3]) - 16 / 9)).toBeLessThan(0.01);
  // Zoom to the crop: the kept part fills the frame.
  await win.getByTestId('pancrop-zoom-crop').click();
  await win.getByTestId('pancrop-done').click();
  const outline = win.getByTestId('layer-box');
  // Size is kept to a tenth of a percent, so the edges can be a pixel or two out.
  const filled = async () => Promise.all(['data-x', 'data-y', 'data-width', 'data-height'].map(async (a) => Number(await outline.getAttribute(a))));
  await expect.poll(async () => {
    const [x, y, wd, ht] = await filled();
    return Math.max(Math.abs(x), Math.abs(y), Math.abs(wd - 1920), Math.abs(ht - 1080));
  }).toBeLessThanOrEqual(2);
  console.log(`zoomed to the crop: ${await filled()}`);

  // The export shows the same picture as the preview.
  const pts: [number, number][] = [
    [200, 200],
    [1700, 300],
    [900, 900],
  ];
  await win.getByLabel('Position').fill('15');
  await expect(win.getByTestId('timeline-screen')).toHaveAttribute('data-rate', '0');
  await win.waitForTimeout(500);
  const preview = await win.evaluate((p) => {
    const c = document.querySelector<HTMLCanvasElement>('[data-testid="timeline-canvas"]')!;
    return p.map(([x, y]) => [...c.getContext('2d')!.getImageData(x, y, 1, 1).data.slice(0, 3)]);
  }, pts);
  const dir = tempDir();
  await answerDialogs(app, { saveAs: path.join(dir, 'Pan crop.pphant'), messageResponse: 0 });
  await menu(app, 'save-project');
  await expect(win.getByTestId('save-state')).toHaveText('All changes saved');
  await answerDialogs(app, { messageResponse: 1 });
  await menu(app, 'export');
  const dialog = win.getByTestId('export-dialog');
  await expect(dialog.getByRole('button', { name: 'Export', exact: true })).toBeEnabled({ timeout: 10_000 });
  await dialog.getByRole('button', { name: 'Export', exact: true }).click();
  await expect(dialog.getByTestId('export-done')).toBeVisible({ timeout: 120_000 });
  const rb = readBack(
    path.join(dir, 'Pan crop.mp4'),
    false,
    pts.map(([x, y]) => [(x + 0.5) / 1920, (y + 0.5) / 1080]),
  );
  const exported = rb.video!.colours![15];
  console.log(`export ${JSON.stringify(exported)}; preview ${JSON.stringify(preview)}`);
  for (let i = 0; i < pts.length; i++) expect(exported[i].every((v, j) => Math.abs(v - preview[i][j]) <= 10)).toBe(true);
  expect(await blockedRequests(app)).toEqual([]);
  await closeApp(app);
  expect(hashes(FIXTURES)).toEqual(before);
});
