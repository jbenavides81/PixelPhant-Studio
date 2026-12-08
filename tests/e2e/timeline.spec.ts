import { expect, test, type Locator, type Page } from '@playwright/test';
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { answerDialogs, blockedRequests, closeApp, expectSpeed, FIXTURES, hashes, importFiles, launch, menu, newProject, openFiles, tempDir } from './helpers';

// Stop 1c: the timeline. Every drag is done with the mouse here, and again by keyboard.

const fx = (name: string) => path.join(FIXTURES, name);
const key = (win: Page, k: string) => win.keyboard.press(k);

async function importAll(app: Parameters<typeof importFiles>[0], win: Page, names: string[]) {
  await importFiles(app, win, names.map(fx));
  await expect(win.getByTestId('media-count')).toHaveText(names.length === 1 ? "1 file" : `${names.length} files`, { timeout: 30_000 });
  for (const n of names) await expect(win.getByTestId('media-list').locator(`[data-name="${n}"]`)).toHaveAttribute('data-state', 'ready');
}

const mediaRow = (win: Page, name: string) => win.getByTestId('media-list').locator(`[data-name="${name}"]`).locator('.pp-media-main');
const clips = (win: Page, kind: 'video' | 'audio') => win.getByTestId(`track-${kind}`).getByTestId('clip');
const clipNamed = (win: Page, kind: 'video' | 'audio', name: string, n = 0) => win.getByTestId(`track-${kind}`).locator(`[data-name="${name}"]`).nth(n);

/** [at, in, out] of every clip on a track, left to right. */
async function spans(win: Page, kind: 'video' | 'audio'): Promise<[number, number, number][]> {
  return clips(win, kind).evaluateAll((els) =>
    els
      .map((e) => [Number(e.getAttribute('data-at')), Number(e.getAttribute('data-in')), Number(e.getAttribute('data-out'))] as [number, number, number])
      .sort((a, b) => a[0] - b[0]),
  );
}

/** Where a timeline frame is on screen, on a track. */
async function pointAt(win: Page, frame: number, kind: 'video' | 'audio' | 'ruler' = 'video'): Promise<{ x: number; y: number }> {
  const tl = win.getByTestId('timeline');
  const box = (await tl.boundingBox())!;
  const zoom = Number(await tl.getAttribute('data-zoom'));
  const row = (await win.getByTestId(kind === 'ruler' ? 'ruler' : `track-${kind}`).boundingBox())!;
  const y = row.y + row.height / 2;
  return { x: box.x + frame * zoom + 0.5, y };
}

/** Drags with the real mouse, in small steps, and checks something while still holding it. */
async function mouseDrag(win: Page, from: { x: number; y: number }, to: { x: number; y: number }, during?: () => Promise<void>) {
  await win.mouse.move(from.x, from.y);
  await win.mouse.down();
  await win.mouse.move(from.x + (to.x > from.x ? 6 : -6), from.y, { steps: 2 });
  await win.mouse.move(to.x, to.y + 1, { steps: 10 });
  // One more small move there, so the last spot gets its drag events too.
  await win.mouse.move(to.x, to.y);
  if (during) await during();
  await win.mouse.up();
}

async function edgeOf(clip: Locator, edge: 'start' | 'end') {
  const b = (await clip.boundingBox())!;
  return { x: edge === 'start' ? b.x + 2 : b.x + b.width - 2, y: b.y + b.height / 2 };
}

async function middleOf(clip: Locator) {
  const b = (await clip.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

/** The frame number drawn into the timeline's picture (14 blocks across the top). */
function pictureNumber(win: Page): Promise<number> {
  return win.evaluate(() => {
    const c = document.querySelector<HTMLCanvasElement>('[data-testid="timeline-canvas"]')!;
    const g = c.getContext('2d')!;
    const s = c.width / 14;
    let id = 0;
    for (let b = 0; b < 14; b++) if (g.getImageData(Math.floor(b * s + s / 2), Math.floor(s / 2), 1, 1).data[0] > 128) id |= 1 << b;
    return id;
  });
}

/** Waits until the timeline's picture stops changing, and returns its frame number. */
async function settled(win: Page): Promise<number> {
  const screen = win.getByTestId('timeline-screen');
  await expect(screen).toHaveAttribute('data-ready', 'true');
  await expect(screen).toHaveAttribute('data-rate', '0');
  let last = -1;
  for (let i = 0; i < 40; i++) {
    await win.waitForTimeout(50);
    const now = await pictureNumber(win);
    if (now === last) return now;
    last = now;
  }
  return last;
}

async function goToFrame(win: Page, frame: number) {
  await win.getByTestId('show-timeline').click();
  await win.getByLabel('Position').fill(String(frame));
  await expect(win.getByTestId('timeline-screen')).toHaveAttribute('data-frame', String(frame));
  // Away from the slider, which keeps the arrow keys while it has focus.
  await win.getByTestId('timeline-screen').click();
}

async function dropMedia(win: Page, name: string, frame: number) {
  await mediaRow(win, name).dragTo(win.getByTestId('timeline'), { targetPosition: { x: Math.max(1, frame * Number(await win.getByTestId('timeline').getAttribute('data-zoom'))), y: 60 } });
}

test('dragging media onto the timeline shows where it lands, places it with its sound, and shows the right frames', async ({}, info) => {
  test.setTimeout(150_000);
  const before = hashes(FIXTURES);
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  await importAll(app, win, ['a-1080p30.mp4', 'b-1080p60.mp4', 'c-1080p2997.mp4', 'i-still.png', 'g-tone.wav']);
  await expect(win.getByText('Drag clips here from Project media')).toBeVisible();

  // Drag a-1080p30 with the mouse: an outline 300 frames long shows where it will land.
  const target = await pointAt(win, 40);
  await mouseDrag(win, await middleOf(mediaRow(win, 'a-1080p30.mp4')), target, async () => {
    const outline = win.getByTestId('drop-outline').first();
    await expect(outline).toBeVisible();
    await expect(outline).toHaveAttribute('data-frame', '40');
    expect(Math.round((await outline.boundingBox())!.width / Number(await win.getByTestId('timeline').getAttribute('data-zoom')))).toBe(300);
  });
  await expect(clips(win, 'video')).toHaveCount(1);
  expect(await spans(win, 'video')).toEqual([[40, 0, 300]]);
  expect(await spans(win, 'audio')).toEqual([[40, 0, 300]]);
  const v = clipNamed(win, 'video', 'a-1080p30.mp4');
  const a = clipNamed(win, 'audio', 'a-1080p30.mp4');
  expect(await v.getAttribute('data-linked')).toBe(await a.getAttribute('data-id'));
  await expect(win.getByTestId('save-state')).toHaveText('Unsaved changes');
  await win.getByTestId('show-timeline').click();
  await expect(win.getByTestId('preview').getByText('/ 00:00:11:10')).toBeVisible();

  // Move it to the start: snapping pulls it to frame 0, with a line showing what it snapped to.
  await mouseDrag(win, await middleOf(v), { x: (await middleOf(v)).x - 40 * 2 + 6, y: (await middleOf(v)).y }, async () => {
    await expect(win.getByTestId('snap-line')).toHaveAttribute('data-frame', '0');
    await expect(win.getByTestId('landing-outline').first()).toBeVisible();
  });
  expect(await spans(win, 'video')).toEqual([[0, 0, 300]]);

  // Then c (29.97), b (60 fps) and the picture, by keyboard: select in Project media, press Insert at the end.
  await win.getByTestId('show-timeline').click();
  await key(win, 'End');
  await key(win, 'ArrowRight'); // the last frame is 299; stays there
  for (const name of ['c-1080p2997.mp4', 'b-1080p60.mp4', 'i-still.png']) {
    await mediaRow(win, name).click();
    await win.getByTestId('show-timeline').click();
    await key(win, 'End');
    await key(win, 'Insert');
  }
  // Insert at frame 299 is inside the last clip, nearer its end: each lands after it.
  expect(await spans(win, 'video')).toEqual([
    [0, 0, 300],
    [300, 0, 90],
    [390, 0, 60],
    [450, 0, 150],
  ]);
  expect(await spans(win, 'audio')).toEqual([
    [0, 0, 300],
    [300, 0, 90],
    [390, 0, 60],
  ]);

  // The picture at chosen timeline frames is the right source frame (each frame carries its number).
  const expected: [number, number][] = [
    [0, 0],
    [150, 150],
    [299, 299],
    [300, 2000], // c starts
    [345, 2045], // 1.5 s into a 29.97 clip: the closest frame
    [389, 2089], // its last frame
    [390, 1000], // b, 60 fps: every other frame
    [391, 1002],
    [449, 1118],
    [450, 9999], // the picture
    [599, 9999],
  ];
  for (const [frame, number] of expected) {
    await goToFrame(win, frame);
    expect(await settled(win), `timeline frame ${frame}`).toBe(number);
  }
  // Stepping across a cut: no gaps or jumps.
  await goToFrame(win, 298);
  const stepped: number[] = [await settled(win)];
  for (let i = 0; i < 3; i++) {
    await key(win, 'ArrowRight');
    stepped.push(await settled(win));
  }
  expect(stepped).toEqual([298, 299, 2000, 2001]);
  // The sound under the playhead is the clip's own.
  const screen = win.getByTestId('timeline-screen');
  await goToFrame(win, 320);
  await expect(screen).toHaveAttribute('data-media', await clipNamed(win, 'video', 'c-1080p2997.mp4').getAttribute('data-media') as string);
  await expect(screen).toHaveAttribute('data-audio-media', await clipNamed(win, 'audio', 'c-1080p2997.mp4').getAttribute('data-media') as string);

  // A sound file goes only on the sound track.
  await dropMedia(win, 'g-tone.wav', 700);
  expect((await spans(win, 'audio')).at(-1)).toEqual([700, 0, 90]);
  expect(await clips(win, 'video').count()).toBe(4);

  expect(await blockedRequests(app)).toEqual([]);
  await closeApp(app);
  expect(hashes(FIXTURES)).toEqual(before);
});

test('playing the timeline goes from clip to clip with no gap, with the sound in step', async ({}, info) => {
  test.setTimeout(120_000);
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  await importAll(app, win, ['a-1080p30.mp4', 'c-1080p2997.mp4', 'd-4k30.mp4']);
  for (const [name, frame] of [['a-1080p30.mp4', 0], ['c-1080p2997.mp4', 300], ['d-4k30.mp4', 390]] as const) await dropMedia(win, name, frame);
  expect((await spans(win, 'video')).map((s) => s[0])).toEqual([0, 300, 390]);
  // Trim a down to its last 2 seconds, so the run is short: by keyboard, [ at frame 240.
  await goToFrame(win, 240);
  await clipNamed(win, 'video', 'a-1080p30.mp4').focus();
  await key(win, 'Enter');
  await expect(win.getByTestId('playhead')).toHaveAttribute('data-frame', '240');
  await key(win, '[');
  expect((await spans(win, 'video'))[0]).toEqual([240, 240, 300]);
  // Then close the gap before it.
  await key(win, 'Home');
  const screen = win.getByTestId('timeline-screen');
  await expect(screen).toHaveAttribute('data-frame', '0');

  // Record what's on screen every time the picture changes.
  await win.evaluate(() => {
    const el = document.querySelector('[data-testid="timeline-screen"]')!;
    const w = window as unknown as { __seen: { media: string; audio: string; frame: number }[] };
    w.__seen = [];
    new MutationObserver(() => w.__seen.push({ media: el.getAttribute('data-media')!, audio: el.getAttribute('data-audio-media')!, frame: Number(el.getAttribute('data-frame')) })).observe(el, { attributes: true });
  });
  await win.getByTestId('show-timeline').click();
  await key(win, 'Space');
  await expect(screen).toHaveAttribute('data-rate', '1');
  await expect(screen).toHaveAttribute('data-rate', '0', { timeout: 30_000 });
  const shown = Number(await screen.getAttribute('data-shown'));
  const dropped = Number(await screen.getAttribute('data-dropped'));
  console.log(`timeline playback: ${shown} pictures shown, ${dropped} dropped`);
  const seen = await win.evaluate(() => (window as unknown as { __seen: { media: string; audio: string; frame: number }[] }).__seen);
  // From the gap at the start through a, c and d, the picture and the sound always come from the same clip.
  const out = seen.filter((s) => s.frame >= 240 && s.media && s.audio && s.media !== s.audio);
  expect(out).toEqual([]);
  // Every clip was shown, in order, and it finished on the last frame.
  const order = [...new Set(seen.map((s) => s.media).filter(Boolean))];
  expect(order).toEqual(['m1', 'm2', 'm3']);
  await expect(screen).toHaveAttribute('data-frame', '479');
  // The last picture, d's last frame: on the processor, 4K takes a moment to draw after playing stops.
  await expect.poll(() => settled(win), { timeout: 15_000 }).toBe(3089);
  // Smooth: under 1 in 100 dropped across two cuts, one of them into 4K.
  expectSpeed('timeline playback: under 1 in 100 frames dropped', () => expect(dropped / (shown + dropped)).toBeLessThan(0.01));
  await closeApp(app);
});

test('trim either edge by dragging, with the cut frame in the preview; by keyboard with [ and ]', async ({}, info) => {
  test.setTimeout(120_000);
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  await importAll(app, win, ['a-1080p30.mp4', 'b-1080p60.mp4']);
  await dropMedia(win, 'a-1080p30.mp4', 0);
  await dropMedia(win, 'b-1080p60.mp4', 300);
  const a = clipNamed(win, 'video', 'a-1080p30.mp4');
  const zoom = Number(await win.getByTestId('timeline').getAttribute('data-zoom'));
  // Dropping b put the playhead at its start.
  await expect(win.getByTestId('playhead')).toHaveAttribute('data-frame', '300');

  // Drag a's start 30 frames in: the preview shows the first frame kept (30) while dragging.
  const start = await edgeOf(a, 'start');
  await mouseDrag(win, start, { x: start.x + 30 * zoom, y: start.y }, async () => {
    expect(await settled(win)).toBe(30);
  });
  expect((await spans(win, 'video'))[0]).toEqual([30, 30, 300]);
  expect((await spans(win, 'audio'))[0]).toEqual([30, 30, 300]);
  // After letting go, the preview is back at the playhead.
  await expect(win.getByTestId('timeline-screen')).toHaveAttribute('data-frame', '300');
  expect(await settled(win)).toBe(1000);

  // Drag its end 50 frames back: the preview shows the last frame kept (249).
  const end = await edgeOf(a, 'end');
  await mouseDrag(win, end, { x: end.x - 50 * zoom, y: end.y }, async () => {
    expect(await settled(win)).toBe(249);
  });
  expect((await spans(win, 'video'))[0]).toEqual([30, 30, 250]);

  // Its end can't be dragged past b, nor past the media's last frame.
  const end2 = await edgeOf(a, 'end');
  await mouseDrag(win, end2, { x: end2.x + 200 * zoom, y: end2.y });
  expect((await spans(win, 'video'))[0]).toEqual([30, 30, 300]);
  // Its start can't go before the media's first frame.
  const start2 = await edgeOf(a, 'start');
  await mouseDrag(win, start2, { x: start2.x - 200 * zoom, y: start2.y });
  expect((await spans(win, 'video'))[0]).toEqual([0, 0, 300]);

  // Keyboard: select b, playhead to 320, ] trims its end to there, [ its start.
  await goToFrame(win, 339);
  await clipNamed(win, 'video', 'b-1080p60.mp4').focus();
  await key(win, 'Enter');
  await key(win, ']');
  expect((await spans(win, 'video'))[1]).toEqual([300, 0, 40]);
  await goToFrame(win, 310);
  await key(win, '[');
  expect((await spans(win, 'video'))[1]).toEqual([310, 10, 40]);
  expect((await spans(win, 'audio'))[1]).toEqual([310, 10, 40]);
  await closeApp(app);
});

test('moving clips pushes later ones along and never covers them; several move together; by keyboard too', async ({}, info) => {
  test.setTimeout(120_000);
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  await importAll(app, win, ['b-1080p60.mp4', 'c-1080p2997.mp4', 'd-4k30.mp4']);
  await dropMedia(win, 'b-1080p60.mp4', 0); // 0–60
  await dropMedia(win, 'c-1080p2997.mp4', 60); // 60–150
  await dropMedia(win, 'd-4k30.mp4', 150); // 150–240
  const zoom = Number(await win.getByTestId('timeline').getAttribute('data-zoom'));
  // Snapping off for exact moves (N), and its button says so.
  await win.getByTestId('timeline-screen').click();
  await key(win, 'n');
  await expect(win.getByTestId('snapping')).toHaveText('Snapping off');

  // Drop d onto the first part of c: it goes in before c, and c moves along. Nothing is covered.
  const d = clipNamed(win, 'video', 'd-4k30.mp4');
  const from = await middleOf(d);
  await mouseDrag(win, from, { x: from.x - 110 * zoom, y: from.y }, async () => {
    await expect(win.getByTestId('landing-outline').first()).toBeVisible();
  });
  expect(await spans(win, 'video')).toEqual([
    [0, 0, 60],
    [60, 0, 90],
    [150, 0, 90],
  ]);
  expect((await clips(win, 'video').evaluateAll((els) => els.map((e) => e.getAttribute('data-name'))))).toEqual(['b-1080p60.mp4', 'd-4k30.mp4', 'c-1080p2997.mp4']);
  // The sound moved with its picture.
  expect(await spans(win, 'audio')).toEqual(await spans(win, 'video'));

  // Ctrl+click b and c, then drag them together 100 frames on: their spacing stays.
  await clipNamed(win, 'video', 'b-1080p60.mp4').click();
  await clipNamed(win, 'video', 'c-1080p2997.mp4').click({ modifiers: ['Control'] });
  await expect(win.locator('[data-testid="clip"][data-selected="true"]')).toHaveCount(4);
  const c = await middleOf(clipNamed(win, 'video', 'c-1080p2997.mp4'));
  await mouseDrag(win, c, { x: c.x + 100 * zoom, y: c.y });
  // The pair (0–240 with d inside it) lands at 100, inside d, nearer its start: so at 60. d can't
  // stay inside the pair, so it moves along after it. Nothing overlaps.
  const byName = async () => Object.fromEntries(await clips(win, 'video').evaluateAll((els) => els.map((e) => [e.getAttribute('data-name'), Number(e.getAttribute('data-at'))])));
  expect(await byName()).toEqual({ 'b-1080p60.mp4': 60, 'c-1080p2997.mp4': 210, 'd-4k30.mp4': 300 });
  expect(await spans(win, 'audio')).toEqual(await spans(win, 'video'));

  // A drag box from the gap before c, over c and d, selects them (and their sound).
  await win.getByTestId('timeline-screen').click();
  await key(win, 'Escape');
  await expect(win.locator('[data-testid="clip"][data-selected="true"]')).toHaveCount(0);
  await mouseDrag(win, await pointAt(win, 150, 'video'), await pointAt(win, 320, 'audio'));
  const chosen = await win.locator('[data-testid="clip"][data-selected="true"]').evaluateAll((els) => [...new Set(els.map((e) => e.getAttribute('data-name')))].sort());
  expect(chosen).toEqual(['c-1080p2997.mp4', 'd-4k30.mp4']);
  await expect(win.locator('[data-testid="clip"][data-selected="true"]')).toHaveCount(4);

  // Keyboard: Alt+Right moves the selection a frame, Alt+Shift+Right ten.
  await clipNamed(win, 'video', 'd-4k30.mp4').click();
  await key(win, 'Alt+ArrowRight');
  await key(win, 'Alt+Shift+ArrowRight');
  expect((await byName())['d-4k30.mp4']).toBe(311);
  expect(await spans(win, 'audio')).toEqual(await spans(win, 'video'));
  // Moved back onto c, it stops at c's end instead of covering it.
  for (let i = 0; i < 3; i++) await key(win, 'Alt+Shift+ArrowLeft');
  expect(await byName()).toEqual({ 'b-1080p60.mp4': 60, 'c-1080p2997.mp4': 210, 'd-4k30.mp4': 300 });
  // Keyboard selection: Enter selects the clip you're on, Ctrl+Enter adds one.
  await key(win, 'Escape');
  await clipNamed(win, 'video', 'b-1080p60.mp4').focus();
  await key(win, 'Enter');
  await clipNamed(win, 'video', 'c-1080p2997.mp4').focus();
  await key(win, 'Control+Enter');
  const picked = await win.locator('[data-testid="clip"][data-selected="true"]').evaluateAll((els) => [...new Set(els.map((e) => e.getAttribute('data-name')))].sort());
  expect(picked).toEqual(['b-1080p60.mp4', 'c-1080p2997.mp4']);
  // Ctrl+A selects every clip.
  await key(win, 'Control+a');
  await expect(win.locator('[data-testid="clip"][data-selected="true"]')).toHaveCount(6);
  await closeApp(app);
});

test('split, delete, close the gap, unlink, and undo every step back to the start', async ({}, info) => {
  test.setTimeout(120_000);
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  await importAll(app, win, ['a-1080p30.mp4', 'b-1080p60.mp4']);
  await dropMedia(win, 'a-1080p30.mp4', 0);
  await dropMedia(win, 'b-1080p60.mp4', 300);
  const first = { video: await spans(win, 'video'), audio: await spans(win, 'audio') };

  // S splits everything under the playhead.
  await goToFrame(win, 100);
  await key(win, 's');
  expect(await spans(win, 'video')).toEqual([
    [0, 0, 100],
    [100, 100, 300],
    [300, 0, 60],
  ]);
  expect(await spans(win, 'audio')).toEqual(await spans(win, 'video'));
  // The split doesn't change the picture.
  expect(await settled(win)).toBe(100);

  // Delete the first part: a gap is left.
  await clipNamed(win, 'video', 'a-1080p30.mp4', 0).click();
  await key(win, 'Delete');
  expect(await spans(win, 'video')).toEqual([
    [100, 100, 300],
    [300, 0, 60],
  ]);
  // Shift+Delete the next: the gap closes on both tracks.
  await clipNamed(win, 'video', 'a-1080p30.mp4', 0).click();
  await key(win, 'Shift+Delete');
  expect(await spans(win, 'video')).toEqual([[100, 0, 60]]);
  expect(await spans(win, 'audio')).toEqual([[100, 0, 60]]);

  // Unlink b's sound (Ctrl+L), and move only the picture.
  await clipNamed(win, 'video', 'b-1080p60.mp4').click();
  await key(win, 'Control+l');
  await expect(clipNamed(win, 'video', 'b-1080p60.mp4')).toHaveAttribute('data-linked', '');
  await win.getByTestId('timeline-screen').click();
  await key(win, 'n');
  await expect(win.getByTestId('snapping')).toHaveText('Snapping off');
  const zoom = Number(await win.getByTestId('timeline').getAttribute('data-zoom'));
  const m = await middleOf(clipNamed(win, 'video', 'b-1080p60.mp4'));
  await mouseDrag(win, m, { x: m.x + 50 * zoom, y: m.y });
  expect(await spans(win, 'video')).toEqual([[150, 0, 60]]);
  expect(await spans(win, 'audio')).toEqual([[100, 0, 60]]);
  // Out of sync, they can't be linked: a message says why.
  await clipNamed(win, 'video', 'b-1080p60.mp4').click();
  await clipNamed(win, 'audio', 'b-1080p60.mp4').click({ modifiers: ['Control'] });
  await win.getByRole('button', { name: 'Link', exact: true }).click();
  await expect(win.getByTestId('message')).toContainText('play in sync');
  await expect(clipNamed(win, 'video', 'b-1080p60.mp4')).toHaveAttribute('data-linked', '');
  // Move the picture back into step (Alt+Shift+Left, 10 frames a press), then link them with the button.
  await clipNamed(win, 'video', 'b-1080p60.mp4').click();
  for (let i = 0; i < 5; i++) await key(win, 'Alt+Shift+ArrowLeft');
  expect(await spans(win, 'video')).toEqual([[100, 0, 60]]);
  await clipNamed(win, 'audio', 'b-1080p60.mp4').click({ modifiers: ['Control'] });
  await win.getByRole('button', { name: 'Link', exact: true }).click();
  await expect(clipNamed(win, 'video', 'b-1080p60.mp4')).not.toHaveAttribute('data-linked', '');

  // Undo everything, one step at a time: Ctrl+Z, the menu, and the button.
  await key(win, 'Control+z');
  await menu(app, 'undo');
  const undo = win.getByRole('button', { name: 'Undo (Ctrl+Z)' });
  for (let i = 0; i < 9; i++) await undo.click();
  expect({ video: await spans(win, 'video'), audio: await spans(win, 'audio') }).toEqual(first);
  // Redo two (split, then delete), then undo them: back where it was.
  await key(win, 'Control+y');
  await key(win, 'Control+Shift+z');
  expect(await spans(win, 'video')).toEqual([
    [100, 100, 300],
    [300, 0, 60],
  ]);
  await key(win, 'Control+z');
  await key(win, 'Control+z');
  expect(await spans(win, 'video')).toEqual(first.video);
  // Undo also takes back the two drops, then the import.
  for (let i = 0; i < 2; i++) await undo.click();
  await expect(clips(win, 'video')).toHaveCount(0);
  await expect(win.getByTestId('media-count')).toHaveText('2 files');
  await undo.click();
  await expect(win.getByTestId('media-count')).toHaveText('0 files');
  await expect(undo).toBeDisabled();
  await closeApp(app);
});

test('files dropped on the timeline from the Explorer tab are added to the project and placed in one step', async ({}, info) => {
  test.setTimeout(120_000);
  const dir = tempDir();
  for (const n of ['a-1080p30.mp4', 'g-tone.wav']) copyFileSync(fx(n), path.join(dir, n));
  const before = hashes(dir);
  const userData = tempDir();
  writeFileSync(path.join(userData, 'settings.json'), JSON.stringify({ explorerFolder: dir }));
  const { app, win } = await launch(info.project.name, userData);
  await newProject(win);
  await win.getByRole('tab', { name: 'Explorer' }).click();
  const list = win.getByTestId('explorer-list');
  await expect(list.getByRole('button', { name: /a-1080p30\.mp4/ })).toBeVisible({ timeout: 10_000 });

  await list.getByRole('button', { name: /a-1080p30\.mp4/ }).dragTo(win.getByTestId('timeline'), { targetPosition: { x: 20, y: 60 } });
  await expect(win.getByTestId('media-count')).toHaveText('1 file', { timeout: 30_000 });
  await expect(clips(win, 'video')).toHaveCount(1);
  expect(await spans(win, 'video')).toEqual([[10, 0, 300]]);
  // A file already in the project is just placed again; the sound file goes on the sound track.
  await list.getByRole('button', { name: /a-1080p30\.mp4/ }).dragTo(win.getByTestId('timeline'), { targetPosition: { x: 10, y: 60 } });
  await list.getByRole('button', { name: /g-tone\.wav/ }).dragTo(win.getByTestId('timeline'), { targetPosition: { x: 1300, y: 110 } });
  await expect(win.getByTestId('media-count')).toHaveText('2 files', { timeout: 30_000 });
  expect(await spans(win, 'video')).toEqual([
    [0, 0, 300],
    [300, 0, 300],
  ]);
  expect((await spans(win, 'audio')).at(-1)).toEqual([650, 0, 90]);
  // Straight after dropping from the Explorer list, Space plays the timeline (it used to do nothing).
  const screen = win.getByTestId('timeline-screen');
  await list.getByRole('button', { name: /a-1080p30\.mp4/ }).click(); // previews the file…
  await expect(win.getByTestId('preview')).toHaveAttribute('data-mode', 'file');
  await list.getByRole('button', { name: /a-1080p30\.mp4/ }).dragTo(win.getByTestId('timeline'), { targetPosition: { x: 1500, y: 60 } });
  await expect(win.getByTestId('preview')).toHaveAttribute('data-mode', 'timeline'); // …and the drop goes back to the timeline
  await key(win, 'Home');
  await key(win, 'Space');
  await expect(screen).toHaveAttribute('data-rate', '1');
  await expect.poll(async () => Number(await screen.getAttribute('data-frame'))).toBeGreaterThan(15);
  await key(win, 'k');
  await expect(screen).toHaveAttribute('data-rate', '0');
  // Space in the Explorer list plays what the preview shows, instead of clicking the row.
  await list.getByRole('button', { name: /g-tone\.wav/ }).focus();
  await key(win, 'Space');
  await expect(screen).toHaveAttribute('data-rate', '1');
  await key(win, 'k');
  await expect(win.getByTestId('preview')).toHaveAttribute('data-mode', 'timeline');
  await win.getByRole('button', { name: 'Undo (Ctrl+Z)' }).click();
  // One undo takes back a drop and its import together.
  await win.getByRole('button', { name: 'Undo (Ctrl+Z)' }).click();
  await expect(win.getByTestId('media-count')).toHaveText('1 file');
  await closeApp(app);
  expect(hashes(dir)).toEqual(before);
});

test('scrub on the ruler, zoom, save and reopen, the shortcuts list, and nothing left open', async ({}, info) => {
  test.setTimeout(120_000);
  const dir = tempDir();
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  await importAll(app, win, ['a-1080p30.mp4']);
  await dropMedia(win, 'a-1080p30.mp4', 0);

  // Drag along the ruler: the playhead and the picture follow.
  await mouseDrag(win, await pointAt(win, 10, 'ruler'), await pointAt(win, 120, 'ruler'), async () => {
    await expect.poll(async () => Number(await win.getByTestId('playhead').getAttribute('data-frame'))).toBeGreaterThan(100);
  });
  await expect(win.getByTestId('playhead')).toHaveAttribute('data-frame', '120');
  expect(await settled(win)).toBe(120);
  // Up and Down jump the playhead between clip edges.
  await key(win, 'ArrowDown');
  await expect(win.getByTestId('playhead')).toHaveAttribute('data-frame', '299');
  await key(win, 'ArrowUp');
  await expect(win.getByTestId('playhead')).toHaveAttribute('data-frame', '0');

  // Zoom in and out with the keys and buttons; fit shows it all.
  const tl = win.getByTestId('timeline');
  const z0 = Number(await tl.getAttribute('data-zoom'));
  await key(win, '=');
  expect(Number(await tl.getAttribute('data-zoom'))).toBeCloseTo(z0 * 1.5, 5);
  await win.getByRole('button', { name: 'Zoom out (-)' }).click();
  expect(Number(await tl.getAttribute('data-zoom'))).toBeCloseTo(z0, 5);
  await key(win, '\\');
  const clipBox = (await clipNamed(win, 'video', 'a-1080p30.mp4').boundingBox())!;
  const scroller = (await win.locator('.pp-tl-scroll').boundingBox())!;
  expect(clipBox.x + clipBox.width).toBeLessThanOrEqual(scroller.x + scroller.width);

  // The shortcuts list (F1 from the menu).
  await menu(app, 'show-shortcuts');
  const dialog = win.getByTestId('shortcuts-dialog');
  await expect(dialog).toContainText('Split at the playhead');
  await expect(dialog).toContainText('Shift+Delete');
  await dialog.getByRole('button', { name: 'Close' }).click();

  // Save and reopen: the timeline comes back the same.
  const file = path.join(dir, 'Timeline test.pphant');
  await answerDialogs(app, { saveAs: file });
  await menu(app, 'save-project');
  await expect(win.getByTestId('save-state')).toHaveText('All changes saved');
  const saved = JSON.parse(readFileSync(file, 'utf8'));
  expect(saved.tracks[0].clips).toEqual([{ id: 'c1', media: 'm1', in: 0, out: 300, at: 0, linkedTo: 'c2' }]);
  // An edit, then undo, is back to saved.
  await goToFrame(win, 50);
  await key(win, 's');
  await expect(win.getByTestId('save-state')).toHaveText('Unsaved changes');
  await key(win, 'Control+z');
  await expect(win.getByTestId('save-state')).toHaveText('All changes saved');
  await menu(app, 'close-project');
  await expect.poll(() => openFiles(app)).toBe(0);
  await answerDialogs(app, { open: [file] });
  await menu(app, 'open-project');
  await expect(clips(win, 'video')).toHaveCount(1);
  expect(await spans(win, 'audio')).toEqual([[0, 0, 300]]);
  expect(await settled(win)).toBe(0);
  await menu(app, 'close-project');
  await expect.poll(() => openFiles(app)).toBe(0);
  expect(await blockedRequests(app)).toEqual([]);
  await closeApp(app);
});

test('removing a file used on the timeline asks first, removes its clips too, and undoes in one step', async ({}, info) => {
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  await importAll(app, win, ['a-1080p30.mp4', 'b-1080p60.mp4']);
  await dropMedia(win, 'a-1080p30.mp4', 0);
  await dropMedia(win, 'b-1080p60.mp4', 300);
  const removeA = win.getByTestId('media-list').locator('[data-name="a-1080p30.mp4"]').getByRole('button', { name: /Remove/ });
  await expect(removeA).toBeEnabled();
  await removeA.click();
  const dialog = win.getByTestId('remove-dialog');
  await expect(dialog).toContainText('used by 2 clips');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(win.getByTestId('media-count')).toHaveText('2 files');
  await removeA.click();
  await dialog.getByRole('button', { name: 'Remove the file and its clips' }).click();
  await expect(win.getByTestId('media-count')).toHaveText('1 file');
  expect(await spans(win, 'video')).toEqual([[300, 0, 60]]);
  await expect(win.getByTestId('message')).toContainText("Removed a-1080p30.mp4 from the project, and its 2 clips from the timeline");
  await key(win, 'Control+z');
  await expect(win.getByTestId('media-count')).toHaveText('2 files');
  expect(await spans(win, 'video')).toEqual([
    [0, 0, 300],
    [300, 0, 60],
  ]);
  // A file not on the timeline is removed straight away.
  await win.getByTestId('timeline-screen').click();
  await key(win, 'Control+a');
  await key(win, 'Delete');
  await win.getByTestId('media-list').locator('[data-name="b-1080p60.mp4"]').getByRole('button', { name: /Remove/ }).click();
  await expect(win.getByTestId('media-count')).toHaveText('1 file');
  await expect(dialog).toHaveCount(0);
  await closeApp(app);
});

test('the preview volume and mute change only what you hear, work for the timeline, and are remembered', async ({}, info) => {
  const { app, win, userData } = await launch(info.project.name);
  await newProject(win);
  await importAll(app, win, ['a-1080p30.mp4']);
  await dropMedia(win, 'a-1080p30.mp4', 0);
  const volume = win.getByTestId('preview-volume');
  await expect(volume).toHaveAttribute('data-gain', '1.0000');
  const saveState = await win.getByTestId('save-state').textContent();
  // Watch what reaches the sound engine's level controls.
  await win.evaluate(() => {
    const w = window as unknown as { __levels: number[] };
    w.__levels = [];
    const real = AudioParam.prototype.setTargetAtTime;
    AudioParam.prototype.setTargetAtTime = function (value, start, constant) {
      w.__levels.push(value);
      return real.call(this, value, start, constant);
    };
  });
  const levels = () =>
    win.evaluate(() => {
      const l = (window as unknown as { __levels: number[] }).__levels;
      return l.length ? l[l.length - 1] : -1;
    });
  // Play a moment, so the sound is connected.
  const screen = win.getByTestId('timeline-screen');
  await win.getByTestId('show-timeline').click();
  await key(win, 'Space');
  await expect(screen).toHaveAttribute('data-rate', '1');
  await key(win, 'k');

  // By keyboard: the slider moves in steps of 5%.
  const slider = win.getByTestId('preview-volume-slider');
  await slider.focus();
  for (let i = 0; i < 12; i++) await key(win, 'ArrowLeft');
  await expect(volume).toHaveAttribute('data-volume', '40');
  await expect(volume).toHaveAttribute('data-gain', '0.1600');
  await expect.poll(levels).toBeCloseTo(0.16);

  // Mute, and the timeline still plays (silently).
  await win.getByTestId('preview-mute').click();
  await expect(volume).toHaveAttribute('data-muted', 'true');
  await expect.poll(levels).toBe(0);
  await win.getByTestId('show-timeline').click();
  await key(win, 'Home');
  await key(win, 'Space');
  await expect(screen).toHaveAttribute('data-rate', '1');
  await key(win, 'k');
  // Moving the slider turns the sound back on.
  await slider.focus();
  await key(win, 'ArrowRight');
  await expect(volume).toHaveAttribute('data-muted', 'false');
  await expect(volume).toHaveAttribute('data-volume', '45');
  await expect.poll(levels).toBeCloseTo(0.2025);

  // It's a setting, not an edit: the project's saved state is unchanged.
  await expect.poll(() => JSON.parse(readFileSync(path.join(userData, 'settings.json'), 'utf8')).previewVolume).toBe(45);
  expect(await win.getByTestId('save-state').textContent()).toBe(saveState);
  await closeApp(app);

  const again = await launch(info.project.name, userData);
  await newProject(again.win);
  await expect(again.win.getByTestId('preview-volume')).toHaveAttribute('data-volume', '45');
  await expect(again.win.getByTestId('preview-volume')).toHaveAttribute('data-muted', 'false');
  await closeApp(again.app);
});
