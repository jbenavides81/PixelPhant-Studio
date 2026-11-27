import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import path from 'node:path';
import { answerDialogs, blockedRequests, closeApp, FIXTURES, hashes, importFiles, launch, menu, newProject, tempDir } from './helpers';
import { readBack } from './readBack';

// Stop 2d: crossfades and transitions (docs/Plan_Phase2.md section 2.4): making them with Ctrl, the
// Transitions tab and Ctrl+T; changing them by mouse and keyboard; and each transition's frames,
// and a steady sound crossfade, in the preview and the export.

const fx = (name: string) => path.join(FIXTURES, name);
const key = (win: Page, k: string) => win.keyboard.press(k);
const RED = [200, 40, 40];
const BLUE = [40, 60, 200];

async function importAll(app: ElectronApplication, win: Page, names: string[]) {
  await importFiles(app, win, names.map(fx));
  await expect(win.getByTestId('media-count')).toHaveText(names.length === 1 ? '1 file' : `${names.length} files`, { timeout: 30_000 });
  for (const n of names) await expect(win.getByTestId('media-list').locator(`[data-name="${n}"]`)).toHaveAttribute('data-state', 'ready');
}

const row = (win: Page, id: string) => win.getByTestId('timeline').locator(`[data-track="${id}"]`);
const zoomOf = async (win: Page) => Number(await win.getByTestId('timeline').getAttribute('data-zoom'));

async function dropOn(win: Page, name: string, frame: number, track: string) {
  const zoom = await zoomOf(win);
  const r = (await row(win, track).boundingBox())!;
  const t = (await win.getByTestId('timeline').boundingBox())!;
  await win
    .getByTestId('media-list')
    .locator(`[data-name="${name}"]`)
    .locator('.pp-media-main')
    .dragTo(win.getByTestId('timeline'), { targetPosition: { x: Math.max(1, frame * zoom), y: r.y - t.y + r.height / 2 } });
}

async function goToFrame(win: Page, frame: number) {
  await win.getByTestId('show-timeline').click();
  await win.getByLabel('Position').fill(String(frame));
  await expect(win.getByTestId('timeline-screen')).toHaveAttribute('data-frame', String(frame));
}

async function exportTo(app: ElectronApplication, win: Page, name: string): Promise<string> {
  const dir = tempDir();
  await answerDialogs(app, { saveAs: path.join(dir, `${name}.pphant`), messageResponse: 0 });
  // Save as: each export goes next to its own project, with its own name.
  await menu(app, 'save-project-as');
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

/** The preview's colour at a place (fractions of its width and height), once it has stopped changing. */
async function pixel(win: Page, px: number, py: number): Promise<number[]> {
  await expect(win.getByTestId('timeline-screen')).toHaveAttribute('data-rate', '0');
  let last = '';
  for (let i = 0; i < 40; i++) {
    await win.waitForTimeout(50);
    const now = JSON.stringify(
      await win.evaluate(
        ([x, y]) => {
          const c = document.querySelector<HTMLCanvasElement>('[data-testid="timeline-canvas"]')!;
          return [...c.getContext('2d')!.getImageData(Math.floor(c.width * x), Math.floor(c.height * y), 1, 1).data.slice(0, 3)];
        },
        [px, py],
      ),
    );
    if (now === last) return JSON.parse(now) as number[];
    last = now;
  }
  return JSON.parse(last) as number[];
}

const near = (a: number[], b: number[], tol: number) => a.every((v, i) => Math.abs(v - b[i]) <= tol);
const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v * (1 - t) + b[i] * t);

test('a crossfade by mouse and keyboard: Ctrl-drag, its length, Ctrl+T, the menu, the Transitions tab, undo', async ({}, info) => {
  test.setTimeout(240_000);
  const before = hashes(FIXTURES);
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  await importAll(app, win, ['k-red.png', 'l-blue.png']);
  await dropOn(win, 'k-red.png', 0, 'v1');
  await dropOn(win, 'l-blue.png', 150, 'v1');
  const blue = row(win, 'v1').locator('[data-testid="clip"][data-name="l-blue.png"]');
  await expect(blue).toHaveAttribute('data-at', '150');
  const xfade = win.getByTestId('crossfade');
  const zoom = await zoomOf(win);

  // A plain drag onto the red clip doesn't cover it.
  await win.getByTestId('snapping').click();
  const b = (await blue.boundingBox())!;
  await win.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await win.mouse.down();
  await win.mouse.move(b.x + b.width / 2 - 30 * zoom, b.y + b.height / 2, { steps: 6 });
  // While it's over the red clip, a note says Ctrl would overlap them.
  await expect(win.getByTestId('overlap-hint')).toBeVisible();
  await win.mouse.up();
  await expect(win.getByTestId('overlap-hint')).toHaveCount(0);
  await expect(blue).toHaveAttribute('data-at', '150');
  await expect(xfade).toHaveCount(0);

  // With Ctrl held, it overlaps: a 30-frame crossfade.
  await win.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await win.mouse.down();
  await win.keyboard.down('Control');
  await win.mouse.move(b.x + b.width / 2 - 30 * zoom, b.y + b.height / 2, { steps: 6 });
  await expect(win.getByTestId('overlap-hint')).toHaveCount(0);
  await win.mouse.up();
  await win.keyboard.up('Control');
  await expect(blue).toHaveAttribute('data-at', '120');
  await expect(xfade).toHaveCount(1);
  await expect(xfade).toHaveAttribute('data-frames', '30');
  await expect(xfade).toHaveAttribute('data-transition', 'dissolve');

  // Its keys: Right longer, Shift+Left 10 shorter, Delete removes it (the blue clip moves along).
  await xfade.focus();
  await key(win, 'ArrowRight');
  await key(win, 'ArrowRight');
  await expect(xfade).toHaveAttribute('data-frames', '32');
  await key(win, 'Shift+ArrowLeft');
  await expect(xfade).toHaveAttribute('data-frames', '22');
  await expect(blue).toHaveAttribute('data-at', '128');
  // Dragging its start to the left makes it longer.
  const x0 = (await xfade.boundingBox())!;
  await win.mouse.move(x0.x + 2, x0.y + x0.height / 2);
  await win.mouse.down();
  await win.mouse.move(x0.x + 2 - 8 * zoom, x0.y + x0.height / 2, { steps: 4 });
  await win.mouse.up();
  await expect(xfade).toHaveAttribute('data-frames', '30');
  await xfade.focus();
  await key(win, 'Delete');
  await expect(xfade).toHaveCount(0);
  await expect(blue).toHaveAttribute('data-at', '150');

  // Ctrl+T: a one-second Dissolve at the cut nearest the playhead.
  await goToFrame(win, 140);
  await win.getByTestId('timeline-screen').click();
  await key(win, 'Control+t');
  await expect(xfade).toHaveAttribute('data-frames', '30');
  await expect(blue).toHaveAttribute('data-at', '120');
  await expect(win.getByTestId('message')).toContainText('Dissolve');

  // Its menu: Wipe, then which way, then Straight is not offered for pictures.
  await xfade.click({ button: 'right' });
  const m = win.getByTestId('crossfade-menu');
  await expect(m.getByTestId('xfade-dissolve')).toHaveAttribute('aria-checked', 'true');
  await expect(m.getByTestId('xfade-dir-left')).toHaveCount(0);
  await m.getByTestId('xfade-wipe').click();
  await expect(xfade).toHaveAttribute('data-transition', 'wipe');
  await xfade.focus();
  await key(win, 'Shift+F10');
  await m.getByTestId('xfade-dir-right').click();
  await expect(xfade).toHaveAttribute('data-dir', 'right');
  // Its length from the menu.
  await xfade.click({ button: 'right' });
  await m.getByTestId('xfade-length-60').click();
  await expect(xfade).toHaveAttribute('data-frames', '60');
  await expect(blue).toHaveAttribute('data-at', '90');

  // Undo goes back a step at a time.
  await win.getByTestId('timeline-screen').click();
  await key(win, 'Control+z');
  await expect(xfade).toHaveAttribute('data-frames', '30');
  await key(win, 'Control+z');
  await expect(xfade).toHaveAttribute('data-dir', 'left');
  await key(win, 'Control+z');
  await key(win, 'Control+z');
  await expect(xfade).toHaveCount(0);
  await expect(blue).toHaveAttribute('data-at', '150');

  // The Transitions tab: drag Dip to black onto the cut.
  await win.getByTestId('tab-transitions').click();
  const r = (await row(win, 'v1').boundingBox())!;
  const t = (await win.getByTestId('timeline').boundingBox())!;
  await win.getByTestId('transition-dip-black').dragTo(win.getByTestId('timeline'), { targetPosition: { x: 150 * zoom + 2, y: r.y - t.y + r.height / 2 } });
  await expect(xfade).toHaveAttribute('data-transition', 'dip-black');
  await expect(xfade).toHaveAttribute('data-frames', '30');
  // Add at playhead, on the crossfade under it: Push, going up.
  await goToFrame(win, 130);
  await win.getByTestId('transition-dir-push').selectOption('up');
  await win.getByTestId('transition-add-push').click();
  await expect(xfade).toHaveAttribute('data-transition', 'push');
  await expect(xfade).toHaveAttribute('data-dir', 'up');
  await expect(xfade).toHaveAttribute('data-frames', '30');

  expect(await blockedRequests(app)).toEqual([]);
  await closeApp(app);
  expect(hashes(FIXTURES)).toEqual(before);
});

test("each transition's frames are right at its start, middle and end, in the preview and the export", async ({}, info) => {
  test.setTimeout(300_000);
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  await importAll(app, win, ['k-red.png', 'l-blue.png']);
  // Red, blue, red, blue, red, blue: five cuts. Zoomed out so the whole timeline shows.
  await dropOn(win, 'k-red.png', 0, 'v1');
  await win.getByTestId('timeline').click({ position: { x: 5, y: 5 } });
  for (let i = 0; i < 3; i++) await key(win, '-');
  for (let i = 1; i < 6; i++) await dropOn(win, i % 2 ? 'l-blue.png' : 'k-red.png', 150 * i, 'v1');
  await expect(row(win, 'v1').locator('[data-testid="clip"]')).toHaveCount(6);
  for (let i = 0; i < 6; i++) await expect(row(win, 'v1').locator('[data-testid="clip"]').nth(i)).toHaveAttribute('data-at', String(150 * i));
  await win.getByTestId('tab-transitions').click();
  // A transition at each cut: each moves the later clips back 30 frames.
  const kinds: { kind: string; dir?: string }[] = [{ kind: 'dissolve' }, { kind: 'dip-black' }, { kind: 'dip-white' }, { kind: 'wipe', dir: 'right' }, { kind: 'push' }];
  const starts: number[] = [];
  for (let i = 0; i < kinds.length; i++) {
    const cut = 150 * (i + 1) - 30 * i;
    await goToFrame(win, cut);
    if (kinds[i].dir) await win.getByTestId(`transition-dir-${kinds[i].kind}`).selectOption(kinds[i].dir!);
    await win.getByTestId(`transition-add-${kinds[i].kind}`).click();
    await expect(win.getByTestId('crossfade')).toHaveCount(i + 1);
    starts.push(cut - 30);
  }
  const xs = win.getByTestId('crossfade');
  for (let i = 0; i < kinds.length; i++) {
    await expect(xs.nth(i)).toHaveAttribute('data-start', String(starts[i]));
    await expect(xs.nth(i)).toHaveAttribute('data-transition', kinds[i].kind);
  }

  // What each frame should be: frame k of a crossfade from s is (k - s + 0.5) / 30 of the way.
  const at = (i: number, k: number) => (k - starts[i] + 0.5) / 30;
  const from = (i: number) => (i % 2 ? BLUE : RED);
  const to = (i: number) => (i % 2 ? RED : BLUE);
  const WHITE = [255, 255, 255];
  const BLACK = [0, 0, 0];
  const expected = (i: number, k: number, px: number): number[] => {
    const t = at(i, k);
    const a = from(i);
    const b = to(i);
    switch (kinds[i].kind) {
      case 'dissolve':
        return mix(a, b, t);
      case 'dip-black':
        return t < 0.5 ? mix(a, BLACK, 2 * t) : mix(BLACK, b, 2 * t - 1);
      case 'dip-white':
        return t < 0.5 ? mix(a, WHITE, 2 * t) : mix(WHITE, b, 2 * t - 1);
      case 'wipe':
        // Going right: the next picture is uncovered from the left edge.
        return px < Math.round(1920 * t) / 1920 ? b : a;
      default:
        // Push left: the first picture slides out to the left, the next one comes in from the right.
        return px < 1 - Math.round(1920 * t) / 1920 ? a : b;
    }
  };
  const POINTS: [number, number][] = [
    [0.25, 0.5],
    [0.75, 0.5],
  ];

  // The preview, at each crossfade's first, middle and last frame.
  const preview: Record<string, number[][]> = {};
  for (let i = 0; i < kinds.length; i++)
    for (const k of [starts[i], starts[i] + 15, starts[i] + 29]) {
      await goToFrame(win, k);
      preview[k] = [await pixel(win, ...POINTS[0]), await pixel(win, ...POINTS[1])];
      for (let p = 0; p < POINTS.length; p++) {
        const want = expected(i, k, POINTS[p][0]);
        expect(near(preview[k][p], want, 3), `preview frame ${k} (${kinds[i].kind}) at ${POINTS[p][0]}: ${preview[k][p]}, wanted ${want.map(Math.round)}`).toBe(true);
      }
    }
  // Away from a crossfade, just the picture.
  await goToFrame(win, 60);
  expect(near(await pixel(win, 0.5, 0.5), RED, 2)).toBe(true);

  // The export: the same frames, within what compression changes.
  const rb = readBack(await exportTo(app, win, 'Transitions'), false, POINTS);
  const colours = rb.video!.colours!;
  for (let i = 0; i < kinds.length; i++)
    for (const k of [starts[i], starts[i] + 15, starts[i] + 29])
      for (let p = 0; p < POINTS.length; p++) {
        const want = expected(i, k, POINTS[p][0]);
        expect(near(colours[k][p], want, 10), `export frame ${k} (${kinds[i].kind}) at ${POINTS[p][0]}: ${colours[k][p]}, wanted ${want.map(Math.round)}`).toBe(true);
        expect(near(colours[k][p], preview[k][p], 10)).toBe(true);
      }
  console.log(`dissolve middle: preview ${preview[starts[0] + 15][0]}, export ${colours[starts[0] + 15][0]}`);
  expect(rb.video!.frames).toBe(900 - 150);
  await closeApp(app);
});

test('a sound crossfade keeps its level steady (equal power); a straight one dips in the middle', async ({}, info) => {
  test.setTimeout(240_000);
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  await importAll(app, win, ['g-tone.wav', 'h-tone.m4a']);
  await dropOn(win, 'g-tone.wav', 0, 'a1');
  await dropOn(win, 'h-tone.m4a', 90, 'a1');
  const second = row(win, 'a1').locator('[data-testid="clip"][data-name="h-tone.m4a"]');
  await expect(second).toHaveAttribute('data-at', '90');
  // Ctrl+T: there are no pictures, so the cut between the two sounds gets a one-second crossfade.
  await goToFrame(win, 90);
  await win.getByTestId('timeline-screen').click();
  await key(win, 'Control+t');
  const xfade = win.getByTestId('crossfade');
  await expect(xfade).toHaveAttribute('data-frames', '30');
  await expect(xfade).toHaveAttribute('data-curve', 'equal');
  await expect(second).toHaveAttribute('data-at', '60');

  /** The average loudness (dB, from the power) from t0 to t1 seconds. */
  const level = (rms: number[], t0: number, t1: number) => {
    const s = rms.slice(Math.round(t0 * 100), Math.round(t1 * 100));
    return 10 * Math.log10(s.reduce((a, v) => a + v * v, 0) / s.length);
  };
  const steady = readBack(await exportTo(app, win, 'Equal power')).audio!.rms!;
  const alone = level(steady, 1.0, 1.9);
  const middle = level(steady, 2.4, 2.6);
  const quarter = level(steady, 2.15, 2.35);
  console.log(`equal power: alone ${alone.toFixed(2)} dB, quarter ${quarter.toFixed(2)} dB, middle ${middle.toFixed(2)} dB`);
  expect(Math.abs(middle - alone)).toBeLessThan(0.5);
  expect(Math.abs(quarter - alone)).toBeLessThan(0.5);

  // Straight: about 3 dB down in the middle.
  await xfade.click({ button: 'right' });
  await win.getByTestId('crossfade-menu').getByTestId('xfade-curve-straight').click();
  await expect(xfade).toHaveAttribute('data-curve', 'straight');
  const dip = readBack(await exportTo(app, win, 'Straight')).audio!.rms!;
  const dipMiddle = level(dip, 2.45, 2.55) - level(dip, 1.0, 1.9);
  console.log(`straight: middle ${dipMiddle.toFixed(2)} dB`);
  expect(dipMiddle).toBeLessThan(-2.5);
  expect(dipMiddle).toBeGreaterThan(-3.5);
  await closeApp(app);
});

test('a crossfade between two pieces of the same file plays and exports the right frames on both sides', async ({}, info) => {
  test.setTimeout(240_000);
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  await importAll(app, win, ['a-1080p30.mp4']);
  await dropOn(win, 'a-1080p30.mp4', 0, 'v1');
  // Split in the middle, then Ctrl+T: the second piece moves back a second over the first.
  await goToFrame(win, 150);
  await win.getByTestId('timeline-screen').click();
  await key(win, 's');
  await expect(row(win, 'v1').locator('[data-testid="clip"]')).toHaveCount(2);
  await key(win, 'Control+t');
  await expect(win.getByTestId('crossfade')).toHaveCount(2);
  await expect(win.getByTestId('crossfade').first()).toHaveAttribute('data-start', '120');

  /** The frame number drawn in the timeline's picture, once it has settled. */
  const shownNumber = async () => {
    await expect(win.getByTestId('timeline-screen')).toHaveAttribute('data-rate', '0');
    let last = -1;
    for (let i = 0; i < 40; i++) {
      await win.waitForTimeout(50);
      const now = await win.evaluate(() => {
        const c = document.querySelector<HTMLCanvasElement>('[data-testid="timeline-canvas"]')!;
        const g = c.getContext('2d')!;
        const s = c.width / 14;
        let id = 0;
        for (let b = 0; b < 14; b++) if (g.getImageData(Math.floor(b * s + s / 2), Math.floor(s / 2), 1, 1).data[0] > 128) id |= 1 << b;
        return id;
      });
      if (now === last) return now;
      last = now;
    }
    return last;
  };
  // Before the crossfade the first piece; after it the second, a second further into the file.
  await goToFrame(win, 100);
  expect(await shownNumber()).toBe(100);
  await goToFrame(win, 160);
  expect(await shownNumber()).toBe(190);
  // Playing across it: no frames dropped, and it carries on in the right place.
  await goToFrame(win, 90);
  await win.getByTestId('timeline-screen').click();
  await key(win, 'Space');
  await expect.poll(async () => Number(await win.getByTestId('timeline-screen').getAttribute('data-frame')), { timeout: 15_000 }).toBeGreaterThan(170);
  await key(win, 'Space');
  const dropped = Number(await win.getByTestId('timeline-screen').getAttribute('data-dropped'));
  console.log(`dropped across a same-file crossfade: ${dropped}`);
  expect(dropped).toBe(0);

  const rb = readBack(await exportTo(app, win, 'Same file'));
  expect(rb.video!.frames).toBe(270);
  expect(rb.video!.ids[100]).toBe(100);
  expect(rb.video!.ids[150]).toBe(180);
  expect(rb.video!.ids[269]).toBe(299);
  await closeApp(app);
});
