import { expect, test, type Locator, type Page } from '@playwright/test';
import path from 'node:path';
import { blockedRequests, closeApp, FIXTURES, hashes, importFiles, launch, newProject } from './helpers';

// Stop 1c2: levels and fades (docs/Plan_Mixing.md, step B).

const fx = (name: string) => path.join(FIXTURES, name);
const key = (win: Page, k: string) => win.keyboard.press(k);

async function importAll(app: Parameters<typeof importFiles>[0], win: Page, names: string[]) {
  await importFiles(app, win, names.map(fx));
  await expect(win.getByTestId('media-count')).toHaveText(names.length === 1 ? '1 file' : `${names.length} files`, { timeout: 30_000 });
  for (const n of names) await expect(win.getByTestId('media-list').locator(`[data-name="${n}"]`)).toHaveAttribute('data-state', 'ready');
}

const mediaRow = (win: Page, name: string) => win.getByTestId('media-list').locator(`[data-name="${name}"]`).locator('.pp-media-main');
const clipNamed = (win: Page, kind: 'video' | 'audio', name: string, n = 0) => win.getByTestId(`track-${kind}`).locator(`[data-name="${name}"]`).nth(n);

async function dropMedia(win: Page, name: string, frame: number, kind: 'video' | 'audio' = 'video') {
  const zoom = Number(await win.getByTestId('timeline').getAttribute('data-zoom'));
  await mediaRow(win, name).dragTo(win.getByTestId('timeline'), { targetPosition: { x: Math.max(1, frame * zoom), y: kind === 'video' ? 60 : 118 } });
}

async function goToFrame(win: Page, frame: number) {
  await win.getByTestId('show-timeline').click();
  await win.getByLabel('Position').fill(String(frame));
  await expect(win.getByTestId('timeline-screen')).toHaveAttribute('data-frame', String(frame));
  await win.getByTestId('timeline-screen').click();
}

/** Drags with the real mouse, in small steps, and checks something while still holding it. */
async function mouseDrag(win: Page, from: { x: number; y: number }, to: { x: number; y: number }, during?: () => Promise<void>) {
  await win.mouse.move(from.x, from.y);
  await win.mouse.down();
  await win.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 });
  await win.mouse.move(to.x, to.y, { steps: 6 });
  if (during) await during();
  await win.mouse.up();
}

async function centre(l: Locator) {
  // Scrolled into view first, as you would in a small window.
  await l.scrollIntoViewIfNeeded();
  const b = (await l.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

/** The colour of the timeline's picture at a point in the colour field (below the number blocks). */
function pixel(win: Page): Promise<number[]> {
  return win.evaluate(() => {
    const c = document.querySelector<HTMLCanvasElement>('[data-testid="timeline-canvas"]')!;
    return [...c.getContext('2d')!.getImageData(Math.floor(c.width * 0.45), Math.floor(c.height * 0.7), 1, 1).data.slice(0, 3)];
  });
}

/** The picture once it has stopped changing. */
async function settledPixel(win: Page): Promise<number[]> {
  await expect(win.getByTestId('timeline-screen')).toHaveAttribute('data-rate', '0');
  let last = '';
  for (let i = 0; i < 40; i++) {
    await win.waitForTimeout(50);
    const now = JSON.stringify(await pixel(win));
    if (now === last) return JSON.parse(now);
    last = now;
  }
  return JSON.parse(last);
}

const meterDb = async (win: Page, id: string) => {
  const v = await win.getByTestId(`meter-${id}`).getAttribute('data-peak-db');
  return v === '-inf' ? -Infinity : Number(v);
};

/** The g-tone.wav fixture's loudest samples: round(0.2 × 32767) / 32768. */
const TONE_DB = 20 * Math.log10(Math.round(0.2 * 32767) / 32768);

test('the mixer: levels measured while playing match what was set within 0.1 dB; mute; one undo step per drag', async ({}, info) => {
  test.setTimeout(90_000);
  const { app, win } = await launch(info.project.name);
  const before = hashes(FIXTURES);
  await newProject(win);
  await importAll(app, win, ['g-tone.wav']);
  await dropMedia(win, 'g-tone.wav', 0, 'audio');
  const clip = clipNamed(win, 'audio', 'g-tone.wav');
  await expect(clip).toHaveAttribute('data-at', '0');

  // The clip's level, by keyboard: 6 dB down.
  await clip.click({ position: { x: 60, y: 36 } });
  for (let i = 0; i < 6; i++) await key(win, 'Control+ArrowDown');
  await expect(clip).toHaveAttribute('data-gain', '-6');
  await expect(win.getByTestId('message')).toContainText('Clip level −6.0 dB');

  // The master fader, by keyboard: 3 dB down (0.5 dB a step).
  await win.getByRole('tab', { name: 'Mixer' }).click();
  const master = win.getByTestId('fader-master');
  await master.focus();
  for (let i = 0; i < 6; i++) await key(win, 'ArrowDown');
  await expect(win.getByTestId('level-master')).toHaveText('−3.0 dB');

  // The preview volume never changes the mix: turn it down, and the meters must not move.
  await win.getByTestId('preview-volume-slider').fill('50');

  // Play, and measure.
  await goToFrame(win, 15);
  await key(win, 'Space');
  const screen = win.getByTestId('timeline-screen');
  await expect(screen).toHaveAttribute('data-rate', '1');
  const near = (id: string, expected: number) => expect.poll(async () => Math.abs((await meterDb(win, id)) - expected), { timeout: 5_000 }).toBeLessThan(0.1);
  await near('a1', TONE_DB - 6);
  await near('master', TONE_DB - 6 - 3);
  console.log(`measured: track ${await meterDb(win, 'a1')} dB (set ${(TONE_DB - 6).toFixed(2)}), master ${await meterDb(win, 'master')} dB (set ${(TONE_DB - 9).toFixed(2)})`);

  // Moving a fader while playing changes the sound at once, without stopping playback.
  await master.focus();
  await key(win, 'ArrowUp');
  await key(win, 'ArrowUp');
  await expect(screen).toHaveAttribute('data-rate', '1');
  await near('master', TONE_DB - 6 - 2);

  // Mute silences the track.
  await win.getByTestId('mute-a1').click();
  await expect(win.getByTestId('mute-a1')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => meterDb(win, 'master')).toBeLessThan(-60);
  await win.getByTestId('mute-a1').click();
  await near('master', TONE_DB - 6 - 2);
  await key(win, 'k');

  // A fader dragged with the mouse is one undo step, however far it moves.
  const track = win.getByTestId('fader-a1');
  await track.scrollIntoViewIfNeeded();
  const b = (await track.boundingBox())!;
  await mouseDrag(win, { x: b.x + b.width / 2, y: b.y + b.height * 0.17 }, { x: b.x + b.width / 2, y: b.y + b.height * 0.6 });
  const dragged = await win.getByTestId('level-a1').textContent();
  expect(dragged).toMatch(/^−\d+\.\d dB$/);
  await win.getByTestId('timeline-screen').click();
  await key(win, 'Control+z');
  await expect(win.getByTestId('level-a1')).toHaveText('0.0 dB');
  await expect(win.getByTestId('level-master')).toHaveText('−2.0 dB');
  // A double-click puts a fader back to 0 dB.
  await master.dblclick();
  await expect(win.getByTestId('level-master')).toHaveText('0.0 dB');

  expect(hashes(FIXTURES)).toEqual(before);
  expect(await blockedRequests(app)).toEqual([]);
  await closeApp(app);
});

test('fades: drag a handle or use Shift+[ and Shift+]; pictures fade to black on the exact frames; shapes; undo', async ({}, info) => {
  test.setTimeout(90_000);
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  await importAll(app, win, ['a-1080p30.mp4']);
  await dropMedia(win, 'a-1080p30.mp4', 0);
  const v = clipNamed(win, 'video', 'a-1080p30.mp4');
  const a = clipNamed(win, 'audio', 'a-1080p30.mp4');
  await expect(v).toHaveAttribute('data-at', '0');

  // The picture at frame 15 with no fade, to compare with.
  await goToFrame(win, 15);
  const full = await settledPixel(win);
  expect(Math.max(...full)).toBeGreaterThan(60);

  // Drag the fade-in handle 30 frames in (2 pixels a frame at this zoom). The value shows while dragging.
  const zoom = Number(await win.getByTestId('timeline').getAttribute('data-zoom'));
  const h = await centre(v.getByTestId('fade-in-handle'));
  await mouseDrag(win, h, { x: h.x + 30 * zoom, y: h.y }, async () => {
    await expect(v.getByTestId('clip-value')).toHaveText('Fade in 1.00 s (30 frames)');
  });
  await expect(v).toHaveAttribute('data-fade-in', '30');
  // Only the picture: the sound has its own fades (docs/Plan_SplitEdits.md).
  await expect(a).toHaveAttribute('data-fade-in', '0');
  await expect(v).toHaveAttribute('data-fade-in-shape', 'smooth');

  // Frame 0 is black; frame 15 (half way, smooth) is half as bright; frame 30 is as it was.
  await goToFrame(win, 0);
  expect(Math.max(...(await settledPixel(win)))).toBeLessThanOrEqual(2);
  await goToFrame(win, 15);
  const half = await settledPixel(win);
  for (let i = 0; i < 3; i++) expect(Math.abs(half[i] - full[i] * 0.5)).toBeLessThanOrEqual(2);
  await goToFrame(win, 30);
  const after = await settledPixel(win);
  await goToFrame(win, 15);

  // The clip menu, by right-click: the fade-in's shape.
  await v.click({ button: 'right', position: { x: 120, y: 30 } });
  const menu = win.getByTestId('clip-menu');
  await expect(menu).toBeVisible();
  await expect(menu.getByTestId('fade-in-smooth')).toHaveAttribute('aria-checked', 'true');
  await expect(menu.getByTestId('fade-out-linear')).toBeDisabled();
  await menu.getByTestId('fade-in-linear').click();
  await expect(menu).toHaveCount(0);
  await expect(v).toHaveAttribute('data-fade-in-shape', 'linear');
  // Linear at frame 15 of 30 is also half way.
  const linear = await settledPixel(win);
  for (let i = 0; i < 3; i++) expect(Math.abs(linear[i] - full[i] * 0.5)).toBeLessThanOrEqual(2);

  // By keyboard: a fade-out from the playhead (frame 270) to the end (300), then its shape from the menu.
  await goToFrame(win, 270);
  await v.click({ position: { x: 200, y: 30 } });
  await key(win, 'Shift+BracketRight');
  await expect(v).toHaveAttribute('data-fade-out', '30');
  await expect(a).toHaveAttribute('data-fade-out', '0');
  await goToFrame(win, 299);
  expect(Math.max(...(await settledPixel(win)))).toBeLessThanOrEqual(2);
  await v.focus();
  await key(win, 'Shift+F10');
  await expect(menu).toBeVisible();
  await expect(menu.getByTestId('fade-in-smooth')).toBeFocused();
  // Down to "Slow" under Fade out shape, then Enter.
  for (let i = 0; i < 7; i++) await key(win, 'ArrowDown');
  await expect(menu.getByTestId('fade-out-slow')).toBeFocused();
  await key(win, 'Enter');
  await expect(v).toHaveAttribute('data-fade-out-shape', 'slow');

  // Undo goes back one step at a time: the shape, the fade-out, the fade-in's shape, the fade-in.
  for (const [attr, value] of [
    ['data-fade-out-shape', 'smooth'],
    ['data-fade-out', '0'],
    ['data-fade-in-shape', 'smooth'],
    ['data-fade-in', '0'],
  ]) {
    await key(win, 'Control+z');
    await expect(v).toHaveAttribute(attr, value);
  }
  await goToFrame(win, 0);
  expect(Math.max(...(await settledPixel(win)))).toBeGreaterThan(60);
  // Frame 30, the end of the fade, looked exactly as it does with no fade.
  await goToFrame(win, 30);
  expect(await settledPixel(win)).toEqual(after);
  await closeApp(app);
});

test("a sound clip's level line drags up and down, and Normalize sets the loudest point to -1 dB", async ({}, info) => {
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  await importAll(app, win, ['j-tone-loud.wav']);
  await dropMedia(win, 'j-tone-loud.wav', 0, 'audio');
  const a = clipNamed(win, 'audio', 'j-tone-loud.wav');
  await expect(a).toHaveAttribute('data-gain', '0');

  // Drag the level line down; the level shows while dragging.
  const line = await centre(a.getByTestId('gain-line'));
  await mouseDrag(win, { x: line.x - 40, y: line.y }, { x: line.x - 40, y: line.y + 15 }, async () => {
    await expect(a.getByTestId('clip-value')).toHaveText(/^−\d+\.\d dB$/);
  });
  expect(Number(await a.getAttribute('data-gain'))).toBeLessThan(-5);
  await key(win, 'Control+z');
  await expect(a).toHaveAttribute('data-gain', '0');

  // Normalize, from the clip menu. The loudest samples are at -6.02 dB, so the level becomes +5.0 dB.
  await a.click({ button: 'right', position: { x: 80, y: 30 } });
  await win.getByTestId('clip-menu').getByTestId('menu-normalize').click();
  await expect(a).toHaveAttribute('data-gain', '5', { timeout: 15_000 });
  await expect(win.getByTestId('message')).toContainText('Normalized');
  // Reset the level, from the menu.
  await a.click({ button: 'right', position: { x: 80, y: 30 } });
  await win.getByTestId('clip-menu').getByTestId('menu-reset-level').click();
  await expect(a).toHaveAttribute('data-gain', '0');
  await closeApp(app);
});
