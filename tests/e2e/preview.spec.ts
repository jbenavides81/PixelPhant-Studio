import { expect, test, type Page } from '@playwright/test';
import { readFileSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { makeBigMp4 } from './bigfile';
import { closeApp, expectSpeed, FIXTURES, goTo, NO_GRAPHICS_CARD, importFiles, launch, newProject, previewFrameNumber, settledFrame, tempDir } from './helpers';

const fx = (name: string) => path.join(FIXTURES, name);
const manifest = JSON.parse(readFileSync(fx('manifest.json'), 'utf8')) as { videos: Record<string, { seconds: number; frames: number; firstFrameNumber: number }> };

async function showInPreview(win: Page, name: string) {
  await win.getByTestId('media-list').locator(`[data-name="${name}"]`).getByRole('button').first().click();
  await expect(win.getByTestId('preview-name')).toHaveText(name);
  // The player has this file loaded (not the one before), and its first picture is up.
  await expect(win.getByTestId('preview-screen')).toHaveAttribute('data-path', new RegExp(`${name.replace('.', '\.')}$`));
  await expect(win.getByTestId('preview-screen')).toHaveAttribute('data-ready', 'true');
}

const key = (win: Page, k: string) => win.keyboard.press(k);

test('frame stepping, start, end and scrubbing land on the exact frame', async ({}, info) => {
  test.setTimeout(120_000);
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  await importFiles(app, win, ['a-1080p30.mp4', 'c-1080p2997.mp4', 'd-4k30.mp4', 'f-1080p30-vp9.webm'].map(fx));
  await expect(win.getByTestId('media-count')).toHaveText('4 files', { timeout: 30_000 });

  await showInPreview(win, 'a-1080p30.mp4');
  expect(await settledFrame(win)).toBe(0);
  await expect(win.getByTestId('timecode')).toHaveText('00:00:00:00');
  for (let i = 0; i < 5; i++) await key(win, 'ArrowRight');
  expect(await settledFrame(win)).toBe(5);
  await expect(win.getByTestId('timecode')).toHaveText('00:00:00:05');
  await key(win, 'ArrowLeft');
  expect(await settledFrame(win)).toBe(4);
  await key(win, 'End');
  expect(await settledFrame(win)).toBe(299);
  await expect(win.getByTestId('timecode')).toHaveText('00:00:09:29');
  await key(win, 'ArrowRight'); // Already on the last frame: stays.
  expect(await settledFrame(win)).toBe(299);
  await key(win, 'Home');
  expect(await settledFrame(win)).toBe(0);
  await key(win, 'ArrowLeft'); // Already on the first frame: stays.
  expect(await settledFrame(win)).toBe(0);
  // Scrubbing to 5 seconds shows frame 150.
  await win.getByLabel('Position').fill('5');
  expect(await settledFrame(win)).toBe(150);

  // 29.97: the last of 90 frames, and stepping back from it.
  await showInPreview(win, 'c-1080p2997.mp4');
  await key(win, 'End');
  expect(await settledFrame(win)).toBe(2089);
  await key(win, 'ArrowLeft');
  expect(await settledFrame(win)).toBe(2088);

  // 4K, drawn scaled to 1920 wide.
  await showInPreview(win, 'd-4k30.mp4');
  for (let i = 0; i < 3; i++) await key(win, 'ArrowRight');
  expect(await settledFrame(win)).toBe(3003);

  // VP9 in WebM.
  await showInPreview(win, 'f-1080p30-vp9.webm');
  await key(win, 'End');
  expect(await settledFrame(win)).toBe(5059);
  await closeApp(app);
});

test('playback is smooth, J/K/L shuttle, and the picture is decoded on the graphics card', async ({}, info) => {
  test.setTimeout(120_000);
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  await importFiles(app, win, ['a-1080p30.mp4', 'd-4k30.mp4'].map(fx));
  await expect(win.getByTestId('media-count')).toHaveText('2 files', { timeout: 30_000 });
  const screen = win.getByTestId('preview-screen');

  for (const [name, seconds] of [['a-1080p30.mp4', 10], ['d-4k30.mp4', 3]] as const) {
    await showInPreview(win, name);
    // On a PC with no graphics card the picture is decoded on the processor instead.
    await expect(screen).toHaveAttribute('data-hardware', NO_GRAPHICS_CARD ? 'false' : 'true');
    await win.getByRole('button', { name: 'Play (Space or L)' }).click();
    await expect(screen).not.toHaveAttribute('data-rate', '0');
    await expect(screen).toHaveAttribute('data-rate', '0', { timeout: (seconds + 10) * 1000 });
    const shown = Number(await screen.getAttribute('data-shown'));
    const dropped = Number(await screen.getAttribute('data-dropped'));
    console.log(`${name}: ${shown} frames shown, ${dropped} dropped`);
    // Phase 0 targets: 1080p30 without dropped frames, 4K30 fewer than 1 in 100.
    expectSpeed(`${name}: frames dropped`, () => expect(dropped / (shown + dropped), name).toBeLessThan(name.startsWith('a') ? 0.005 : 0.01));
    // It plays to the end. (Where frames are dropped, the last one shown can be a few before it.)
    const end = await settledFrame(win);
    expectSpeed(`${name}: ends on its last frame`, () => expect(end).toBe(name.startsWith('a') ? 299 : 3089));
    expect(end).toBeGreaterThan(name.startsWith('a') ? 270 : 3000);
  }

  // J/K/L.
  await showInPreview(win, 'a-1080p30.mp4');
  await key(win, 'l');
  await expect(screen).toHaveAttribute('data-rate', '1');
  await key(win, 'l');
  await expect(screen).toHaveAttribute('data-rate', '2');
  await expect.poll(async () => Number(await screen.getAttribute('data-frame'))).toBeGreaterThan(20);
  await key(win, 'k');
  await expect(screen).toHaveAttribute('data-rate', '0');
  const paused = await settledFrame(win);
  expect(paused).toBeGreaterThan(0);
  await key(win, 'j');
  await expect(screen).toHaveAttribute('data-rate', '-1');
  await win.waitForTimeout(600);
  await key(win, 'k');
  expect(await settledFrame(win)).toBeLessThan(paused);
  await closeApp(app);
});

test('variable-frame-rate video plays at the right speed, and every frame is reachable', async ({}, info) => {
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  await importFiles(app, win, [fx('e-vfr.mp4')]);
  await showInPreview(win, 'e-vfr.mp4');
  const screen = win.getByTestId('preview-screen');
  const length = manifest.videos['e-vfr.mp4'].seconds;
  // Record, inside the page, when the picture first moves and when playback ends.
  await win.evaluate(() => {
    const el = document.querySelector('[data-testid="preview-screen"]')!;
    const w = window as unknown as { __timing: { pressed: number; moved?: number; movedAt?: number; ended?: number } };
    w.__timing = { pressed: performance.now() };
    new MutationObserver(() => {
      const t = Number(el.getAttribute('data-time'));
      if (w.__timing.moved === undefined && t > 0) {
        w.__timing.moved = performance.now();
        w.__timing.movedAt = t;
      }
      if (w.__timing.moved !== undefined && el.getAttribute('data-rate') === '0' && w.__timing.ended === undefined) w.__timing.ended = performance.now();
    }).observe(el, { attributes: true });
  });
  await key(win, 'Space');
  await expect(screen).not.toHaveAttribute('data-rate', '0');
  await expect(screen).toHaveAttribute('data-rate', '0', { timeout: 20_000 });
  const t = await win.evaluate(() => (window as unknown as { __timing: { pressed: number; moved: number; movedAt: number; ended: number } }).__timing);
  const startDelay = (t.moved - t.pressed) / 1000;
  const playedFor = (t.ended - t.moved) / 1000;
  const shouldTake = length - t.movedAt;
  console.log(`e-vfr.mp4: ${length.toFixed(3)} s long; started after ${startDelay.toFixed(3)} s; played ${shouldTake.toFixed(3)} s of video in ${playedFor.toFixed(3)} s`);
  // Plays at the right speed (within 5%), and starts promptly.
  expect(Math.abs(playedFor - shouldTake) / shouldTake).toBeLessThan(0.05);
  expect(startDelay).toBeLessThan(1);
  // Stepping visits every frame in order, whatever its length.
  await key(win, 'Home');
  for (let i = 0; i < 12; i++) {
    expect(await settledFrame(win)).toBe(4000 + i);
    await key(win, 'ArrowRight');
  }
  await closeApp(app);
});

test('sound files show a waveform and play; pictures show and have nothing to play', async ({}, info) => {
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  await importFiles(app, win, ['g-tone.wav', 'h-tone.m4a', 'i-still.png'].map(fx));
  await expect(win.getByTestId('media-count')).toHaveText('3 files', { timeout: 30_000 });
  const screen = win.getByTestId('preview-screen');

  await showInPreview(win, 'g-tone.wav');
  await key(win, 'Space');
  await expect(screen).toHaveAttribute('data-rate', '1');
  await expect.poll(async () => Number(await screen.getAttribute('data-time'))).toBeGreaterThan(0.5);
  await key(win, 'k');
  await expect(screen).toHaveAttribute('data-rate', '0');

  await showInPreview(win, 'h-tone.m4a');
  await key(win, 'End');
  await expect.poll(async () => Number(await screen.getAttribute('data-time'))).toBeGreaterThan(2.9);

  await showInPreview(win, 'i-still.png');
  expect(await previewFrameNumber(win)).toBe(9999);
  await expect(win.getByRole('button', { name: 'Play (Space or L)' })).toBeDisabled();
  await closeApp(app);
});

test('a file over 2 GB opens and seeks correctly through the file bridge', async ({}, info) => {
  test.setTimeout(180_000);
  const dir = tempDir();
  const big = path.join(dir, 'big-over-2GB.mp4');
  const size = makeBigMp4(fx('a-1080p30.mp4'), big, Math.floor(2.3 * 1024 ** 3));
  expect(statSync(big).size).toBe(size);
  expect(size).toBeGreaterThan(2 ** 31);
  const { app, win } = await launch(info.project.name);
  try {
    await newProject(win);
    await importFiles(app, win, [big]);
    const row = win.getByTestId('media-list').locator('[data-name="big-over-2GB.mp4"]');
    await expect(row).toContainText('0:10 · 1920 × 1080 · 30 fps', { timeout: 60_000 });
    await expect(row).toContainText('GB');
    await showInPreview(win, 'big-over-2GB.mp4');
    const started = Date.now();
    await key(win, 'End');
    expect(await settledFrame(win)).toBe(299);
    await win.getByLabel('Position').fill('5');
    expect(await settledFrame(win)).toBe(150);
    // Click away from the slider, which keeps the arrow keys while it has focus.
    await win.getByTestId('preview-screen').click();
    await key(win, 'Home');
    await key(win, 'ArrowRight');
    expect(await settledFrame(win)).toBe(1);
    console.log(`big file: seeks took ${Date.now() - started} ms in all`);
    await goTo(win, 'Start');
    await closeApp(app);
  } finally {
    rmSync(big, { force: true });
  }
});
