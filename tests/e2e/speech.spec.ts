import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { blockedRequests, closeApp, FIXTURES, hashes, importFiles, launch, newProject } from './helpers';

// Stop 3f: captions from speech (docs/Plan_Phase3.md section 4). Spoken test sentences, made with
// Windows' own text-to-speech by the fixtures script, come back with their words (allowing for
// small mistakes) at the right times, within a few frames. Cancel stops it straight away and
// leaves the timeline as it was. And nothing is fetched from anywhere while it runs.

const fx = (name: string) => path.join(FIXTURES, name);
const SPEECH: { seconds: number; sentences: { text: string; start: number; end: number }[] } = JSON.parse(readFileSync(fx('manifest.json'), 'utf8')).speech['w-speech.wav'];
const FPS = 30;
/** Captions start and end within this many frames of the speech. */
const FRAMES = 3;

const row = (win: Page, id: string) => win.getByTestId('timeline').locator(`[data-track="${id}"]`);
const clipIn = (win: Page, track: string, name: string) => row(win, track).locator(`[data-testid="clip"][data-name="${name}"]`);

async function importAll(app: ElectronApplication, win: Page, names: string[]) {
  await importFiles(app, win, names.map(fx));
  for (const n of names) await expect(win.getByTestId('media-list').locator(`[data-name="${n}"]`)).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
}

async function dropOn(win: Page, name: string, frame: number, track: string) {
  const zoom = Number(await win.getByTestId('timeline').getAttribute('data-zoom'));
  const r = (await row(win, track).boundingBox())!;
  const t = (await win.getByTestId('timeline').boundingBox())!;
  await win
    .getByTestId('media-list')
    .locator(`[data-name="${name}"]`)
    .locator('.pp-media-main')
    .dragTo(win.getByTestId('timeline'), { targetPosition: { x: Math.max(1, frame * zoom), y: r.y - t.y + r.height / 2 } });
  await expect(clipIn(win, track, name)).toBeVisible();
}

/** Each caption on a track, as [start, end, text], in frames. */
async function cues(win: Page, track: string): Promise<[number, number, string][]> {
  return row(win, track)
    .locator('[data-testid="clip"]')
    .evaluateAll((els) =>
      els.map((e) => {
        const d = (e as HTMLElement).dataset;
        return [Number(d.at), Number(d.at) + Number(d.out) - Number(d.in), d.caption ?? ''] as [number, number, string];
      }),
    );
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9' ]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

/** Word mistakes (left out, added or wrong) between what was said and what was heard, as a share of the words said. */
function wordErrors(said: string[], heard: string[]): number {
  const d = Array.from({ length: said.length + 1 }, (_, i) => Array.from({ length: heard.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= said.length; i++) for (let j = 1; j <= heard.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (said[i - 1] === heard[j - 1] ? 0 : 1));
  return d[said.length][heard.length] / said.length;
}

/**
 * The captions against the sentences said, `offset` seconds into the timeline: every sentence's
 * words come back, and its first caption starts (and last one ends) within 3 frames of the speech.
 */
function checkAgainstSpeech(got: [number, number, string][], offset: number) {
  const said = SPEECH.sentences.flatMap((s) => norm(s.text));
  const heard = got.flatMap((c) => norm(c[2]));
  const errors = wordErrors(said, heard);
  console.log(`speech: ${got.length} captions, ${(errors * 100).toFixed(1)}% of words wrong`);
  // Allowing for small mistakes: at most 1 word in 20.
  expect(errors).toBeLessThanOrEqual(0.05);
  const starts: number[] = [];
  const ends: number[] = [];
  for (const s of SPEECH.sentences) {
    const start = Math.round((s.start + offset) * FPS);
    const end = Math.round((s.end + offset) * FPS);
    // The captions during this sentence.
    const mine = got.filter((c) => c[1] > start && c[0] < end);
    expect(mine.length, `captions during "${s.text}"`).toBeGreaterThan(0);
    starts.push(mine[0][0] - start);
    ends.push(mine.at(-1)![1] - end);
  }
  console.log(`speech: starts off by ${starts.join(' ')} frames; ends off by ${ends.join(' ')} frames`);
  for (const d of [...starts, ...ends]) expect(Math.abs(d)).toBeLessThanOrEqual(FRAMES);
  // Captions never overlap.
  for (let i = 1; i < got.length; i++) expect(got[i][0]).toBeGreaterThanOrEqual(got[i - 1][1]);
}

async function startFromTrackMenu(win: Page, track: string) {
  await win.locator(`[data-track-head="${track}"]`).click({ button: 'right' });
  await win.getByTestId('track-menu').getByTestId('menu-speech').click();
  await expect(win.getByTestId('speech-dialog')).toBeVisible();
}

test('captions from speech: the words come back at the right times, with nothing fetched from anywhere', async ({}, info) => {
  test.setTimeout(240_000);
  const before = hashes(FIXTURES);
  const { app, win } = await launch(info.project.name);
  // Cross-origin isolated, so the model can use several threads.
  expect(await win.evaluate(() => self.crossOriginIsolated)).toBe(true);
  await newProject(win);
  await importAll(app, win, ['w-speech.wav']);
  await dropOn(win, 'w-speech.wav', 0, 'a1');
  await startFromTrackMenu(win, 'a1');
  const dialog = win.getByTestId('speech-dialog');
  await expect(dialog.getByTestId('speech-mix')).toBeChecked();
  await expect(dialog.getByTestId('speech-clip')).toHaveCount(0);
  await expect(dialog.getByTestId('speech-language')).toHaveValue('');
  await expect(dialog.getByTestId('speech-length')).toContainText(`${Math.floor(SPEECH.seconds / 60)}:`);
  await dialog.getByTestId('speech-start').click();
  await expect(dialog).toBeHidden();
  const strip = win.getByTestId('speech-strip');
  await expect(strip).toBeVisible();
  // You can keep working meanwhile: the playhead moves, and the timeline answers.
  await win.getByTestId('show-timeline').click();
  await win.getByLabel('Position').fill('90');
  await expect(win.getByTestId('timeline-screen')).toHaveAttribute('data-frame', '90');
  await expect(strip).toHaveAttribute('data-stage', 'listening', { timeout: 60_000 });
  await expect(strip).toBeHidden({ timeout: 120_000 });
  await expect(win.getByTestId('message')).toContainText('from speech, in English, on a new caption track, From speech');
  await expect(win.locator('[data-track-head="cc1"]')).toHaveAttribute('data-language', 'en');
  await expect(win.locator('[data-track-head="cc1"]')).toContainText('From speech');
  checkAgainstSpeech(await cues(win, 'cc1'), 0);
  // One step to undo.
  await win.getByTestId('timeline').focus();
  await win.keyboard.press('Control+z');
  await expect(win.locator('[data-track-head="cc1"]')).toHaveCount(0);
  await expect(clipIn(win, 'a1', 'w-speech.wav')).toBeVisible();
  expect(await blockedRequests(app)).toEqual([]);
  await closeApp(app);
  expect(hashes(FIXTURES)).toEqual(before);
});

test('captions from one clip, chosen in its menu, land where the clip is; the language chosen is used', async ({}, info) => {
  test.setTimeout(240_000);
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  await importAll(app, win, ['w-speech.wav', 'g-tone.wav']);
  await win.locator('[data-track-head="a1"]').click({ button: 'right' });
  await win.getByTestId('track-menu').getByTestId('menu-add-sound-track').click();
  // The speech 3 seconds in, and a steady tone on the other sound track: only the clip is heard.
  await dropOn(win, 'w-speech.wav', 90, 'a1');
  await dropOn(win, 'g-tone.wav', 0, 'a2');
  await clipIn(win, 'a1', 'w-speech.wav').click({ button: 'right' });
  await win.getByTestId('clip-menu').getByTestId('menu-speech-clip').click();
  const dialog = win.getByTestId('speech-dialog');
  await expect(dialog.getByTestId('speech-clip')).toBeChecked();
  await dialog.getByTestId('speech-language').selectOption('en');
  await dialog.getByTestId('speech-start').click();
  await expect(win.getByTestId('speech-strip')).toBeHidden({ timeout: 150_000 });
  await expect(win.getByTestId('message')).toContainText('in English');
  checkAgainstSpeech(await cues(win, 'cc1'), 3);
  expect(await blockedRequests(app)).toEqual([]);
  await closeApp(app);
});

test('Cancel stops it straight away and leaves the timeline as it was', async ({}, info) => {
  test.setTimeout(180_000);
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  await importAll(app, win, ['w-speech.wav']);
  await dropOn(win, 'w-speech.wav', 0, 'a1');
  const tracks = async () => win.getByTestId('track-head').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.trackHead));
  const before = await tracks();
  await startFromTrackMenu(win, 'a1');
  await win.getByTestId('speech-dialog').getByTestId('speech-start').click();
  const strip: Locator = win.getByTestId('speech-strip');
  await expect(strip).toHaveAttribute('data-stage', 'listening', { timeout: 60_000 });
  const t0 = Date.now();
  await strip.getByTestId('speech-cancel').click();
  await expect(strip).toBeHidden();
  const ms = Date.now() - t0;
  console.log(`speech: cancelled in ${ms} ms`);
  expect(ms).toBeLessThan(1000);
  await expect(win.getByTestId('message')).toContainText('Nothing was added');
  expect(await tracks()).toEqual(before);
  // Nothing turns up later either.
  await win.waitForTimeout(3000);
  expect(await tracks()).toEqual(before);
  // And it can be started again.
  await startFromTrackMenu(win, 'a1');
  await win.getByTestId('speech-dialog').getByRole('button', { name: 'Cancel' }).click();
  expect(await blockedRequests(app)).toEqual([]);
  await closeApp(app);
});
