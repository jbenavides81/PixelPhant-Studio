import { expect, test, type Locator, type Page } from '@playwright/test';
import path from 'node:path';
import { blockedRequests, closeApp, FIXTURES, hashes, importFiles, launch, newProject } from './helpers';

// The timeline's layout (docs/Plan_TimelineLayout.md): the ruler's labels, and the bar that makes
// the timeline taller.

const fx = (name: string) => path.join(FIXTURES, name);
/** The inside of the app's first window (1280 × 860). */
const FIRST_WINDOW = { width: 1266, height: 797 };
const key = (win: Page, k: string) => win.keyboard.press(k);

async function importAll(app: Parameters<typeof importFiles>[0], win: Page, names: string[]) {
  await importFiles(app, win, names.map(fx));
  await expect(win.getByTestId('media-count')).toHaveText(names.length === 1 ? '1 file' : `${names.length} files`, { timeout: 30_000 });
  for (const n of names) await expect(win.getByTestId('media-list').locator(`[data-name="${n}"]`)).toHaveAttribute('data-state', 'ready');
}

const mediaRow = (win: Page, name: string) => win.getByTestId('media-list').locator(`[data-name="${name}"]`).locator('.pp-media-main');
const clipNamed = (win: Page, kind: 'video' | 'audio', name: string) => win.getByTestId(`track-${kind}`).locator(`[data-name="${name}"]`).first();

/** Drops media on a track, wherever the track is. */
async function dropMedia(win: Page, name: string, frame: number, kind: 'video' | 'audio') {
  const tl = win.getByTestId('timeline');
  const zoom = Number(await tl.getAttribute('data-zoom'));
  const box = (await tl.boundingBox())!;
  const track = (await win.getByTestId(`track-${kind}`).boundingBox())!;
  await mediaRow(win, name).dragTo(tl, { targetPosition: { x: Math.max(1, frame * zoom), y: track.y - box.y + track.height / 2 } });
}

async function mouseDrag(win: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await win.mouse.move(from.x, from.y);
  await win.mouse.down();
  await win.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 });
  await win.mouse.move(to.x, to.y, { steps: 6 });
  await win.mouse.up();
}

async function centre(l: Locator) {
  // Scrolled into view first, as you would in a small window.
  await l.scrollIntoViewIfNeeded();
  const b = (await l.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

const height = async (l: Locator) => Math.round((await l.boundingBox())!.height * 10) / 10;

/** What a label at this frame should say, worked out here on its own (30 frames a second). */
function expectedLabel(frame: number): string {
  if (frame % 30) return `${frame % 30}f`;
  const s = frame / 30;
  const two = (n: number) => String(n).padStart(2, '0');
  return s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
}

/** The ruler's labels in view: their frame, text, and left and right edges on screen. */
function labels(win: Page) {
  return win.evaluate(() => {
    const scroll = document.querySelector('.pp-tl-scroll')!.getBoundingClientRect();
    return [...document.querySelectorAll<HTMLElement>('[data-testid="ruler-label"]')]
      .map((e) => ({ frame: Number(e.dataset.frame), text: e.textContent ?? '', ...(({ left, right }) => ({ left, right }))(e.getBoundingClientRect()) }))
      .filter((l) => l.right > scroll.left && l.left < scroll.right);
  });
}

async function checkRuler(win: Page) {
  const tl = win.getByTestId('timeline');
  const zoom = Number(await tl.getAttribute('data-zoom'));
  const left = (await tl.boundingBox())!.x;
  const list = await labels(win);
  expect(list.length, `labels at zoom ${zoom}`).toBeGreaterThan(0);
  for (const [i, l] of list.entries()) {
    expect(l.text, `label at frame ${l.frame}, zoom ${zoom}`).toBe(expectedLabel(l.frame));
    // Each label is centred on its frame (the first one starts there).
    if (l.frame > 0) expect(Math.abs((l.left + l.right) / 2 - (left + l.frame * zoom))).toBeLessThan(1.5);
    const next = list[i + 1];
    if (next) expect(next.left - l.right, `space after ${l.text} at zoom ${zoom}`).toBeGreaterThanOrEqual(8);
  }
  return zoom;
}

test('the ruler: short labels that never touch, showing the right time at every zoom', async ({}, info) => {
  test.setTimeout(90_000);
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  await importAll(app, win, ['a-1080p30.mp4']);
  await dropMedia(win, 'a-1080p30.mp4', 0, 'video');
  const tl = win.getByTestId('timeline');

  // From the whole timeline in to single frames.
  await key(win, '\\');
  const seen = new Set<string>();
  let last = -1;
  for (let i = 0; i < 30; i++) {
    const z = await checkRuler(win);
    for (const l of await labels(win)) seen.add(l.text);
    if (z === last) break;
    last = z;
    await key(win, '=');
  }
  expect(Number(await tl.getAttribute('data-zoom'))).toBe(24);
  // Zoomed in, the marks between seconds show frames.
  expect([...seen].some((t) => /^\d+f$/.test(t))).toBe(true);
  expect(seen.has('0:00')).toBe(true);

  // And out to the smallest zoom.
  last = -1;
  for (let i = 0; i < 40; i++) {
    const z = await checkRuler(win);
    if (z === last) break;
    last = z;
    await key(win, '-');
  }
  expect(Number(await tl.getAttribute('data-zoom'))).toBe(0.02);

  // Ticks sit between the labels.
  await key(win, '\\');
  expect(await win.locator('.pp-ruler-tick:not(.pp-ruler-major)').count()).toBeGreaterThan(0);
  expect(await blockedRequests(app)).toEqual([]);
  await closeApp(app);
});

test('the bar above the timeline: drag or keys make it taller, tracks grow, it is remembered, and editing still works', async ({}, info) => {
  test.setTimeout(120_000);
  const first = await launch(info.project.name);
  const before = hashes(FIXTURES);
  let { app, win } = first;
  // In the app's first window size, whatever the screen: a small window keeps more room above the timeline (smallWindow.spec.ts).
  await win.setViewportSize(FIRST_WINDOW);
  await newProject(win);
  await importAll(app, win, ['a-1080p30.mp4', 'g-tone.wav']);

  const area = win.getByTestId('timeline-area');
  const body = win.locator('.pp-editor-body');
  const bar = win.getByTestId('timeline-splitter');
  const video = win.getByTestId('track-video');
  const audio = win.getByTestId('track-audio');
  const h0 = await height(area);
  const b0 = await height(body);
  expect(await height(video)).toBe(64);
  expect(await height(audio)).toBe(52);

  // The usual height has room for two tracks of each kind where the window has room (stop 2d), and
  // at least one of each; one of each stays its usual size.
  const room = await win.evaluate(() => innerHeight - 41 * parseFloat(getComputedStyle(document.documentElement).fontSize));
  expect(await height(win.locator('.pp-tl-scroll'))).toBeGreaterThanOrEqual(Math.min(34 + 2 * (64 + 52), Math.max(34 + 64 + 52, room)) - 2);
  // Drag the bar up 50 pixels: the timeline grows by that, the preview shrinks, the tracks grow.
  const c = await centre(bar);
  await mouseDrag(win, c, { x: c.x, y: c.y - 50 });
  await expect.poll(() => height(area)).toBeCloseTo(h0 + 50, -0.5);
  expect(await height(body)).toBeCloseTo(b0 - 50, -0.5);
  expect(await height(video)).toBeGreaterThan(64);
  expect(await height(video)).toBeLessThanOrEqual(128);

  // Dragging it down below the usual height stops there.
  const c2 = await centre(bar);
  await mouseDrag(win, c2, { x: c2.x, y: c2.y + 400 });
  await expect.poll(() => height(area)).toBeCloseTo(h0, -0.5);
  expect(await height(video)).toBe(64);

  // By keyboard: Up makes it taller, Home takes it as tall as it goes, End back to usual.
  await bar.focus();
  await key(win, 'ArrowUp');
  await expect.poll(() => height(area)).toBeCloseTo(h0 + 20, -0.5);
  await key(win, 'ArrowUp');
  await expect.poll(() => height(area)).toBeCloseTo(h0 + 40, -0.5);
  await key(win, 'ArrowDown');
  await expect.poll(() => height(area)).toBeCloseTo(h0 + 20, -0.5);
  await key(win, 'Home');
  const rem = await win.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
  await expect.poll(() => height(body)).toBeCloseTo(14 * rem, -0.5);
  // Taller, up to twice the usual size at most; the rest is room for more tracks later.
  await expect.poll(() => height(video)).toBeGreaterThan(64);
  expect(await height(video)).toBeLessThanOrEqual(128);
  expect(await height(audio)).toBeLessThanOrEqual(104);
  await key(win, 'End');
  await expect.poll(() => height(area)).toBeCloseTo(h0, -0.5);

  // Editing with tall tracks: drop clips, drag a fade handle and a level line, move a clip.
  await key(win, 'Home');
  await expect.poll(() => height(video)).toBeGreaterThan(64);
  await dropMedia(win, 'a-1080p30.mp4', 0, 'video');
  await dropMedia(win, 'g-tone.wav', 300, 'audio');
  const v = clipNamed(win, 'video', 'a-1080p30.mp4');
  const a = clipNamed(win, 'audio', 'g-tone.wav');
  await expect(a).toHaveAttribute('data-at', '300');
  const zoom = Number(await win.getByTestId('timeline').getAttribute('data-zoom'));
  const h = await centre(v.getByTestId('fade-in-handle'));
  await mouseDrag(win, h, { x: h.x + 30 * zoom, y: h.y });
  expect(Math.abs(Number(await v.getAttribute('data-fade-in')) - 30)).toBeLessThanOrEqual(2);
  const line = await centre(a.getByTestId('gain-line'));
  await mouseDrag(win, { x: line.x - 40, y: line.y }, { x: line.x - 40, y: line.y + 30 });
  expect(Number(await a.getAttribute('data-gain'))).toBeLessThan(-5);
  // Near the clip's top, away from its level line.
  const ac = await centre(a);
  const top = (await a.boundingBox())!.y + 10;
  await mouseDrag(win, { x: ac.x, y: top }, { x: ac.x + 50 * zoom, y: top });
  expect(Math.abs(Number(await a.getAttribute('data-at')) - 350)).toBeLessThanOrEqual(2);

  // Set a height, restart: it's the same.
  await bar.focus();
  await key(win, 'End');
  await key(win, 'ArrowUp');
  await key(win, 'ArrowUp');
  await expect.poll(() => height(area)).toBeCloseTo(h0 + 40, -0.5);
  await closeApp(app);
  ({ app, win } = await launch(info.project.name, first.userData));
  await win.setViewportSize(FIRST_WINDOW);
  await newProject(win);
  await expect.poll(() => height(win.getByTestId('timeline-area'))).toBeCloseTo(h0 + 40, -0.5);

  // Double-click puts it back.
  await win.getByTestId('timeline-splitter').dblclick();
  await expect.poll(() => height(win.getByTestId('timeline-area'))).toBeCloseTo(h0, -0.5);
  expect(await height(win.getByTestId('track-video'))).toBe(64);

  expect(await blockedRequests(app)).toEqual([]);
  expect(hashes(FIXTURES)).toEqual(before);
  await closeApp(app);
});

test('on a tall window the timeline starts with room for two video and two sound tracks; on the first window size, as before', async ({}, info) => {
  const { app, win } = await launch(info.project.name);
  await win.setViewportSize(FIRST_WINDOW);
  await newProject(win);
  const scroll = win.locator('.pp-tl-scroll');
  const inside = () => scroll.evaluate((el) => el.clientHeight);
  // The first window size (1280 × 860, less the window's edges): the ruler and one track of each kind.
  expect(await inside()).toBe(34 + 64 + 52);
  // A maximized window on a 1080p screen: the ruler and two tracks of each kind, at their usual size.
  await win.setViewportSize({ width: 1280, height: 1000 });
  await expect.poll(inside).toBe(34 + 2 * (64 + 52));
  expect(await height(win.getByTestId('track-video'))).toBe(64);
  // A second video and sound track fit without scrolling.
  await win.getByTestId('add-track').click();
  await win.getByTestId('menu-add-video-track').click();
  await win.getByTestId('add-track').click();
  await win.getByTestId('menu-add-sound-track').click();
  await expect(win.getByTestId('track-video')).toHaveCount(2);
  await expect(win.getByTestId('track-audio')).toHaveCount(2);
  expect(await scroll.evaluate((el) => el.scrollHeight <= el.clientHeight)).toBe(true);
  await closeApp(app);
});
