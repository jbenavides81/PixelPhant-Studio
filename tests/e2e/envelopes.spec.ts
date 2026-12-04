import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test';
import path from 'node:path';
import { answerDialogs, blockedRequests, closeApp, dragOntoTimeline, FIXTURES, hashes, importFiles, launch, menu, newProject, tempDir } from './helpers';
import { readBack } from './readBack';

// Stop 2c: envelopes (docs/Plan_Phase2.md section 2.3): points over time for volume and pan
// (sound) and opacity (pictures), by mouse and keyboard, in the preview and the export.

const fx = (name: string) => path.join(FIXTURES, name);
const key = (win: Page, k: string) => win.keyboard.press(k);
const db = (v: number) => 20 * Math.log10(v);
/** g-tone.wav's loudest samples: round(0.2 × 32767) / 32768. */
const G = Math.round(0.2 * 32767) / 32768;

async function importAll(app: ElectronApplication, win: Page, names: string[]) {
  await importFiles(app, win, names.map(fx));
  await expect(win.getByTestId('media-count')).toHaveText(names.length === 1 ? '1 file' : `${names.length} files`, { timeout: 30_000 });
  for (const n of names) await expect(win.getByTestId('media-list').locator(`[data-name="${n}"]`)).toHaveAttribute('data-state', 'ready');
}

const row = (win: Page, id: string) => win.getByTestId('timeline').locator(`[data-track="${id}"]`);
const clipIn = (win: Page, track: string, name: string) => row(win, track).locator(`[data-testid="clip"][data-name="${name}"]`);

async function dropOn(win: Page, name: string, frame: number, track: string) {
  const r = (await row(win, track).boundingBox())!;
  const t = (await win.getByTestId('timeline').boundingBox())!;
  await dragOntoTimeline(win, win.getByTestId('media-list').locator(`[data-name="${name}"]`).locator('.pp-media-main'), frame, r.y - t.y + r.height / 2);
}

async function goToFrame(win: Page, frame: number) {
  await win.getByTestId('show-timeline').click();
  await win.getByLabel('Position').fill(String(frame));
  await expect(win.getByTestId('timeline-screen')).toHaveAttribute('data-frame', String(frame));
}

/** Double-clicks a clip `frame` frames from its start, in its middle row. */
async function doubleClickAt(win: Page, clip: Locator, frame: number) {
  const zoom = Number(await win.getByTestId('timeline').getAttribute('data-zoom'));
  const b = (await clip.boundingBox())!;
  await win.mouse.dblclick(b.x + frame * zoom + 1, b.y + b.height * 0.7);
}

const pointsOf = async (clip: Locator) => ((await clip.getByTestId('envelope').getAttribute('data-points')) ?? '').split(' ').filter(Boolean);

async function exportTo(app: ElectronApplication, win: Page, name: string): Promise<string> {
  const dir = tempDir();
  await answerDialogs(app, { saveAs: path.join(dir, `${name}.pphant`), messageResponse: 0 });
  await menu(app, 'save-project');
  await expect(win.getByTestId('save-state')).toHaveText('All changes saved');
  await answerDialogs(app, { messageResponse: 1 });
  await menu(app, 'export');
  const dialog = win.getByTestId('export-dialog');
  await expect(dialog.getByRole('button', { name: 'Export', exact: true })).toBeEnabled({ timeout: 10_000 });
  await dialog.getByRole('button', { name: 'Export', exact: true }).click();
  await expect(dialog.getByTestId('export-done')).toBeVisible({ timeout: 120_000 });
  await dialog.getByRole('button', { name: 'Close' }).click();
  return path.join(dir, `${name}.mp4`);
}

test('a volume envelope: double-click to add points, drag and arrow keys, Delete, Insert; the meter and the export follow it', async ({}, info) => {
  test.setTimeout(240_000);
  const before = hashes(FIXTURES);
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  await importAll(app, win, ['g-tone.wav']);
  await dropOn(win, 'g-tone.wav', 0, 'a1');
  const clip = clipIn(win, 'a1', 'g-tone.wav');
  await expect(clip).toHaveAttribute('data-at', '0');

  // Envelopes: Volume, from the choice above the timeline. The clip shows a dashed line at 0 dB.
  await win.getByTestId('envelope-choice').selectOption('volume');
  await expect(clip.getByTestId('envelope')).toHaveAttribute('data-env', 'volume');
  await expect(clip.getByTestId('gain-line')).toHaveCount(0);
  // Double-click at frames 30 and 60: points on the line, at 0 dB.
  await doubleClickAt(win, clip, 30);
  await doubleClickAt(win, clip, 60);
  await expect.poll(() => pointsOf(clip)).toEqual(['30:0', '60:0']);
  // The second point down to −12 dB with the keyboard (half a dB a press; Shift: 5 dB).
  const second = clip.getByTestId('env-point').nth(1);
  await second.focus();
  await key(win, 'Shift+ArrowDown');
  await key(win, 'Shift+ArrowDown');
  for (let i = 0; i < 4; i++) await key(win, 'ArrowDown');
  await expect.poll(() => pointsOf(clip)).toEqual(['30:0', '60:-12']);
  await expect(second).toHaveAttribute('aria-valuetext', '−12.0 dB');
  // Left and Right move it a frame (the playhead stays).
  await key(win, 'ArrowRight');
  await key(win, 'ArrowLeft');
  await expect.poll(() => pointsOf(clip)).toEqual(['30:0', '60:-12']);

  // Drag the first point up with the mouse, showing its value; one undo step puts it back.
  const first = clip.getByTestId('env-point').first();
  const b = (await first.boundingBox())!;
  await win.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await win.mouse.down();
  await win.mouse.move(b.x + b.width / 2, b.y - 6, { steps: 4 });
  await expect(clip.getByTestId('clip-value')).toHaveText(/^Volume \+\d+\.\d dB$/);
  await win.mouse.up();
  await expect.poll(async () => Number((await pointsOf(clip))[0].split(':')[1])).toBeGreaterThan(0);
  await win.getByTestId('timeline-screen').click();
  await key(win, 'Control+z');
  await expect.poll(() => pointsOf(clip)).toEqual(['30:0', '60:-12']);

  // Insert adds a point at the playhead on the selected clip; Delete removes the selected point.
  await goToFrame(win, 45);
  await clip.click({ position: { x: 30, y: 30 } });
  await key(win, 'Insert');
  await expect.poll(() => pointsOf(clip)).toEqual(['30:0', '45:-6', '60:-12']);
  await expect(clip.getByTestId('env-point').nth(1)).toHaveAttribute('data-selected', 'true');
  await key(win, 'Delete');
  await expect.poll(() => pointsOf(clip)).toEqual(['30:0', '60:-12']);
  // The clip itself is still there.
  await expect(clip).toHaveCount(1);
  // C twice on the first point: the slope between the points is Fast (quick at first, then settling).
  await clip.getByTestId('env-point').first().focus();
  await key(win, 'c');
  await key(win, 'c');
  await expect(clip.getByTestId('envelope')).toHaveAttribute('data-shapes', 'fast');

  // Playing after frame 60: the meter reads 12 dB down, within 0.1 dB.
  await win.getByRole('tab', { name: 'Mixer' }).click();
  await goToFrame(win, 66);
  await win.getByTestId('preview-name').click();
  await key(win, 'Space');
  const meter = async () => {
    const v = await win.getByTestId('meter-a1').getAttribute('data-peak-db');
    return v === '-inf' ? -Infinity : Number(v);
  };
  await expect.poll(async () => Math.abs((await meter()) - (db(G) - 12)), { timeout: 5_000 }).toBeLessThan(0.1);
  const preview = await meter();
  await key(win, 'k');

  // The export: 0 dB before frame 30; on the Fast slope, 1 − 0.75² of the way down a quarter of
  // the way along (−5.25 dB at frame 37.5) and 1 − 0.5² half way (−9 dB at frame 45); −12 dB after 60.
  const file = await exportTo(app, win, 'Volume envelope');
  const a = readBack(file).audio!;
  const peak = (from: number, to: number) => db(Math.max(...a.peaks.slice(Math.round(from * 100), Math.round(to * 100))));
  const early = peak(0.2, 0.9);
  const quarter = peak(1.25, 1.26);
  const slope = peak(1.5, 1.51);
  const late = peak(2.2, 2.9);
  console.log(
    `export: ${early.toFixed(2)}, ${quarter.toFixed(2)}, ${slope.toFixed(2)}, ${late.toFixed(2)} dB (set ${db(G).toFixed(2)}, ${(db(G) - 5.25).toFixed(2)}, ${(db(G) - 9).toFixed(2)}, ${(db(G) - 12).toFixed(2)}); preview ${preview.toFixed(2)}`,
  );
  expect(Math.abs(early - db(G))).toBeLessThan(0.1);
  expect(Math.abs(quarter - (db(G) - 5.25))).toBeLessThan(0.2);
  expect(Math.abs(slope - (db(G) - 9))).toBeLessThan(0.2);
  expect(Math.abs(late - (db(G) - 12))).toBeLessThan(0.1);
  expect(Math.abs(late - preview)).toBeLessThan(0.1);

  // The clip menu removes the whole envelope.
  await clip.click({ button: 'right', position: { x: 10, y: 10 } });
  await win.getByTestId('clip-menu').getByTestId('menu-clear-volume').click();
  await expect.poll(() => pointsOf(clip)).toEqual([]);
  // E goes through the choices: Pan, Opacity, Off.
  await win.getByTestId('timeline-screen').click();
  await key(win, 'e');
  await expect(win.getByTestId('envelope-choice')).toHaveValue('pan');
  await key(win, 'e');
  await key(win, 'e');
  await expect(win.getByTestId('envelope-choice')).toHaveValue('off');
  await expect(clip.getByTestId('gain-line')).toHaveCount(1);

  expect(await blockedRequests(app)).toEqual([]);
  await closeApp(app);
  expect(hashes(FIXTURES)).toEqual(before);
});

test('a pan envelope sweeps the sound from left to right, in the export', async ({}, info) => {
  test.setTimeout(180_000);
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  await importAll(app, win, ['g-tone.wav']);
  await dropOn(win, 'g-tone.wav', 0, 'a1');
  const clip = clipIn(win, 'a1', 'g-tone.wav');
  await win.getByTestId('envelope-choice').selectOption('pan');
  // Points at the start and the end (Insert at the playhead), then all the way left and right.
  // (The clip is clicked after moving the playhead, so the keys go to the timeline, not the Position box.)
  await goToFrame(win, 0);
  await clip.click({ position: { x: 30, y: 30 } });
  await key(win, 'Insert');
  await goToFrame(win, 89);
  await clip.click({ position: { x: 30, y: 30 } });
  await key(win, 'Insert');
  await expect.poll(() => pointsOf(clip)).toEqual(['0:0', '89:0']);
  const [p0, p1] = [clip.getByTestId('env-point').nth(0), clip.getByTestId('env-point').nth(1)];
  await p0.focus();
  await key(win, 'Shift+ArrowUp');
  await key(win, 'Shift+ArrowUp');
  await p1.focus();
  await key(win, 'Shift+ArrowDown');
  await key(win, 'Shift+ArrowDown');
  await expect.poll(() => pointsOf(clip)).toEqual(['0:-100', '89:100']);
  await expect(p0).toHaveAttribute('aria-valuetext', 'Left 100');

  const a = readBack(await exportTo(app, win, 'Pan envelope')).audio!;
  const at = (side: number[], s: number) => Math.max(...side.slice(Math.round(s * 100), Math.round(s * 100) + 2));
  console.log(`start L ${at(a.peaks, 0.05)} R ${at(a.peaksRight, 0.05)}; middle L ${at(a.peaks, 1.48)} R ${at(a.peaksRight, 1.48)}; end L ${at(a.peaks, 2.9)} R ${at(a.peaksRight, 2.9)}`);
  // Left only at the start, both full in the middle (the centre leaves it as it is), right only at the end.
  expect(Math.abs(db(at(a.peaks, 0.05)) - db(G))).toBeLessThan(0.15);
  expect(at(a.peaksRight, 0.05)).toBeLessThan(0.02);
  expect(Math.abs(db(at(a.peaks, 1.48)) - db(G))).toBeLessThan(0.2);
  expect(Math.abs(db(at(a.peaksRight, 1.48)) - db(G))).toBeLessThan(0.2);
  expect(at(a.peaks, 2.9)).toBeLessThan(0.02);
  expect(Math.abs(db(at(a.peaksRight, 2.9)) - db(G))).toBeLessThan(0.15);
  await closeApp(app);
});

test('an opacity envelope fades a picture in on the exact frames, in the preview and the export', async ({}, info) => {
  test.setTimeout(180_000);
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  await importAll(app, win, ['a-1080p30.mp4']);
  await dropOn(win, 'a-1080p30.mp4', 0, 'v1');
  const clip = clipIn(win, 'v1', 'a-1080p30.mp4');
  await win.getByTestId('envelope-choice').selectOption('opacity');
  // Sound clips show no opacity line.
  await expect(clipIn(win, 'a1', 'a-1080p30.mp4').getByTestId('envelope')).toHaveCount(0);
  await doubleClickAt(win, clip, 0);
  await doubleClickAt(win, clip, 30);
  await expect.poll(() => pointsOf(clip)).toEqual(['0:100', '30:100']);
  // The first point down to 0% (Shift: 10 a press).
  await clip.getByTestId('env-point').first().focus();
  for (let i = 0; i < 10; i++) await key(win, 'Shift+ArrowDown');
  await expect.poll(() => pointsOf(clip)).toEqual(['0:0', '30:100']);

  const pixel = async () => {
    await expect(win.getByTestId('timeline-screen')).toHaveAttribute('data-rate', '0');
    let last = '';
    for (let i = 0; i < 40; i++) {
      await win.waitForTimeout(50);
      const now = JSON.stringify(
        await win.evaluate(() => {
          const c = document.querySelector<HTMLCanvasElement>('[data-testid="timeline-canvas"]')!;
          return [...c.getContext('2d')!.getImageData(Math.floor(c.width * 0.45), Math.floor(c.height * 0.7), 1, 1).data.slice(0, 3)];
        }),
      );
      if (now === last) return JSON.parse(now) as number[];
      last = now;
    }
    return JSON.parse(last) as number[];
  };
  // Frame 0 black, frame 15 half as bright as frame 15 without the envelope, frame 30 as it is.
  await goToFrame(win, 0);
  expect(Math.max(...(await pixel()))).toBeLessThanOrEqual(2);
  await goToFrame(win, 15);
  const half = await pixel();
  // Near the clip's top at frame 10, where the line is low down: away from it and the fade handle at any zoom
  // (right-clicking the line opens its shape menu instead).
  const zoom = Number(await win.getByTestId('timeline').getAttribute('data-zoom'));
  await clip.click({ button: 'right', position: { x: 10 * zoom, y: 6 } });
  await win.getByTestId('clip-menu').getByTestId('menu-clear-opacity').click();
  const full = await pixel();
  for (let i = 0; i < 3; i++) expect(Math.abs(half[i] - full[i] * 0.5)).toBeLessThanOrEqual(2);
  await win.getByTestId('timeline-screen').click();
  await key(win, 'Control+z');
  await expect.poll(() => pointsOf(clip)).toEqual(['0:0', '30:100']);
  expect(await pixel()).toEqual(half);

  // The export: frame 15 matches the preview.
  const r = readBack(await exportTo(app, win, 'Opacity envelope'), false, [[0.45, 0.7]]);
  console.log(`export frame 15 ${r.video!.colours![15][0]}; preview ${half}`);
  expect(r.video!.colours![15][0].every((v, i) => Math.abs(v - half[i]) <= 8)).toBe(true);
  expect(Math.max(...r.video!.colours![0][0])).toBeLessThanOrEqual(8);
  await closeApp(app);
});

// docs/Plan_EnvelopeCurves.md: a shape for each section, and envelopes that are easy to find.
test('envelopes are easy to find, and each section between points can be curved or held, in the preview and the export', async ({}, info) => {
  test.setTimeout(180_000);
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  await importAll(app, win, ['a-1080p30.mp4']);
  await dropOn(win, 'a-1080p30.mp4', 0, 'v1');
  const clip = clipIn(win, 'v1', 'a-1080p30.mp4');
  const sound = clipIn(win, 'a1', 'a-1080p30.mp4');
  const choice = win.getByTestId('envelope-choice');
  const shapes = async () => (await clip.getByTestId('envelope').getAttribute('data-shapes')) ?? '';
  await expect(choice).toHaveValue('off');
  await expect(win.getByTestId('envelope-note')).toHaveCount(0);

  // The clip menu: Show the opacity envelope. The choice above the timeline follows, and a
  // first-time note says how to add points.
  await clip.click({ button: 'right', position: { x: 60, y: 6 } });
  const showItem = win.getByTestId('clip-menu').getByTestId('menu-show-opacity');
  await expect(showItem).toHaveAttribute('aria-checked', 'false');
  await showItem.click();
  await expect(choice).toHaveValue('opacity');
  await expect(clip.getByTestId('envelope')).toHaveAttribute('data-env', 'opacity');
  await expect(win.getByTestId('envelope-note')).toContainText('double-click the line');

  // Two points; the note goes once a point is added.
  await doubleClickAt(win, clip, 0);
  await doubleClickAt(win, clip, 30);
  await expect.poll(() => pointsOf(clip)).toEqual(['0:100', '30:100']);
  await expect(win.getByTestId('envelope-note')).toHaveCount(0);
  const first = clip.getByTestId('env-point').first();
  await first.focus();
  for (let i = 0; i < 10; i++) await key(win, 'Shift+ArrowDown');
  await expect.poll(() => pointsOf(clip)).toEqual(['0:0', '30:100']);
  expect(await shapes()).toBe('straight');

  // Right-click a point: its section's shape menu. Hold.
  await first.click({ button: 'right', position: { x: 8, y: 5 } }); // its visible half, at the clip's very start
  const sectionMenu = win.getByTestId('section-menu');
  await expect(sectionMenu.getByTestId('section-straight')).toHaveAttribute('aria-checked', 'true');
  await expect(sectionMenu.getByTestId('menu-remove-point')).toBeVisible();
  await sectionMenu.getByTestId('section-hold').click();
  await expect.poll(shapes).toBe('hold');
  // C goes on through the shapes: Straight, then Smooth.
  await first.focus();
  await key(win, 'c');
  await expect.poll(shapes).toBe('straight');
  await key(win, 'c');
  await expect.poll(shapes).toBe('smooth');
  // The last point has no section after it.
  await clip.getByTestId('env-point').nth(1).focus();
  await key(win, 'c');
  await expect.poll(shapes).toBe('smooth');
  // Shift+F10 on a point opens its menu too.
  await first.focus();
  await key(win, 'Shift+F10');
  await expect(win.getByTestId('section-menu').getByTestId('section-smooth')).toHaveAttribute('aria-checked', 'true');
  await key(win, 'Escape');

  // Right-click the line itself, half way along: a Smooth section is at 50% there.
  const zoom = Number(await win.getByTestId('timeline').getAttribute('data-zoom'));
  const box = (await clip.boundingBox())!;
  await win.mouse.click(box.x + 15 * zoom, box.y + box.height * 0.5, { button: 'right' });
  await expect(win.getByTestId('section-menu').getByTestId('section-smooth')).toHaveAttribute('aria-checked', 'true');
  await win.getByTestId('section-menu').getByTestId('section-fast').click();
  await expect.poll(shapes).toBe('fast');
  // One undo step each.
  await win.getByTestId('timeline-screen').click();
  await key(win, 'Control+z');
  await expect.poll(shapes).toBe('smooth');

  // Envelopes off: a small mark on the clip says it has one, and clicking it shows it.
  await choice.selectOption('off');
  const mark = clip.getByTestId('clip-envmark');
  await expect(mark).toHaveAttribute('data-kinds', 'opacity');
  await expect(sound.getByTestId('clip-envmark')).toHaveCount(0);
  await mark.click();
  await expect(choice).toHaveValue('opacity');
  await expect(mark).toHaveCount(0);

  // The Clip tab: Opacity over time, with its points and a button to hide or show it.
  await clip.click({ position: { x: 60, y: 6 } });
  await win.getByRole('tab', { name: 'Clip' }).click();
  const row = win.getByTestId('env-row-opacity');
  await expect(row).toHaveAttribute('data-points', '2');
  await expect(row).toContainText('2 points');
  await row.getByTestId('env-show-opacity').click();
  await expect(choice).toHaveValue('off');
  await row.getByTestId('env-show-opacity').click();
  await expect(choice).toHaveValue('opacity');

  // The Mixer: Volume and Pan over time for the selected clip's sound.
  await win.getByRole('tab', { name: 'Mixer' }).click();
  const mixerClip = win.getByTestId('mixer-clip');
  await expect(mixerClip.getByTestId('env-row-volume')).toContainText('None yet');
  await mixerClip.getByTestId('env-show-pan').click();
  await expect(choice).toHaveValue('pan');
  await expect(sound.getByTestId('envelope')).toHaveAttribute('data-env', 'pan');
  await choice.selectOption('opacity');

  // Hold: black until frame 30, then the picture at once, in the preview and the export.
  await first.click({ button: 'right', position: { x: 8, y: 5 } }); // its visible half, at the clip's very start
  await win.getByTestId('section-menu').getByTestId('section-hold').click();
  await expect.poll(shapes).toBe('hold');
  const pixel = async () => {
    await expect(win.getByTestId('timeline-screen')).toHaveAttribute('data-rate', '0');
    let last = '';
    for (let i = 0; i < 40; i++) {
      await win.waitForTimeout(50);
      const now = JSON.stringify(
        await win.evaluate(() => {
          const c = document.querySelector<HTMLCanvasElement>('[data-testid="timeline-canvas"]')!;
          return [...c.getContext('2d')!.getImageData(Math.floor(c.width * 0.45), Math.floor(c.height * 0.7), 1, 1).data.slice(0, 3)];
        }),
      );
      if (now === last) return JSON.parse(now) as number[];
      last = now;
    }
    return JSON.parse(last) as number[];
  };
  await goToFrame(win, 29);
  expect(Math.max(...(await pixel()))).toBeLessThanOrEqual(2);
  await goToFrame(win, 30);
  const shown = await pixel();
  expect(Math.max(...shown)).toBeGreaterThan(20);
  const r = readBack(await exportTo(app, win, 'Hold envelope'), false, [[0.45, 0.7]]);
  const colours = r.video!.colours!;
  console.log(`export frames 15, 29, 30: ${colours[15][0]} / ${colours[29][0]} / ${colours[30][0]}; preview 30 ${shown}`);
  expect(Math.max(...colours[15][0])).toBeLessThanOrEqual(8);
  expect(Math.max(...colours[29][0])).toBeLessThanOrEqual(8);
  expect(colours[30][0].every((v, i) => Math.abs(v - shown[i]) <= 8)).toBe(true);
  await closeApp(app);
});
