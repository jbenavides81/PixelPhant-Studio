import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test';
import path from 'node:path';
import { answerDialogs, blockedRequests, closeApp, FIXTURES, hashes, importFiles, launch, menu, newProject, tempDir } from './helpers';
import { readBack } from './readBack';

// Stop 2a: several tracks (docs/Plan_Phase2.md, section 2.1).

const fx = (name: string) => path.join(FIXTURES, name);
const key = (win: Page, k: string) => win.keyboard.press(k);

async function importAll(app: ElectronApplication, win: Page, names: string[]) {
  await importFiles(app, win, names.map(fx));
  await expect(win.getByTestId('media-count')).toHaveText(names.length === 1 ? '1 file' : `${names.length} files`, { timeout: 30_000 });
  for (const n of names) await expect(win.getByTestId('media-list').locator(`[data-name="${n}"]`)).toHaveAttribute('data-state', 'ready');
}

const row = (win: Page, id: string) => win.getByTestId('timeline').locator(`[data-track="${id}"]`);
const head = (win: Page, id: string) => win.locator(`[data-track-head="${id}"]`);
const headNames = (win: Page) => win.getByTestId('track-name').allTextContents();
const clipIn = (win: Page, track: string, name: string) => row(win, track).locator(`[data-testid="clip"][data-name="${name}"]`);

/** Drops a file from Project media onto the timeline at a frame, on the row with this track id. */
async function dropOn(win: Page, name: string, frame: number, track: string) {
  const zoom = Number(await win.getByTestId('timeline').getAttribute('data-zoom'));
  // A row below the ones in view is scrolled to first (the ruler stays at the top).
  await row(win, track).scrollIntoViewIfNeeded();
  const r = (await row(win, track).boundingBox())!;
  const t = (await win.getByTestId('timeline').boundingBox())!;
  await win
    .getByTestId('media-list')
    .locator(`[data-name="${name}"]`)
    .locator('.pp-media-main')
    .dragTo(win.getByTestId('timeline'), { targetPosition: { x: Math.max(1, frame * zoom), y: r.y - t.y + r.height / 2 } });
}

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

async function goToFrame(win: Page, frame: number) {
  await win.getByTestId('show-timeline').click();
  await win.getByLabel('Position').fill(String(frame));
  await expect(win.getByTestId('timeline-screen')).toHaveAttribute('data-frame', String(frame));
  await win.getByTestId('timeline-screen').click();
}

/** The timeline picture's colour at a point below the number blocks, once it has stopped changing. */
async function settledPixel(win: Page): Promise<number[]> {
  await expect(win.getByTestId('timeline-screen')).toHaveAttribute('data-rate', '0');
  const read = () =>
    win.evaluate(() => {
      const c = document.querySelector<HTMLCanvasElement>('[data-testid="timeline-canvas"]')!;
      return [...c.getContext('2d')!.getImageData(Math.floor(c.width * 0.45), Math.floor(c.height * 0.7), 1, 1).data.slice(0, 3)];
    });
  let last = '';
  for (let i = 0; i < 40; i++) {
    await win.waitForTimeout(50);
    const now = JSON.stringify(await read());
    if (now === last) return JSON.parse(now);
    last = now;
  }
  return JSON.parse(last);
}

const near = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]) <= 3);

test('tracks by mouse: add one, drag a clip up (its sound follows), rename, reorder, hide, lock, remove and undo', async ({}, info) => {
  test.setTimeout(120_000);
  const before = hashes(FIXTURES);
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  await importAll(app, win, ['a-1080p30.mp4', 'i-still.png']);
  expect(await headNames(win)).toEqual(['Video 1', 'Sound 1']);
  await dropOn(win, 'a-1080p30.mp4', 0, 'v1');
  await expect(clipIn(win, 'v1', 'a-1080p30.mp4')).toHaveAttribute('data-at', '0');

  // Add a video track: it goes on top.
  await win.getByTestId('add-track').click();
  await win.getByTestId('track-menu').getByTestId('menu-add-video-track').click();
  expect(await headNames(win)).toEqual(['Video 2', 'Video 1', 'Sound 1']);

  // Drag the picture up onto Video 2: its sound goes to Sound 2, which is added.
  const from = await centre(clipIn(win, 'v1', 'a-1080p30.mp4'));
  const to = await centre(row(win, 'v2'));
  await mouseDrag(win, from, { x: from.x, y: to.y });
  await expect(clipIn(win, 'v2', 'a-1080p30.mp4')).toHaveAttribute('data-at', '0');
  await expect(clipIn(win, 'a2', 'a-1080p30.mp4')).toHaveAttribute('data-at', '0');
  expect(await headNames(win)).toEqual(['Video 2', 'Video 1', 'Sound 1', 'Sound 2']);
  // One undo step puts it back, and the track added for its sound goes too.
  await key(win, 'Control+z');
  await expect(clipIn(win, 'v1', 'a-1080p30.mp4')).toHaveCount(1);
  expect(await headNames(win)).toEqual(['Video 2', 'Video 1', 'Sound 1']);
  await key(win, 'Control+y');
  await expect(clipIn(win, 'v2', 'a-1080p30.mp4')).toHaveCount(1);

  // A picture on Video 1, under it.
  await dropOn(win, 'i-still.png', 0, 'v1');
  await expect(clipIn(win, 'v1', 'i-still.png')).toHaveAttribute('data-at', '0');
  await goToFrame(win, 15);
  const top = await settledPixel(win);

  // Hide Video 2: the picture under it shows.
  await head(win, 'v2').getByTestId('track-hidden').click();
  await expect(row(win, 'v2')).toHaveAttribute('data-hidden', 'true');
  const under = await settledPixel(win);
  expect(near(under, top)).toBe(false);
  await head(win, 'v2').getByTestId('track-hidden').click();
  expect(near(await settledPixel(win), top)).toBe(true);

  // Rename Video 2 by double-clicking its name.
  await head(win, 'v2').getByTestId('track-name').dblclick();
  await win.getByTestId('track-rename').fill('Overlay Ω');
  await key(win, 'Enter');
  expect(await headNames(win)).toEqual(['Overlay Ω', 'Video 1', 'Sound 1', 'Sound 2']);

  // Move it down, from its menu: now the picture is on top.
  await head(win, 'v2').getByTestId('track-menu-button').click();
  await win.getByTestId('track-menu').getByTestId('menu-track-down').click();
  expect(await headNames(win)).toEqual(['Video 2', 'Overlay Ω', 'Sound 1', 'Sound 2']);
  expect(near(await settledPixel(win), under)).toBe(true);

  // Lock it: its clip can't be selected or moved.
  await head(win, 'v2').getByTestId('track-lock').click();
  await expect(row(win, 'v2')).toHaveAttribute('data-locked', 'true');
  const locked = clipIn(win, 'v2', 'a-1080p30.mp4');
  const at = await centre(locked);
  await mouseDrag(win, at, { x: at.x + 120, y: at.y });
  await expect(win.getByTestId('message')).toContainText('Overlay Ω is locked');
  await expect(locked).toHaveAttribute('data-at', '0');
  await expect(locked).not.toHaveAttribute('data-selected', 'true');
  await head(win, 'v2').getByTestId('track-lock').click();

  // Remove Sound 2 from its menu: its clip goes, and the picture is no longer linked. Undo brings it back.
  await head(win, 'a2').click({ button: 'right' });
  await win.getByTestId('track-menu').getByTestId('menu-remove-track').click();
  await expect(win.getByTestId('message')).toContainText('Removed Sound 2 and its clip. Press Ctrl+Z to undo.');
  expect(await headNames(win)).toEqual(['Video 2', 'Overlay Ω', 'Sound 1']);
  await expect(clipIn(win, 'v2', 'a-1080p30.mp4')).toHaveAttribute('data-linked', '');
  await key(win, 'Control+z');
  await expect(clipIn(win, 'a2', 'a-1080p30.mp4')).toHaveCount(1);
  await expect(clipIn(win, 'v2', 'a-1080p30.mp4')).not.toHaveAttribute('data-linked', '');


  expect(await blockedRequests(app)).toEqual([]);
  await closeApp(app);
  expect(hashes(FIXTURES)).toEqual(before);
});

test('tracks by keyboard: Alt+Up and Alt+Down move clips between tracks; the track menu, F2 and Alt+arrows on a header', async ({}, info) => {
  test.setTimeout(90_000);
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  await importAll(app, win, ['a-1080p30.mp4']);
  await win.getByTestId('media-list').locator('[data-name="a-1080p30.mp4"]').locator('.pp-media-main').click();
  await key(win, 'Insert');
  const picture = clipIn(win, 'v1', 'a-1080p30.mp4');
  await expect(picture).toHaveCount(1);

  // Select it, then Alt+Up: up to Video 2, and its sound to Sound 2.
  await picture.focus();
  await key(win, 'Enter');
  await expect(picture).toHaveAttribute('data-selected', 'true');
  await key(win, 'Alt+ArrowUp');
  await expect(clipIn(win, 'v2', 'a-1080p30.mp4')).toHaveCount(1);
  await expect(clipIn(win, 'a2', 'a-1080p30.mp4')).toHaveCount(1);
  await key(win, 'Alt+ArrowDown');
  await expect(clipIn(win, 'v1', 'a-1080p30.mp4')).toHaveCount(1);
  await expect(clipIn(win, 'a1', 'a-1080p30.mp4')).toHaveCount(1);
  // Not below track 1.
  await key(win, 'Alt+ArrowDown');
  await expect(win.getByTestId('message')).toContainText("can't move down a track");

  // The track menu on Sound 1's header, by keyboard: add a sound track.
  await head(win, 'a1').focus();
  await key(win, 'Shift+F10');
  const m = win.getByTestId('track-menu');
  await expect(m.getByTestId('menu-rename-track')).toBeFocused();
  while (!(await m.getByTestId('menu-add-sound-track').evaluate((e) => e === document.activeElement))) await key(win, 'ArrowDown');
  await key(win, 'Enter');
  await expect(m).toHaveCount(0);
  // Moving the clip up added Video 2 and Sound 2, which stay; this is Sound 3.
  expect(await headNames(win)).toEqual(['Video 2', 'Video 1', 'Sound 1', 'Sound 2', 'Sound 3']);

  // F2 renames; Escape leaves the name as it was.
  const second = win.locator('[data-track-head][data-kind="audio"]').nth(1);
  await second.focus();
  await key(win, 'F2');
  await expect(win.getByTestId('track-rename')).toBeFocused();
  await win.keyboard.type('Music');
  await key(win, 'Escape');
  await expect(second.getByTestId('track-name')).toHaveText('Sound 2');
  await second.focus();
  await key(win, 'F2');
  await win.keyboard.type('Music');
  await key(win, 'Enter');
  await expect(second.getByTestId('track-name')).toHaveText('Music');

  // Alt+Up on its header moves it above Sound 1 (it becomes sound track 1).
  await win.locator('[data-track-head][data-kind="audio"]', { hasText: 'Music' }).focus();
  await key(win, 'Alt+ArrowUp');
  expect(await headNames(win)).toEqual(['Video 2', 'Video 1', 'Music', 'Sound 2', 'Sound 3']);
  // The clips stay on their own track: the sound is now on the second sound track.
  await expect(win.locator('[data-testid="track-audio"][data-number="2"]').getByTestId('clip')).toHaveCount(1);

  // Lock by keyboard: the lock button, then Enter.
  await head(win, 'v1').getByTestId('track-lock').focus();
  await key(win, 'Enter');
  await expect(row(win, 'v1')).toHaveAttribute('data-locked', 'true');
  // Ctrl+A leaves out clips on locked tracks, and their partners can't be deleted with them.
  await win.getByTestId('timeline-screen').click();
  await key(win, 'Control+a');
  await expect(clipIn(win, 'v1', 'a-1080p30.mp4')).not.toHaveAttribute('data-selected', 'true');
  await key(win, 'Delete');
  await expect(clipIn(win, 'v1', 'a-1080p30.mp4')).toHaveCount(1);
  await expect(win.locator('[data-testid="track-audio"][data-number="2"]').getByTestId('clip')).toHaveCount(1);

  expect(await blockedRequests(app)).toEqual([]);
  await closeApp(app);
});

const db = (v: number) => 20 * Math.log10(v);
/** g-tone.wav's loudest samples: round(0.2 × 32767) / 32768; j-tone-loud.wav's: round(0.5 × 32767) / 32768. */
const G = Math.round(0.2 * 32767) / 32768;
const J = Math.round(0.5 * 32767) / 32768;

test('two sound tracks: each has its own fader, mute, solo and pan, and the export mixes both like the preview', async ({}, info) => {
  test.setTimeout(180_000);
  const before = hashes(FIXTURES);
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  await importAll(app, win, ['g-tone.wav', 'j-tone-loud.wav']);
  await win.getByTestId('add-track').click();
  await win.getByTestId('track-menu').getByTestId('menu-add-sound-track').click();
  // g on Sound 1 from 0 to 3 s; j on Sound 2 from 3 s to 6 s.
  await dropOn(win, 'g-tone.wav', 0, 'a1');
  await dropOn(win, 'j-tone-loud.wav', 90, 'a2');
  await expect(clipIn(win, 'a1', 'g-tone.wav')).toHaveAttribute('data-at', '0');
  await expect(clipIn(win, 'a2', 'j-tone-loud.wav')).toHaveAttribute('data-at', '90');

  // Sound 2: 6 dB down, and all the way to the left.
  await win.getByRole('tab', { name: 'Mixer' }).click();
  await expect(win.getByTestId('strip-a1').getByRole('heading')).toHaveText('Sound 1');
  await expect(win.getByTestId('strip-a2').getByRole('heading')).toHaveText('Sound 2');
  await win.getByTestId('fader-a2').focus();
  for (let i = 0; i < 12; i++) await key(win, 'ArrowDown');
  await expect(win.getByTestId('level-a2')).toHaveText('−6.0 dB');
  await win.getByTestId('pan-a2').focus();
  await key(win, 'Home');
  await expect(win.getByTestId('pan-value-a2')).toHaveText('Left 100');

  // Playing in j's part: the meters read the level that was set, within 0.1 dB.
  const meter = async (id: string) => {
    const v = await win.getByTestId(`meter-${id}`).getAttribute('data-peak-db');
    return v === '-inf' ? -Infinity : Number(v);
  };
  const close = (id: string, expected: number) => expect.poll(async () => Math.abs((await meter(id)) - expected), { timeout: 5_000 }).toBeLessThan(0.1);
  await goToFrame(win, 120);
  await key(win, 'Space');
  await expect(win.getByTestId('timeline-screen')).toHaveAttribute('data-rate', '1');
  await close('a2', db(J) - 6);
  await close('master', db(J) - 6);
  const preview = await meter('master');
  // Solo Sound 1: nothing plays here. Mute Sound 2: the same.
  await win.getByTestId('solo-a1').click();
  await expect.poll(() => meter('master')).toBeLessThan(-60);
  await win.getByTestId('solo-a1').click();
  await close('master', db(J) - 6);
  await win.getByTestId('mute-a2').click();
  await expect.poll(() => meter('master')).toBeLessThan(-60);
  await win.getByTestId('mute-a2').click();
  await key(win, 'k');

  // The export mixes both tracks, as the preview does.
  const dir = tempDir();
  await answerDialogs(app, { saveAs: path.join(dir, 'Two tracks.pphant'), messageResponse: 0 });
  await menu(app, 'save-project');
  await expect(win.getByTestId('save-state')).toHaveText('All changes saved');
  await answerDialogs(app, { messageResponse: 1 });
  await menu(app, 'export');
  const dialog = win.getByTestId('export-dialog');
  await expect(dialog.getByRole('button', { name: 'Export', exact: true })).toBeEnabled({ timeout: 10_000 });
  await dialog.getByRole('button', { name: 'Export', exact: true }).click();
  await expect(dialog.getByTestId('export-done')).toBeVisible({ timeout: 120_000 });
  const r = readBack(path.join(dir, 'Two tracks.mp4'));
  const a = r.audio!;
  const peak = (side: number[], from: number, to: number) => Math.max(...side.slice(from * 100, to * 100));
  // 0.5–2.5 s: g on both sides. 3.5–5.5 s: j, 6 dB down, on the left only.
  const g = [peak(a.peaks, 0.5, 2.5), peak(a.peaksRight, 0.5, 2.5)];
  const j = [peak(a.peaks, 3.5, 5.5), peak(a.peaksRight, 3.5, 5.5)];
  console.log(`export: g ${g.map((v) => db(v).toFixed(2))} dB (set ${db(G).toFixed(2)}), j ${j.map((v) => db(v).toFixed(2))} dB (set ${(db(J) - 6).toFixed(2)} and silent); preview ${preview.toFixed(2)} dB`);
  for (const v of g) expect(Math.abs(db(v) - db(G))).toBeLessThan(0.1);
  expect(Math.abs(db(j[0]) - (db(J) - 6))).toBeLessThan(0.1);
  expect(Math.abs(db(j[0]) - preview)).toBeLessThan(0.1);
  expect(j[1]).toBeLessThan(0.001);

  expect(await blockedRequests(app)).toEqual([]);
  await closeApp(app);
  expect(hashes(FIXTURES)).toEqual(before);
});
