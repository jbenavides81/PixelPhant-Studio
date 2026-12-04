import { expect, test, type Locator, type Page } from '@playwright/test';
import path from 'node:path';
import { blockedRequests, closeApp, expectSpeed, FIXTURES, hashes, importFiles, launch, newProject } from './helpers';

// Stop 1d2: separate picture and sound edits (docs/Plan_SplitEdits.md).

const fx = (name: string) => path.join(FIXTURES, name);
const key = (win: Page, k: string) => win.keyboard.press(k);

async function importAll(app: Parameters<typeof importFiles>[0], win: Page, names: string[]) {
  await importFiles(app, win, names.map(fx));
  await expect(win.getByTestId('media-count')).toHaveText(names.length === 1 ? '1 file' : `${names.length} files`, { timeout: 30_000 });
  for (const n of names) await expect(win.getByTestId('media-list').locator(`[data-name="${n}"]`)).toHaveAttribute('data-state', 'ready');
}

const mediaRow = (win: Page, name: string) => win.getByTestId('media-list').locator(`[data-name="${name}"]`).locator('.pp-media-main');
const clipNamed = (win: Page, kind: 'video' | 'audio', name: string, n = 0) => win.getByTestId(`track-${kind}`).locator(`[data-name="${name}"]`).nth(n);

async function dropMedia(win: Page, name: string, frame: number) {
  const zoom = Number(await win.getByTestId('timeline').getAttribute('data-zoom'));
  await mediaRow(win, name).dragTo(win.getByTestId('timeline'), { targetPosition: { x: Math.max(1, frame * zoom), y: 60 } });
}

async function goToFrame(win: Page, frame: number) {
  await win.getByTestId('show-timeline').click();
  await win.getByLabel('Position').fill(String(frame));
  await expect(win.getByTestId('timeline-screen')).toHaveAttribute('data-frame', String(frame));
  await win.getByTestId('timeline-screen').click();
}

/** Drags with the real mouse, in small steps, holding Alt if asked, and checks something before letting go. */
async function mouseDrag(win: Page, from: { x: number; y: number }, to: { x: number; y: number }, alt = false, during?: () => Promise<void>) {
  await win.mouse.move(from.x, from.y);
  if (alt) await win.keyboard.down('Alt');
  await win.mouse.down();
  await win.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 });
  await win.mouse.move(to.x, to.y, { steps: 6 });
  if (during) await during();
  await win.mouse.up();
  if (alt) await win.keyboard.up('Alt');
}

async function centre(l: Locator) {
  const b = (await l.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

/** A point just inside a clip's start or end edge, low down (clear of the fade handles and level line). */
async function edgeOf(l: Locator, edge: 'start' | 'end') {
  const b = (await l.boundingBox())!;
  return { x: edge === 'start' ? b.x + 2 : b.x + b.width - 2, y: b.y + b.height - 8 };
}

const attrs = async (l: Locator, names: string[]) => Promise.all(names.map(async (n) => Number(await l.getAttribute(n))));
const span = (l: Locator) => attrs(l, ['data-at', 'data-in', 'data-out']);

test("fades: the picture's and the sound's on their own, both with Alt, and Match fades", async ({}, info) => {
  test.setTimeout(90_000);
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  await importAll(app, win, ['a-1080p30.mp4']);
  await dropMedia(win, 'a-1080p30.mp4', 0);
  const v = clipNamed(win, 'video', 'a-1080p30.mp4');
  const a = clipNamed(win, 'audio', 'a-1080p30.mp4');
  await expect(v).toHaveAttribute('data-at', '0');
  const zoom = Number(await win.getByTestId('timeline').getAttribute('data-zoom'));

  // The sound's fade-in handle: the sound fades in; the picture doesn't.
  const h = await centre(a.getByTestId('fade-in-handle'));
  await mouseDrag(win, h, { x: h.x + 20 * zoom, y: h.y });
  await expect(a).toHaveAttribute('data-fade-in', '20');
  await expect(v).toHaveAttribute('data-fade-in', '0');

  // Alt on the picture's fade-out handle: both fade out, and the value shows on both while dragging.
  const o = await centre(v.getByTestId('fade-out-handle'));
  await mouseDrag(win, o, { x: o.x - 40 * zoom, y: o.y }, true, async () => {
    await expect(v.getByTestId('clip-value')).toHaveText('Fade out 1.33 s (40 frames)');
    await expect(a.getByTestId('clip-value')).toHaveText('Fade out 1.33 s (40 frames)');
  });
  await expect(v).toHaveAttribute('data-fade-out', '40');
  await expect(a).toHaveAttribute('data-fade-out', '40');

  // By keyboard: Shift+[ on the selected picture only; Alt+Shift+] on both.
  await goToFrame(win, 45);
  await v.click({ position: { x: 200, y: 40 } });
  await key(win, 'Shift+BracketLeft');
  await expect(v).toHaveAttribute('data-fade-in', '45');
  await expect(a).toHaveAttribute('data-fade-in', '20');
  await goToFrame(win, 240);
  await a.click({ position: { x: 200, y: 40 } });
  await key(win, 'Alt+Shift+BracketRight');
  await expect(v).toHaveAttribute('data-fade-out', '60');
  await expect(a).toHaveAttribute('data-fade-out', '60');

  // A shape from the clip menu changes only the clip it's opened on.
  await a.click({ button: 'right', position: { x: 200, y: 40 } });
  await win.getByTestId('clip-menu').getByTestId('fade-out-fast').click();
  await expect(a).toHaveAttribute('data-fade-out-shape', 'fast');
  await expect(v).toHaveAttribute('data-fade-out-shape', 'smooth');

  // Match fades, from the picture's menu by keyboard: the sound takes the picture's fades.
  await v.focus();
  await key(win, 'Shift+F10');
  const menu = win.getByTestId('clip-menu');
  await expect(menu.getByTestId('menu-match-fades')).toHaveText('Match fades on the sound');
  await menu.getByTestId('menu-match-fades').focus();
  await key(win, 'Enter');
  await expect(a).toHaveAttribute('data-fade-in', '45');
  await expect(a).toHaveAttribute('data-fade-out-shape', 'smooth');

  // One undo step each: Match fades, the shape, the keyboard fade-out, the fade-in.
  await key(win, 'Control+z');
  await expect(a).toHaveAttribute('data-fade-in', '20');
  await key(win, 'Control+z');
  await expect(a).toHaveAttribute('data-fade-out-shape', 'smooth');
  await key(win, 'Control+z');
  await expect(a).toHaveAttribute('data-fade-out', '40');
  await expect(v).toHaveAttribute('data-fade-out', '40');
  await key(win, 'Control+z');
  await expect(v).toHaveAttribute('data-fade-in', '0');
  expect(await blockedRequests(app)).toEqual([]);
  await closeApp(app);
});

test('J-cuts and L-cuts: Alt-drag rolls the cut between two sounds, Alt+[ and Alt+] trim one; the sound plays where it is', async ({}, info) => {
  test.setTimeout(120_000);
  const before = hashes(FIXTURES);
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  await importAll(app, win, ['a-1080p30.mp4', 'c-1080p2997.mp4']);
  await dropMedia(win, 'a-1080p30.mp4', 0);
  const va = clipNamed(win, 'video', 'a-1080p30.mp4');
  const aa = clipNamed(win, 'audio', 'a-1080p30.mp4');
  await expect(va).toHaveAttribute('data-at', '0');

  // Cut a down to 200 frames (both), and put c after it, starting 30 frames into its file.
  await goToFrame(win, 199);
  await va.click({ position: { x: 100, y: 40 } });
  await key(win, 'BracketRight');
  expect(await span(va)).toEqual([0, 0, 200]);
  await dropMedia(win, 'c-1080p2997.mp4', 200);
  const vc = clipNamed(win, 'video', 'c-1080p2997.mp4');
  const ac = clipNamed(win, 'audio', 'c-1080p2997.mp4');
  await expect(vc).toHaveAttribute('data-at', '200');
  await goToFrame(win, 230);
  await vc.click({ position: { x: 100, y: 40 } });
  await key(win, 'BracketLeft');
  for (let i = 0; i < 3; i++) await key(win, 'Alt+Shift+ArrowLeft');
  expect(await span(vc)).toEqual([200, 30, 90]);
  expect(await span(ac)).toEqual([200, 30, 90]);
  const zoom = Number(await win.getByTestId('timeline').getAttribute('data-zoom'));
  await key(win, 'n'); // snapping off, so the drags land exactly

  // A J-cut in one drag: Alt-drag c's sound start 20 frames left. The cut between the sounds moves.
  const s = await edgeOf(ac, 'start');
  await mouseDrag(win, s, { x: s.x - 20 * zoom, y: s.y }, true, async () => {
    await expect(ac.getByTestId('clip-value')).toHaveText('Sound starts 20 frames before the picture');
  });
  expect(await span(ac)).toEqual([180, 10, 90]);
  expect(await span(aa)).toEqual([0, 0, 180]);
  expect(await span(vc)).toEqual([200, 30, 90]);
  await expect(ac.getByTestId('split-mark')).toHaveCount(1);
  await expect(ac).toHaveAttribute('data-linked', /c\d+/);
  await key(win, 'Control+z');
  expect(await span(ac)).toEqual([200, 30, 90]);

  // An L-cut in one drag: Alt-drag a's sound end 20 frames right.
  const e = await edgeOf(aa, 'end');
  await mouseDrag(win, e, { x: e.x + 20 * zoom, y: e.y }, true, async () => {
    await expect(aa.getByTestId('clip-value')).toHaveText('Sound runs on 20 frames after the picture');
  });
  expect(await span(aa)).toEqual([0, 0, 220]);
  expect(await span(ac)).toEqual([220, 50, 90]);
  expect(await span(va)).toEqual([0, 0, 200]);
  await expect(aa.getByTestId('split-mark')).toHaveCount(1);
  await expect(aa.getByTestId('split-mark')).toHaveAttribute('title', 'Sound runs on 20 frames after the picture');

  // Playing across it: frames 200 to 219 show c's picture with a's sound; from 220, c's sound.
  await goToFrame(win, 190);
  const screen = win.getByTestId('timeline-screen');
  await win.evaluate(() => {
    const el = document.querySelector('[data-testid="timeline-screen"]')!;
    const w = window as unknown as { __seen: { media: string; audio: string; frame: number }[] };
    w.__seen = [];
    new MutationObserver(() => w.__seen.push({ media: el.getAttribute('data-media')!, audio: el.getAttribute('data-audio-media')!, frame: Number(el.getAttribute('data-frame')) })).observe(el, { attributes: true });
  });
  await key(win, 'Space');
  await expect(screen).toHaveAttribute('data-rate', '1');
  await expect.poll(async () => Number(await screen.getAttribute('data-frame')), { timeout: 10_000 }).toBeGreaterThan(240);
  await key(win, 'Space');
  const seen = await win.evaluate(() => (window as unknown as { __seen: { media: string; audio: string; frame: number }[] }).__seen);
  const at = (lo: number, hi: number) => seen.filter((x) => x.frame >= lo && x.frame <= hi && x.media && x.audio);
  expect(at(201, 218).length).toBeGreaterThan(5);
  expect(at(201, 218).filter((x) => x.media !== 'm2' || x.audio !== 'm1')).toEqual([]);
  expect(at(222, 240).filter((x) => x.media !== 'm2' || x.audio !== 'm2')).toEqual([]);
  expect(at(190, 198).filter((x) => x.media !== 'm1' || x.audio !== 'm1')).toEqual([]);

  // By keyboard: undo, then Alt+[ on c's sound and Alt+] on a's make the same L-cut in two steps.
  await key(win, 'Control+z');
  expect(await span(aa)).toEqual([0, 0, 200]);
  await goToFrame(win, 220);
  await ac.click({ position: { x: 100, y: 40 } });
  await key(win, 'Alt+BracketLeft');
  expect(await span(ac)).toEqual([220, 50, 90]);
  expect(await span(vc)).toEqual([200, 30, 90]);
  await goToFrame(win, 219);
  await aa.click({ position: { x: 100, y: 40 } });
  await key(win, 'Alt+BracketRight');
  expect(await span(aa)).toEqual([0, 0, 220]);
  expect(await span(va)).toEqual([0, 0, 200]);

  // A plain trim of a's picture keeps the 20 frames the sound runs on.
  await goToFrame(win, 179);
  await va.click({ position: { x: 100, y: 40 } });
  await key(win, 'BracketRight');
  expect(await span(va)).toEqual([0, 0, 180]);
  expect(await span(aa)).toEqual([0, 0, 200]);

  expect(await blockedRequests(app)).toEqual([]);
  expect(hashes(FIXTURES)).toEqual(before);
  await closeApp(app);
});

// Found in the manual test: playing started a few frames late (decoding starts at the keyframe
// before the playhead), so a fade-in, or the moment after a split, jumped. Now the clock waits for
// the first picture: playing from a split in 4K, into a fade-in, shows every frame from the playhead.
test('playing from a split, into a fade-in, starts on the playhead and skips no frames', async ({}, info) => {
  test.setTimeout(90_000);
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  await importAll(app, win, ['d-4k30.mp4']);
  await dropMedia(win, 'd-4k30.mp4', 0);
  const pictures = win.getByTestId('track-video').getByTestId('clip');
  await expect(pictures).toHaveCount(1);
  // Split at frame 45, between keyframes, and fade the second piece in over 30 frames.
  await goToFrame(win, 45);
  await key(win, 's');
  await expect(pictures).toHaveCount(2);
  await goToFrame(win, 75);
  await pictures.nth(1).click({ position: { x: 60, y: 40 } });
  await key(win, 'Shift+BracketLeft');
  await expect(pictures.nth(1)).toHaveAttribute('data-fade-in', '30');
  const screen = win.getByTestId('timeline-screen');
  for (let run = 0; run < 3; run++) {
    await goToFrame(win, 45 + run);
    await key(win, 'Space');
    await expect(screen).toHaveAttribute('data-rate', '1');
    await expect(screen).toHaveAttribute('data-rate', '0', { timeout: 30_000 });
    // From the playhead to frame 89, each one drawn (or, where frames are dropped, counted as dropped).
    // Without a graphics card, 4K is decoded too slowly to keep up, so only the end is checked there.
    const [shown, dropped, end] = await attrs(screen, ['data-shown', 'data-dropped', 'data-frame']);
    expect(end).toBe(89);
    expect(shown).toBeGreaterThan(0);
    expectSpeed('playing from a split: every frame drawn', () => {
      expect(shown + dropped).toBe(45 - run);
      expect(dropped).toBe(0);
    });
  }
  await closeApp(app);
});