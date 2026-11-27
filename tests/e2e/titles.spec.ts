import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import path from 'node:path';
import { answerDialogs, blockedRequests, closeApp, FIXTURES, hashes, importFiles, launch, menu, newProject, tempDir } from './helpers';
import { readBack } from './readBack';

// Stop 2e: titles (docs/Plan_Phase2.md section 2.5): adding them from the Titles tab and with
// Ctrl+Shift+T, typing and changing their look, dragging them in the preview, saving and reopening;
// and a title at the same place and size in the preview and the export, with Ω, accents and emoji.

const fx = (name: string) => path.join(FIXTURES, name);
const key = (win: Page, k: string) => win.keyboard.press(k);
const TEXT = 'Zoë Ωmega — café 🍎';

async function importAll(app: ElectronApplication, win: Page, names: string[]) {
  await importFiles(app, win, names.map(fx));
  await expect(win.getByTestId('media-count')).toHaveText(names.length === 1 ? '1 file' : `${names.length} files`, { timeout: 30_000 });
  for (const n of names) await expect(win.getByTestId('media-list').locator(`[data-name="${n}"]`)).toHaveAttribute('data-state', 'ready');
}

const row = (win: Page, id: string) => win.getByTestId('timeline').locator(`[data-track="${id}"]`);
const zoomOf = async (win: Page) => Number(await win.getByTestId('timeline').getAttribute('data-zoom'));

async function dropOn(win: Page, name: string, frame: number, track: string) {
  const zoom = await zoomOf(win);
  const r = (await row(win, track).boundingBox())!;
  const t = (await win.getByTestId('timeline').boundingBox())!;
  await win
    .getByTestId('media-list')
    .locator(`[data-name="${name}"]`)
    .locator('.pp-media-main')
    .dragTo(win.getByTestId('timeline'), { targetPosition: { x: Math.max(1, frame * zoom), y: r.y - t.y + r.height / 2 } });
}

async function goToFrame(win: Page, frame: number) {
  await win.getByTestId('show-timeline').click();
  await win.getByLabel('Position').fill(String(frame));
  await expect(win.getByTestId('timeline-screen')).toHaveAttribute('data-frame', String(frame));
}

async function setField(win: Page, id: string, value: number) {
  const f = win.getByTestId(id);
  await f.fill(String(value));
  await f.press('Tab');
}

async function saveAs(app: ElectronApplication, win: Page, name: string): Promise<string> {
  const file = path.join(tempDir(), `${name}.pphant`);
  await answerDialogs(app, { saveAs: file, messageResponse: 0 });
  await menu(app, 'save-project-as');
  await expect(win.getByTestId('save-state')).toHaveText('All changes saved');
  return file;
}

async function exportIt(app: ElectronApplication, win: Page, name: string): Promise<string> {
  const file = await saveAs(app, win, name);
  await answerDialogs(app, { messageResponse: 1 });
  await menu(app, 'export');
  const dialog = win.getByTestId('export-dialog');
  await expect(dialog.getByRole('button', { name: 'Export', exact: true })).toBeEnabled({ timeout: 10_000 });
  await dialog.getByRole('button', { name: 'Export', exact: true }).click();
  await expect(dialog.getByTestId('export-done')).toBeVisible({ timeout: 120_000 });
  await dialog.getByRole('button', { name: 'Close' }).click();
  return file.replace(/\.pphant$/, '.mp4');
}

/** The timeline picture, once settled: the box around its bright pixels (fractions), and whether any are red (the 🍎). */
async function look(win: Page): Promise<{ box: number[] | null; red: [number, number] | null }> {
  await expect(win.getByTestId('timeline-screen')).toHaveAttribute('data-rate', '0');
  let last = '';
  for (let i = 0; i < 40; i++) {
    await win.waitForTimeout(60);
    const now = JSON.stringify(
      await win.evaluate(() => {
        const c = document.querySelector<HTMLCanvasElement>('[data-testid="timeline-canvas"]')!;
        const { width: w, height: h } = c;
        const d = c.getContext('2d')!.getImageData(0, 0, w, h).data;
        let x0 = w, y0 = h, x1 = -1, y1 = -1;
        let red: [number, number] | null = null;
        for (let y = 0; y < h; y += 2)
          for (let x = 0; x < w; x += 2) {
            const i = (y * w + x) * 4;
            if ((d[i] + d[i + 1] + d[i + 2]) / 3 > 128) {
              x0 = Math.min(x0, x);
              x1 = Math.max(x1, x);
              y0 = Math.min(y0, y);
              y1 = Math.max(y1, y);
            }
            if (!red && d[i] > 180 && d[i + 1] < 90 && d[i + 2] < 90) red = [x / w, y / h];
          }
        return { box: x1 < 0 ? null : [x0 / w, y0 / h, (x1 + 1) / w, (y1 + 1) / h], red };
      }),
    );
    if (now === last) return JSON.parse(now);
    last = now;
  }
  return JSON.parse(last);
}

test('titles by mouse and keyboard: the Titles tab, Ctrl+Shift+T, typing, the look, the preview, undo, saving and reopening', async ({}, info) => {
  test.setTimeout(240_000);
  const before = hashes(FIXTURES);
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  await importAll(app, win, ['a-1080p30.mp4']);
  await dropOn(win, 'a-1080p30.mp4', 0, 'v1');

  // Ctrl+Shift+T over the video: a Plain title on a new Video 2, its text box ready to type into.
  await goToFrame(win, 30);
  await win.getByTestId('timeline-screen').click();
  await key(win, 'Control+Shift+T');
  const title = row(win, 'v2').locator('[data-testid="clip"][data-title="plain"]');
  await expect(title).toHaveAttribute('data-at', '30');
  await expect(row(win, 'v1').locator('[data-testid="clip"]')).toHaveAttribute('data-at', '0');
  await expect(win.getByTestId('title-text')).toBeFocused();
  await win.keyboard.type(TEXT);
  await expect(title).toHaveAttribute('data-name', TEXT);
  await expect(win.getByTestId('clip-panel-name')).toHaveText(`Title: ${TEXT}`);
  // Typing is one undo step.
  await win.getByTestId('timeline-screen').click();
  await key(win, 'Control+z');
  await expect(title).toHaveAttribute('data-name', 'Title');
  await key(win, 'Control+y');
  await expect(title).toHaveAttribute('data-name', TEXT);

  // Its look, in the Clip tab.
  await win.getByTestId('title-font').selectOption('inter-display');
  await win.getByTestId('title-weight').selectOption('800');
  await setField(win, 'title-size', 96);
  await win.getByTestId('title-outline').check();
  await win.getByTestId('title-box').check();
  await win.getByTestId('title-align-left').click();
  await expect(win.getByTestId('title-align-left')).toHaveAttribute('aria-checked', 'true');

  // In the preview: drag it, then the arrow keys.
  const outline = win.getByTestId('layer-box');
  await expect(outline).toBeVisible();
  const x0 = Number(await win.getByTestId('title-x').inputValue());
  const b = (await outline.boundingBox())!;
  await win.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await win.mouse.down();
  await win.mouse.move(b.x + b.width / 2 + 40, b.y + b.height / 2 + 20, { steps: 4 });
  await win.mouse.up();
  await expect.poll(async () => Number(await win.getByTestId('title-x').inputValue())).toBeGreaterThan(x0 + 20);
  const x1 = Number(await win.getByTestId('title-x').inputValue());
  await outline.focus();
  await key(win, 'Shift+ArrowLeft');
  await expect.poll(async () => Number(await win.getByTestId('title-x').inputValue())).toBe(x1 - 10);
  // A corner makes the letters bigger.
  const c = (await win.getByTestId('layer-handle-se').boundingBox())!;
  await win.mouse.move(c.x + c.width / 2, c.y + c.height / 2);
  await win.mouse.down();
  await win.mouse.move(c.x + c.width / 2 + 60, c.y + c.height / 2 + 30, { steps: 4 });
  await win.mouse.up();
  await expect.poll(async () => Number(await win.getByTestId('title-size').inputValue())).toBeGreaterThan(96);

  // The Titles tab: drag a Heading onto Video 1 after the video, and add a Lower third at the playhead.
  await win.getByTestId('tab-titles').click();
  const zoom = await zoomOf(win);
  const r1 = (await row(win, 'v1').boundingBox())!;
  const t = (await win.getByTestId('timeline').boundingBox())!;
  await win.getByTestId('title-heading').dragTo(win.getByTestId('timeline'), { targetPosition: { x: 320 * zoom, y: r1.y - t.y + r1.height / 2 } });
  await expect(row(win, 'v1').locator('[data-testid="clip"][data-title="heading"]')).toHaveAttribute('data-at', '320');
  await expect(win.getByTestId('clip-panel-name')).toHaveText('Title: Heading');
  await goToFrame(win, 200);
  await win.getByTestId('tab-titles').click();
  await win.getByTestId('title-add-lower-third').click();
  await expect(row(win, 'v2').locator('[data-testid="clip"][data-title="lower-third"]')).toHaveAttribute('data-at', '200');
  await expect(win.getByTestId('title-text')).toBeFocused();

  // Safe areas: two guides over the picture, on and off.
  await win.getByTestId('safe-areas').click();
  await expect(win.getByTestId('safe-title')).toBeVisible();
  await win.getByTestId('safe-areas').click();
  await expect(win.getByTestId('safe-title')).toHaveCount(0);

  // Saved, closed and opened again: exactly as it was.
  const file = await saveAs(app, win, 'Titles');
  await menu(app, 'close-project');
  await answerDialogs(app, { open: [file] });
  await menu(app, 'open-project');
  await expect(row(win, 'v2').locator('[data-testid="clip"][data-title="plain"]')).toHaveAttribute('data-name', TEXT);
  await row(win, 'v2').locator('[data-testid="clip"][data-title="plain"]').click();
  await win.getByTestId('tab-clip').click();
  await expect(win.getByTestId('title-text')).toHaveValue(TEXT);
  await expect(win.getByTestId('title-font')).toHaveValue('inter-display');
  await expect(win.getByTestId('title-weight')).toHaveValue('800');
  await expect(win.getByTestId('title-box')).toBeChecked();

  expect(await blockedRequests(app)).toEqual([]);
  await closeApp(app);
  expect(hashes(FIXTURES)).toEqual(before);
});

test('a title is at the same place and size in the preview and the export, with Ω, accents and emoji; credits roll', async ({}, info) => {
  test.setTimeout(240_000);
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  // A title alone, white on black, large.
  await win.getByTestId('timeline').click({ position: { x: 5, y: 5 } });
  await key(win, 'Control+Shift+T');
  await expect(win.getByTestId('title-text')).toBeFocused();
  await key(win, 'Control+a');
  await win.keyboard.type(TEXT);
  await setField(win, 'title-size', 140);
  const still = await look(win);
  expect(still.box).not.toBeNull();
  expect(still.red, 'the 🍎 is drawn in colour').not.toBeNull();
  const [x0, y0, x1, y1] = still.box!;
  // In the middle, as wide as the text, about as tall as a line.
  expect(Math.abs((x0 + x1) / 2 - 0.5)).toBeLessThan(0.01);
  expect(Math.abs((y0 + y1) / 2 - 0.5)).toBeLessThan(0.03);
  expect(x1 - x0).toBeGreaterThan(0.4);
  console.log(`preview box ${still.box!.map((v) => v.toFixed(4))}`);

  // A second title after it: Credits, 5 seconds, rolling up.
  await goToFrame(win, 150);
  await win.getByTestId('tab-titles').click();
  await win.getByTestId('title-add-credits').click();
  await expect(win.getByTestId('timeline').locator('[data-title="credits"]')).toHaveAttribute('data-at', '150');
  await goToFrame(win, 150 + 37);
  const early = (await look(win)).box!;
  await goToFrame(win, 150 + 74);
  const middle = (await look(win)).box!;
  // A quarter of the way, the credits are low on the screen; halfway, in the middle.
  expect((early[1] + early[3]) / 2).toBeGreaterThan(0.6);
  expect(Math.abs((middle[1] + middle[3]) / 2 - 0.5)).toBeLessThan(0.05);

  // The export: the same boxes, within a pixel or two.
  const rb = readBack(await exportIt(app, win, 'Title'), false, [still.red!], true);
  const near = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]) < 0.004);
  console.log(`export box ${rb.video!.boxes![60]}`);
  expect(near(rb.video!.boxes![60]!, still.box!)).toBe(true);
  expect(near(rb.video!.boxes![150 + 74]!, middle)).toBe(true);
  const apple = rb.video!.colours![60][0];
  expect(apple[0] > 150 && apple[1] < 110 && apple[2] < 110, `the 🍎 in the export: ${apple}`).toBe(true);
  await closeApp(app);
});
