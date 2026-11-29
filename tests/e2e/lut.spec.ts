import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { copyFileSync, mkdirSync, readFileSync, renameSync } from 'node:fs';
import path from 'node:path';
import { applyColourWith, type ColourSettings } from '../../src/shared/colour';
import { parseCube, type Lut } from '../../src/shared/lut';
import { parseProject } from '../../src/shared/project';
import { answerDialogs, blockedRequests, closeApp, FIXTURES, hashes, importFiles, launch, menu, newProject, tempDir } from './helpers';
import { readBack } from './readBack';

// Stop 3b: LUTs (docs/Plan_Phase3.md, section 2.2): .cube files in Project media, under their own
// heading; a 3D and a 1D LUT in the preview against the maths in src/shared/lut.ts; strength;
// before or after the other settings; dropped on a clip and on a track; the export matching the
// preview; damaged files refused plainly; and a moved LUT offline until Find file links it again,
// with exporting waiting for it. The LUT files are only ever read.

const fx = (name: string) => path.join(FIXTURES, name);
const key = (win: Page, k: string) => win.keyboard.press(k);
/** k-red.png is one colour all over: 200, 40, 40; l-blue.png 40, 60, 200. */
const RED = [200, 40, 40];
const BLUE = [40, 60, 200];

/** The fixture LUTs, read here with the same code as the app's. */
function lutFile(name: string): Lut {
  const r = parseCube(readFileSync(fx(name)));
  if (!r.ok) throw new Error(r.message);
  return r.lut;
}
const LUTS: Record<string, Lut> = {};
const lutOf = (id: string) => LUTS[id];

/** What the maths says a colour becomes, 0 to 255 (the media ids of the LUTs are filled in by the test). */
const expected = (rgb: number[], ...s: (ColourSettings | undefined)[]) => applyColourWith([rgb[0] / 255, rgb[1] / 255, rgb[2] / 255], lutOf, ...s).map((v) => Math.round(v * 255));
const close = (a: number[], b: number[], within = 2) => a.every((v, i) => Math.abs(v - b[i]) <= within);

const row = (win: Page, id: string) => win.getByTestId('timeline').locator(`[data-track="${id}"]`);
const clipIn = (win: Page, track: string, name: string) => row(win, track).locator(`[data-testid="clip"][data-name="${name}"]`);
const mediaRow = (win: Page, name: string) => win.getByTestId('media-list').locator(`[data-name="${name}"]`);
const lutRow = (win: Page, name: string) => win.getByTestId('lut-list').locator(`[data-name="${name}"]`);

/** Drags a file from Project media (or its LUTs) onto a track at a frame. */
async function dropOn(win: Page, item: ReturnType<typeof mediaRow>, frame: number, track: string) {
  await win.getByRole('tab', { name: /Project media/ }).click();
  const zoom = Number(await win.getByTestId('timeline').getAttribute('data-zoom'));
  await row(win, track).scrollIntoViewIfNeeded();
  const r = (await row(win, track).boundingBox())!;
  const t = (await win.getByTestId('timeline').boundingBox())!;
  await item.locator('.pp-media-main').dragTo(win.getByTestId('timeline'), { targetPosition: { x: Math.max(1, frame * zoom), y: r.y - t.y + r.height / 2 } });
}

async function goToFrame(win: Page, frame: number) {
  await win.getByTestId('show-timeline').click();
  await win.getByLabel('Position').fill(String(frame));
  await expect(win.getByTestId('timeline-screen')).toHaveAttribute('data-frame', String(frame));
}

async function setField(win: Page, id: string, value: number) {
  const f = win.getByTestId(id);
  await f.scrollIntoViewIfNeeded();
  await f.fill(String(value));
  await f.press('Tab');
}

/** The timeline picture's colours at canvas points, once it has stopped changing. */
async function pixels(win: Page, points: [number, number][]): Promise<number[][]> {
  await expect(win.getByTestId('timeline-screen')).toHaveAttribute('data-rate', '0');
  const read = () =>
    win.evaluate((pts) => {
      const c = document.querySelector<HTMLCanvasElement>('[data-testid="timeline-canvas"]')!;
      const g = c.getContext('2d')!;
      return pts.map(([fx, fy]) => [...g.getImageData(Math.floor(fx * c.width), Math.floor(fy * c.height), 1, 1).data.slice(0, 3)]);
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
const middle = async (win: Page) => (await pixels(win, [[0.5, 0.5]]))[0];

async function saveAs(app: ElectronApplication, win: Page, file: string) {
  mkdirSync(path.dirname(file), { recursive: true });
  await answerDialogs(app, { saveAs: file, messageResponse: 0 });
  await menu(app, 'save-project-as');
  await expect(win.getByTestId('save-state')).toHaveText('All changes saved');
}

/** The media id the project gave a file. */
const idOf = async (win: Page, name: string) => (await lutRow(win, name).getAttribute('data-id'))!;

test('LUTs: a 3D and a 1D LUT match the maths, with strength and order; dropped on a clip and a track; the export matches the preview', async ({}, info) => {
  test.setTimeout(300_000);
  const before = hashes(FIXTURES);
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  await importFiles(app, win, ['k-red.png', 'l-blue.png', 'n-warm.cube', 'o-curve-1d.cube'].map(fx));
  await expect(win.getByTestId('media-count')).toHaveText('4 files', { timeout: 30_000 });
  // LUTs under their own heading, with what kind they are.
  await expect(win.getByTestId('media-list').locator('[data-testid="media-row"]')).toHaveCount(2);
  await expect(lutRow(win, 'n-warm.cube')).toHaveAttribute('data-state', 'ready');
  await expect(lutRow(win, 'n-warm.cube')).toContainText('3D LUT, 33 × 33 × 33');
  await expect(lutRow(win, 'o-curve-1d.cube')).toContainText('1D LUT, 1,024 points');
  const warm = await idOf(win, 'n-warm.cube');
  const curve = await idOf(win, 'o-curve-1d.cube');
  LUTS[warm] = lutFile('n-warm.cube');
  LUTS[curve] = lutFile('o-curve-1d.cube');

  await dropOn(win, mediaRow(win, 'k-red.png'), 0, 'v1');
  await expect(clipIn(win, 'v1', 'k-red.png')).toHaveAttribute('data-at', '0');
  await dropOn(win, mediaRow(win, 'l-blue.png'), 150, 'v1');
  await expect(clipIn(win, 'v1', 'l-blue.png')).toHaveAttribute('data-at', '150');
  // A LUT isn't placed as a clip by Insert.
  await lutRow(win, 'n-warm.cube').locator('.pp-media-main').click();
  await win.getByTestId('timeline-screen').click();
  await key(win, 'Insert');
  await expect(win.getByTestId('message')).toContainText("A LUT isn't a clip");
  await expect(row(win, 'v1').locator('[data-testid="clip"]')).toHaveCount(2);

  await goToFrame(win, 15);
  await win.getByTestId('tab-clip').click();
  await clipIn(win, 'v1', 'k-red.png').click({ position: { x: 60, y: 30 } });
  expect(await middle(win)).toEqual(RED);

  // Chosen in the Colour part: each against the maths, to within two steps in 255.
  const lutSelect = win.getByTestId('colour-lut');
  await lutSelect.scrollIntoViewIfNeeded();
  const check = async (what: string, rgb: number[], ...s: ColourSettings[]) => {
    const got = await middle(win);
    const want = expected(rgb, ...s);
    console.log(`${what}: ${got} (maths ${want})`);
    expect(close(got, want)).toBe(true);
    return got;
  };
  await lutSelect.selectOption(warm);
  const full = await check('3D LUT', RED, { lut: { media: warm } });
  expect(full).not.toEqual(RED);
  await setField(win, 'colour-lut-strength', 50);
  await check('3D LUT at 50%', RED, { lut: { media: warm, strength: 50 } });
  await setField(win, 'colour-lut-strength', 100);
  await setField(win, 'colour-exposure', 1);
  const after = await check('exposure, then the LUT', RED, { exposure: 1, lut: { media: warm } });
  await win.getByTestId('colour-lut-first').check();
  const first = await check('the LUT, then exposure', RED, { exposure: 1, lut: { media: warm, first: true } });
  expect(close(after, first, 1)).toBe(false);
  await win.getByTestId('colour-lut-first').uncheck();
  await setField(win, 'colour-exposure', 0);
  await lutSelect.selectOption(curve);
  await check('1D LUT', RED, { lut: { media: curve } });
  // A look keeps the LUT.
  await win.getByTestId('colour-look-black-and-white').click();
  await expect(lutSelect).toHaveValue(curve);
  await check('a look and the 1D LUT', RED, { saturation: 0, contrast: 10, lut: { media: curve } });
  // Put back takes everything off, the LUT too.
  await win.getByTestId('colour-reset').click();
  await expect(lutSelect).toHaveValue('');
  expect(await middle(win)).toEqual(RED);

  // Dropped on the blue clip, then on the track where there's no clip: for all of Video 1.
  await dropOn(win, lutRow(win, 'n-warm.cube'), 200, 'v1');
  await expect(win.getByTestId('message')).toContainText('n-warm.cube is on the clip');
  await goToFrame(win, 165);
  await check('3D LUT dropped on the blue clip', BLUE, { lut: { media: warm } });
  await dropOn(win, lutRow(win, 'o-curve-1d.cube'), 600, 'v1');
  await expect(win.getByTestId('message')).toContainText('o-curve-1d.cube is on all of Video 1');
  await check('the clip’s LUT, then the track’s', BLUE, { lut: { media: warm } }, { lut: { media: curve } });
  await goToFrame(win, 15);
  await check('the track’s LUT on the red clip', RED, { lut: { media: curve } });
  // One undo step takes the track's LUT off again; redo puts it back.
  await win.getByTestId('timeline-screen').click();
  await key(win, 'Control+z');
  expect(await middle(win)).toEqual(RED);
  await key(win, 'Control+y');

  // Saved and opened again: the same.
  const dir = tempDir();
  await saveAs(app, win, path.join(dir, 'LUTs.pphant'));
  const saved = parseProject(readFileSync(path.join(dir, 'LUTs.pphant'), 'utf8'));
  expect(saved.ok && saved.project.tracks.find((t) => t.id === 'v1')?.colour).toEqual({ lut: { media: curve } });

  // The export matches the preview.
  const preview: number[][] = [];
  for (const f of [15, 165]) {
    await goToFrame(win, f);
    preview.push(await middle(win));
  }
  await menu(app, 'export');
  const dialog = win.getByTestId('export-dialog');
  await expect(dialog.getByRole('button', { name: 'Export', exact: true })).toBeEnabled({ timeout: 10_000 });
  await dialog.getByRole('button', { name: 'Export', exact: true }).click();
  await expect(dialog.getByTestId('export-done')).toBeVisible({ timeout: 120_000 });
  const r = readBack(path.join(dir, 'LUTs.mp4'), false, [[0.5, 0.5]]);
  const out = [15, 165].map((f) => r.video!.colours![f][0]);
  console.log(`preview ${preview.map((c) => `(${c})`).join(' ')}, export ${out.map((c) => `(${c})`).join(' ')}`);
  out.forEach((c, i) => expect(close(c, preview[i], 8)).toBe(true));

  expect(await blockedRequests(app)).toEqual([]);
  await closeApp(app);
  // The LUT files (and every other fixture) are unchanged.
  expect(hashes(FIXTURES)).toEqual(before);
});

test('LUTs: damaged files are refused plainly; a moved LUT is offline, Find file links it again, and exporting waits for it', async ({}, info) => {
  test.setTimeout(240_000);
  const root = tempDir();
  const looks = path.join(root, 'Looks');
  mkdirSync(looks);
  const lutPath = path.join(looks, 'n-warm.cube');
  copyFileSync(fx('n-warm.cube'), lutPath);
  const checksum = hashes(looks)['n-warm.cube'];
  const { app, win } = await launch(info.project.name);
  await newProject(win);

  // Damaged, too big, and wrongly encoded: plain messages, and the app keeps working.
  await importFiles(app, win, ['q-cut-short.cube', 'r-utf16.cube', 's-huge.cube', 'k-red.png'].map(fx));
  const message = win.getByTestId('message');
  await expect(message).toContainText('Added k-red.png to the project. 3 files were not added.', { timeout: 30_000 });
  await message.getByText('Details').click();
  await expect(message).toContainText('q-cut-short.cube: This LUT file is cut short or damaged');
  await expect(message).toContainText('r-utf16.cube: This LUT file is saved in a text encoding');
  await expect(message).toContainText('s-huge.cube: This LUT is too big');
  await expect(win.getByTestId('media-count')).toHaveText('1 file');

  // A LUT from a project folder, chosen in the Colour part.
  await dropOn(win, mediaRow(win, 'k-red.png'), 0, 'v1');
  await importFiles(app, win, [lutPath]);
  await expect(lutRow(win, 'n-warm.cube')).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
  const warm = await idOf(win, 'n-warm.cube');
  LUTS[warm] = lutFile('n-warm.cube');
  await win.getByTestId('tab-clip').click();
  await clipIn(win, 'v1', 'k-red.png').click({ position: { x: 60, y: 30 } });
  await win.getByTestId('colour-lut').scrollIntoViewIfNeeded();
  await win.getByTestId('colour-lut').selectOption(warm);
  await goToFrame(win, 15);
  const graded = await middle(win);
  expect(close(graded, expected(RED, { lut: { media: warm } }))).toBe(true);
  const projectFile = path.join(root, 'Edit', 'Moved LUT.pphant');
  await saveAs(app, win, projectFile);
  await menu(app, 'close-project');

  // Moved: offline, drawn without it, and exporting waits.
  const moved = path.join(root, 'Looks', 'renamed look.cube');
  renameSync(lutPath, moved);
  await answerDialogs(app, { open: [projectFile], messageResponse: 0 });
  await menu(app, 'open-project');
  await expect(lutRow(win, 'n-warm.cube')).toHaveAttribute('data-state', 'offline', { timeout: 30_000 });
  await goToFrame(win, 15);
  expect(await middle(win)).toEqual(RED);
  await win.getByTestId('tab-clip').click();
  await clipIn(win, 'v1', 'k-red.png').click({ position: { x: 60, y: 30 } });
  await expect(win.getByTestId('colour-lut-offline')).toBeVisible();
  await menu(app, 'export');
  const dialog = win.getByTestId('export-dialog');
  await expect(dialog.getByTestId('export-missing')).toContainText('n-warm.cube');
  await expect(dialog.getByRole('button', { name: 'Export', exact: true })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Cancel' }).click();

  // Find file: linked again, and the picture has its LUT back.
  await win.getByRole('tab', { name: /Project media/ }).click();
  await answerDialogs(app, { open: [moved] });
  await lutRow(win, 'n-warm.cube').getByRole('button', { name: 'Find file…' }).click();
  await expect(win.getByTestId('message')).toContainText('renamed look.cube is linked again.');
  await expect(lutRow(win, 'renamed look.cube')).toHaveAttribute('data-state', 'ready');
  await goToFrame(win, 15);
  expect(close(await middle(win), graded, 0)).toBe(true);
  await menu(app, 'export');
  await expect(dialog.getByRole('button', { name: 'Export', exact: true })).toBeEnabled({ timeout: 10_000 });
  await dialog.getByRole('button', { name: 'Export', exact: true }).click();
  await expect(dialog.getByTestId('export-done')).toBeVisible({ timeout: 120_000 });

  // Removing the LUT takes it off the clip, in one undo step.
  await dialog.getByRole('button', { name: /Close|Done/ }).first().click();
  await win.getByRole('tab', { name: /Project media/ }).click();
  await lutRow(win, 'renamed look.cube').getByRole('button', { name: /Remove/ }).click();
  await expect(win.getByTestId('message')).toContainText('and took it off the clip or track it was on');
  expect(await middle(win)).toEqual(RED);
  await win.getByTestId('timeline-screen').click();
  await key(win, 'Control+z');
  await expect(lutRow(win, 'renamed look.cube')).toBeVisible();

  expect(await blockedRequests(app)).toEqual([]);
  await closeApp(app);
  // Only ever read.
  expect(hashes(looks)['renamed look.cube']).toBe(checksum);
});
