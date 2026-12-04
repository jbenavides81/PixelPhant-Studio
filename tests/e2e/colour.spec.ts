import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import path from 'node:path';
import { applyColour, LOOKS, type ColourSettings } from '../../src/shared/colour';
import { answerDialogs, blockedRequests, closeApp, dragOntoTimeline, FIXTURES, expectSpeed, hashes, importFiles, launch, menu, newProject, tempDir } from './helpers';
import { readBack } from './readBack';

// Stop 3a: colour adjustments (docs/Plan_Phase3.md, section 2.1): each setting in the preview
// against the maths in src/shared/colour.ts, looks, wheels, track colour, before and after, copy
// and paste, and the export matching the preview, through a crossfade.

const fx = (name: string) => path.join(FIXTURES, name);
const key = (win: Page, k: string) => win.keyboard.press(k);
/** k-red.png is one colour all over: 200, 40, 40; l-blue.png 40, 60, 200. */
const RED = [200, 40, 40];
const BLUE = [40, 60, 200];

async function importAll(app: ElectronApplication, win: Page, names: string[]) {
  await importFiles(app, win, names.map(fx));
  await expect(win.getByTestId('media-count')).toHaveText(names.length === 1 ? '1 file' : `${names.length} files`, { timeout: 30_000 });
  for (const n of names) await expect(win.getByTestId('media-list').locator(`[data-name="${n}"]`)).toHaveAttribute('data-state', 'ready');
}

const row = (win: Page, id: string) => win.getByTestId('timeline').locator(`[data-track="${id}"]`);
const clipIn = (win: Page, track: string, name: string) => row(win, track).locator(`[data-testid="clip"][data-name="${name}"]`);

async function dropOn(win: Page, name: string, frame: number, track: string) {
  await win.getByRole('tab', { name: /Project media/ }).click();
  await row(win, track).scrollIntoViewIfNeeded();
  const r = (await row(win, track).boundingBox())!;
  const t = (await win.getByTestId('timeline').boundingBox())!;
  await dragOntoTimeline(win, win.getByTestId('media-list').locator(`[data-name="${name}"]`).locator('.pp-media-main'), frame, r.y - t.y + r.height / 2);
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

/** What the maths says a colour becomes, 0 to 255. */
const expected = (rgb: number[], ...s: (ColourSettings | undefined)[]) => applyColour([rgb[0] / 255, rgb[1] / 255, rgb[2] / 255], ...s).map((v) => Math.round(v * 255));
const close = (a: number[], b: number[], within = 2) => a.every((v, i) => Math.abs(v - b[i]) <= within);

test('colour: each setting matches the maths, looks, wheels, a track’s colour, before and after, copy and paste, and the export matches the preview through a crossfade', async ({}, info) => {
  test.setTimeout(300_000);
  const before = hashes(FIXTURES);
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  await importAll(app, win, ['k-red.png', 'l-blue.png']);
  await dropOn(win, 'k-red.png', 0, 'v1');
  await expect(clipIn(win, 'v1', 'k-red.png')).toHaveAttribute('data-at', '0');
  await dropOn(win, 'l-blue.png', 150, 'v1');
  await expect(clipIn(win, 'v1', 'l-blue.png')).toHaveAttribute('data-at', '150');
  await goToFrame(win, 15);
  await win.getByTestId('tab-clip').click();
  await clipIn(win, 'v1', 'k-red.png').click({ position: { x: 60, y: 30 } });
  await expect(win.getByTestId('clip-panel-name')).toHaveText('k-red.png');
  // No colour settings: exactly as it is.
  expect(await middle(win)).toEqual(RED);
  await expect(win.getByTestId('colour')).toHaveAttribute('data-neutral', 'true');

  // Each setting on its own, typed, against the maths (one step in 255 for rounding, one for the picture).
  const cases: [ColourSettings, [string, number][]][] = [
    [{ exposure: 1 }, [['colour-exposure', 1]]],
    [{ contrast: 50 }, [['colour-contrast', 50]]],
    [{ saturation: 0 }, [['colour-saturation', 0]]],
    [{ temperature: 60 }, [['colour-temperature', 60]]],
    [{ tint: -40 }, [['colour-tint', -40]]],
    [{ shadows: { level: 40 } }, [['colour-shadows-level', 40]]],
    [{ highlights: { level: -30 } }, [['colour-highlights-level', -30]]],
    [
      { midtones: { hue: 240, amount: 80 } },
      [
        ['colour-midtones-hue', 240],
        ['colour-midtones-amount', 80],
      ],
    ],
  ];
  for (const [settings, fields] of cases) {
    for (const [id, v] of fields) await setField(win, id, v);
    const got = await middle(win);
    const want = expected(RED, settings);
    console.log(`${JSON.stringify(settings)}: ${got} (maths ${want})`);
    expect(close(got, want)).toBe(true);
    await win.getByTestId('colour-reset').click();
    expect(await middle(win)).toEqual(RED);
  }

  // A wheel by keyboard: Up twice is 10% towards red (the colour at 0 degrees).
  const wheel = win.getByTestId('colour-highlights-wheel');
  await wheel.scrollIntoViewIfNeeded();
  await wheel.focus();
  await key(win, 'ArrowUp');
  await key(win, 'ArrowUp');
  await key(win, 'ArrowRight');
  await expect(wheel).toHaveAttribute('data-amount', '10');
  await expect(wheel).toHaveAttribute('data-hue', '5');
  expect(close(await middle(win), expected(RED, { highlights: { hue: 5, amount: 10 } }))).toBe(true);
  await key(win, 'Delete');
  await expect(wheel).toHaveAttribute('data-amount', '0');

  // A look, and one undo step puts it back.
  await win.getByTestId('colour-look-black-and-white').click();
  const bw = await middle(win);
  expect(close(bw, expected(RED, LOOKS[0].colour))).toBe(true);
  expect(bw[0]).toBe(bw[2]);
  await win.getByTestId('timeline-screen').click();
  await key(win, 'Control+z');
  expect(await middle(win)).toEqual(RED);
  await key(win, 'Control+y');
  expect(close(await middle(win), bw, 0)).toBe(true);

  // The clip's own colour, then the track's on top.
  const clipColour: ColourSettings = { exposure: 0.5, saturation: 60 };
  await win.getByTestId('colour-reset').click();
  await setField(win, 'colour-exposure', 0.5);
  await setField(win, 'colour-saturation', 60);
  await setField(win, 'track-colour-contrast', 30);
  const graded = await middle(win);
  console.log(`clip then track: ${graded} (maths ${expected(RED, clipColour, { contrast: 30 })}; clip only ${expected(RED, clipColour)})`);
  expect(close(graded, expected(RED, clipColour, { contrast: 30 }))).toBe(true);

  // Before and after: no colour on the left of the line; the line moves by keyboard.
  await win.getByTestId('compare').click();
  const line = win.getByTestId('compare-line');
  await expect(line).toHaveAttribute('data-split', '0.500');
  const [left, right] = await pixels(win, [
    [0.1, 0.5],
    [0.9, 0.5],
  ]);
  expect(left).toEqual(RED);
  expect(close(right, graded, 0)).toBe(true);
  await line.focus();
  await key(win, 'ArrowRight');
  await expect(line).toHaveAttribute('data-split', '0.520');
  await key(win, 'Home');
  await expect(line).toHaveAttribute('data-split', '0.000');
  await key(win, 'End');
  expect((await pixels(win, [[0.9, 0.5]]))[0]).toEqual(RED);
  await key(win, 'Home');

  // Copy colour from red, paste onto blue (Ctrl+Alt+C and Ctrl+Alt+V), then a crossfade between them.
  await clipIn(win, 'v1', 'k-red.png').click({ position: { x: 60, y: 30 } });
  await key(win, 'Control+Alt+c');
  await expect(win.getByTestId('message')).toContainText('Colour copied');
  await clipIn(win, 'v1', 'l-blue.png').click({ position: { x: 60, y: 30 } });
  await key(win, 'Control+Alt+v');
  await expect(win.getByTestId('message')).toContainText('Colour pasted');
  await goToFrame(win, 165);
  expect(close(await middle(win), expected(BLUE, clipColour, { contrast: 30 }))).toBe(true);
  await goToFrame(win, 148);
  await win.getByTestId('timeline-screen').click();
  await key(win, 'Control+t');
  await expect(clipIn(win, 'v1', 'l-blue.png')).toHaveAttribute('data-at', '120');
  const frames = [110, 125, 135, 145, 160];
  const preview: number[][] = [];
  for (const f of frames) {
    await goToFrame(win, f);
    preview.push(await middle(win));
  }
  console.log(`preview through the crossfade: ${preview.map((c) => `(${c})`).join(' ')}`);

  // Exported with before and after still on: the export never has it.
  const dir = tempDir();
  await answerDialogs(app, { saveAs: path.join(dir, 'Colour.pphant'), messageResponse: 0 });
  await menu(app, 'save-project');
  await expect(win.getByTestId('save-state')).toHaveText('All changes saved');
  await menu(app, 'export');
  const dialog = win.getByTestId('export-dialog');
  await expect(dialog.getByRole('button', { name: 'Export', exact: true })).toBeEnabled({ timeout: 10_000 });
  await dialog.getByRole('button', { name: 'Export', exact: true }).click();
  await expect(dialog.getByTestId('export-done')).toBeVisible({ timeout: 120_000 });
  const r = readBack(path.join(dir, 'Colour.mp4'), false, [
    [0.5, 0.5],
    [0.1, 0.5],
  ]);
  const out = frames.map((f) => r.video!.colours![f]);
  console.log(`export through the crossfade: ${out.map((c) => `(${c[0]})`).join(' ')}`);
  frames.forEach((_, i) => {
    expect(close(out[i][0], preview[i], 8)).toBe(true);
    // Left of where the line was: graded too.
    expect(close(out[i][1], preview[i], 8)).toBe(true);
  });

  expect(await blockedRequests(app)).toEqual([]);
  await closeApp(app);
  expect(hashes(FIXTURES)).toEqual(before);
});

test('colour: a title has colour too, and four 1080p layers and two 4K layers with colour still play smoothly', async ({}, info) => {
  test.setTimeout(300_000);
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  await importAll(app, win, ['a-1080p30.mp4', 'd-4k30.mp4']);
  for (let i = 0; i < 3; i++) {
    await win.getByTestId('add-track').click();
    await win.getByTestId('track-menu').getByTestId('menu-add-video-track').click();
  }
  const quarters = [
    [480, 270],
    [1440, 270],
    [480, 810],
    [1440, 810],
  ];
  for (let n = 1; n <= 4; n++) {
    await dropOn(win, 'a-1080p30.mp4', 0, `v${n}`);
    await win.getByTestId('tab-clip').click();
    await clipIn(win, `v${n}`, 'a-1080p30.mp4').click({ position: { x: 80, y: 30 } });
    await setField(win, 'layer-size', 50);
    await setField(win, 'layer-x', quarters[n - 1][0]);
    await setField(win, 'layer-y', quarters[n - 1][1]);
    await win.getByTestId(`colour-look-${LOOKS[n % LOOKS.length].id}`).click();
    await setField(win, 'track-colour-contrast', 10 * n);
  }
  const play = async (from: number, seconds: number) => {
    await goToFrame(win, from);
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
  console.log(`four 1080p30 layers with colour: ${four.shown} frames shown, ${four.dropped} dropped`);
  expect(four.shown + four.dropped).toBeGreaterThan(0);
  expectSpeed('four 1080p30 layers with colour', () => {
    expect(four.shown).toBeGreaterThan(150);
    expect(four.dropped / (four.shown + four.dropped)).toBeLessThan(0.02);
  });

  await dropOn(win, 'd-4k30.mp4', 400, 'v1');
  await dropOn(win, 'd-4k30.mp4', 400, 'v2');
  for (const t of ['v1', 'v2']) {
    await win.getByTestId('tab-clip').click();
    await clipIn(win, t, 'd-4k30.mp4').click({ position: { x: 80, y: 30 } });
    await win.getByTestId('colour-look-punchy').click();
  }
  const k4 = await play(400, 2.5);
  console.log(`two 4K30 layers with colour: ${k4.shown} frames shown, ${k4.dropped} dropped`);
  expect(k4.shown).toBeGreaterThan(0);
  expectSpeed('two 4K30 layers', () => expect(k4.shown).toBeGreaterThan(30));

  // A title over everything, with the video tracks hidden: its white letters, two stops darker.
  await goToFrame(win, 30);
  await win.getByTestId('timeline-screen').click();
  await key(win, 'Control+Shift+T');
  await expect(win.getByTestId('title-text')).toBeFocused();
  for (const t of ['v1', 'v2', 'v3', 'v4']) await win.locator(`[data-track-head="${t}"]`).getByTestId('track-hidden').click();
  const brightest = async () => {
    await pixels(win, [[0.5, 0.5]]);
    return win.evaluate(() => {
      const c = document.querySelector<HTMLCanvasElement>('[data-testid="timeline-canvas"]')!;
      const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
      let m = 0;
      for (let i = 0; i < d.length; i += 4) m = Math.max(m, d[i], d[i + 1], d[i + 2]);
      return m;
    });
  };
  expect(await brightest()).toBeGreaterThan(250);
  await setField(win, 'colour-exposure', -2);
  await expect(win.getByTestId('colour')).toHaveAttribute('data-neutral', 'false');
  const dark = await brightest();
  console.log(`a white title two stops darker: ${dark} (maths ${expected([255, 255, 255], { exposure: -2 })[0]})`);
  expect(Math.abs(dark - expected([255, 255, 255], { exposure: -2 })[0])).toBeLessThanOrEqual(3);
  expect(await blockedRequests(app)).toEqual([]);
  await closeApp(app);
});
