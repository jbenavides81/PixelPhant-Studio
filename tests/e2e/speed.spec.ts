import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import path from 'node:path';
import { answerDialogs, blockedRequests, closeApp, FIXTURES, hashes, importFiles, launch, menu, newProject, tempDir } from './helpers';
import { readBack } from './readBack';

// Stop 2f: speed changes (docs/Plan_Phase2.md section 2.6): set in the Clip tab or by Ctrl+Alt-
// dragging a clip's end; at 50%, 200% and 33% the right source frames show; the sound stays in sync
// within a frame; and a 1 kHz tone at 50% with pitch-keeping is still 1 kHz.

const fx = (name: string) => path.join(FIXTURES, name);
const key = (win: Page, k: string) => win.keyboard.press(k);

async function importAll(app: ElectronApplication, win: Page, names: string[]) {
  await importFiles(app, win, names.map(fx));
  await expect(win.getByTestId('media-count')).toHaveText(names.length === 1 ? '1 file' : `${names.length} files`, { timeout: 30_000 });
  for (const n of names) await expect(win.getByTestId('media-list').locator(`[data-name="${n}"]`)).toHaveAttribute('data-state', 'ready');
}

const row = (win: Page, id: string) => win.getByTestId('timeline').locator(`[data-track="${id}"]`);
const clips = (win: Page, track: string) => row(win, track).locator('[data-testid="clip"]');

async function dropOn(win: Page, name: string, frame: number, track: string) {
  const zoom = Number(await win.getByTestId('timeline').getAttribute('data-zoom'));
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

async function setField(win: Page, id: string, value: number) {
  const f = win.getByTestId(id);
  await f.fill(String(value));
  await f.press('Tab');
}

async function exportIt(app: ElectronApplication, win: Page, name: string): Promise<string> {
  const file = path.join(tempDir(), `${name}.pphant`);
  await answerDialogs(app, { saveAs: file, messageResponse: 0 });
  await menu(app, 'save-project-as');
  await expect(win.getByTestId('save-state')).toHaveText('All changes saved');
  await answerDialogs(app, { messageResponse: 1 });
  await menu(app, 'export');
  const dialog = win.getByTestId('export-dialog');
  await expect(dialog.getByRole('button', { name: 'Export', exact: true })).toBeEnabled({ timeout: 10_000 });
  await dialog.getByRole('button', { name: 'Export', exact: true }).click();
  await expect(dialog.getByTestId('export-done')).toBeVisible({ timeout: 180_000 });
  await dialog.getByRole('button', { name: 'Close' }).click();
  return file.replace(/\.pphant$/, '.mp4');
}

/** The frame number drawn in the timeline's picture, once settled. */
async function shownNumber(win: Page): Promise<number> {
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
}

/** The source frame shown at frame k of a clip from `in` at `speed` (percent): the closest one, and never past a's last (299). */
const expectedFrame = (inPoint: number, k: number, speed: number) => Math.min(299, Math.floor(((inPoint + k) * speed) / 100 + 0.5 - 1e-5));

test('speed by mouse and keyboard: the Clip tab, Ctrl+Alt stretching, the pitch box, undo', async ({}, info) => {
  test.setTimeout(240_000);
  const before = hashes(FIXTURES);
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  await importAll(app, win, ['a-1080p30.mp4', 'n-beeps.mp4']);
  await dropOn(win, 'a-1080p30.mp4', 0, 'v1');
  await dropOn(win, 'n-beeps.mp4', 300, 'v1');
  // Zoomed out, so the clip's end is on screen even at half speed.
  await win.getByTestId('timeline').click({ position: { x: 5, y: 5 } });
  for (let i = 0; i < 3; i++) await key(win, '-');
  const a = clips(win, 'v1').first();
  const aSound = clips(win, 'a1').first();
  const next = clips(win, 'v1').nth(1);
  await expect(next).toHaveAttribute('data-at', '300');

  // The Clip tab: Speed 50%. The clip and its sound get twice as long; the next clip moves along.
  await a.click({ position: { x: 80, y: 30 } });
  await win.getByTestId('tab-clip').click();
  await expect(win.getByTestId('clip-speed')).toHaveValue('100');
  await setField(win, 'clip-speed', 50);
  await expect(a).toHaveAttribute('data-speed', '50');
  await expect(a).toHaveAttribute('data-out', '600');
  await expect(aSound).toHaveAttribute('data-speed', '50');
  await expect(next).toHaveAttribute('data-at', '600');
  await expect(a.getByTestId('clip-speed-mark')).toHaveText('50%');
  // Keep the sound's pitch: on by default, and on the sound.
  await expect(win.getByTestId('keep-pitch')).toBeChecked();
  await win.getByTestId('keep-pitch').uncheck();
  await expect(aSound).toHaveAttribute('data-keep-pitch', 'false');
  await win.getByTestId('keep-pitch').check();
  await expect(aSound).toHaveAttribute('data-keep-pitch', 'true');
  // By keyboard: Up arrow in the field.
  await win.getByTestId('clip-speed').focus();
  await key(win, 'ArrowUp');
  await expect(a).toHaveAttribute('data-speed', '51');
  await win.getByTestId('timeline-screen').click();
  await key(win, 'Control+z');
  await expect(a).toHaveAttribute('data-speed', '50');

  // Ctrl+Alt-dragging its end back to frame 150: four times as fast as it is, 200%.
  const zoom = Number(await win.getByTestId('timeline').getAttribute('data-zoom'));
  const box = (await a.boundingBox())!;
  await win.keyboard.down('Control');
  await win.keyboard.down('Alt');
  await win.mouse.move(box.x + box.width - 2, box.y + box.height / 2);
  await win.mouse.down();
  await win.mouse.move(box.x + 150 * zoom - 2, box.y + box.height / 2, { steps: 6 });
  await win.mouse.up();
  await win.keyboard.up('Alt');
  await win.keyboard.up('Control');
  await expect(a).toHaveAttribute('data-speed', '200');
  await expect(a).toHaveAttribute('data-out', '150');
  await expect(win.getByTestId('message')).toContainText('Speed 200%');
  // One undo step back to 50%.
  await key(win, 'Control+z');
  await expect(a).toHaveAttribute('data-speed', '50');

  expect(await blockedRequests(app)).toEqual([]);
  await closeApp(app);
  expect(hashes(FIXTURES)).toEqual(before);
});

test('at 50%, 200% and 33%, each frame shows the expected source frame, in the preview and the export', async ({}, info) => {
  test.setTimeout(300_000);
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  await importAll(app, win, ['a-1080p30.mp4']);
  // Three copies of a (frames 0 to 299), one after another, then 50%, 200% and 33%.
  await dropOn(win, 'a-1080p30.mp4', 0, 'v1');
  await win.getByTestId('timeline').click({ position: { x: 5, y: 5 } });
  for (let i = 0; i < 3; i++) await key(win, '-');
  await dropOn(win, 'a-1080p30.mp4', 300, 'v1');
  await dropOn(win, 'a-1080p30.mp4', 600, 'v1');
  await expect(clips(win, 'v1')).toHaveCount(3);
  await win.getByTestId('tab-clip').click();
  for (const [i, speed] of [
    [0, 50],
    [1, 200],
    [2, 33],
  ] as const) {
    await clips(win, 'v1').nth(i).click({ position: { x: 10, y: 30 } });
    await setField(win, 'clip-speed', speed);
    await expect(clips(win, 'v1').nth(i)).toHaveAttribute('data-speed', String(speed));
  }
  // Where they are now: 50% is twice as long (0 to 600); 200% half (from 600, 150 frames, then the
  // gap it left); 33% as long as the file allows (from 900, 909 frames).
  const at = async (i: number) => Number(await clips(win, 'v1').nth(i).getAttribute('data-at'));
  const len = async (i: number) => Number(await clips(win, 'v1').nth(i).getAttribute('data-out')) - Number(await clips(win, 'v1').nth(i).getAttribute('data-in'));
  expect([await at(0), await len(0), await at(1), await len(1), await at(2), await len(2)]).toEqual([0, 600, 600, 150, 900, 909]);
  const parts = [
    { at: 0, len: 600, speed: 50 },
    { at: 600, len: 150, speed: 200 },
    { at: 900, len: 909, speed: 33 },
  ];

  // The preview, at a few frames of each.
  for (const p of parts)
    for (const k of [0, 1, 7, Math.floor(p.len / 2), p.len - 1]) {
      await goToFrame(win, p.at + k);
      expect(await shownNumber(win), `preview, ${p.speed}% clip, frame ${k}`).toBe(expectedFrame(0, k, p.speed));
    }

  // Playing: across the 50% clip into the 200% one (twice the frames decoded a second), with none dropped.
  await goToFrame(win, 540);
  await win.getByTestId('timeline-screen').click();
  await key(win, 'Space');
  await expect.poll(async () => Number(await win.getByTestId('timeline-screen').getAttribute('data-frame')), { timeout: 15_000 }).toBeGreaterThan(740);
  await key(win, 'k');
  const dropped = Number(await win.getByTestId('timeline-screen').getAttribute('data-dropped'));
  const played = Number(await win.getByTestId('timeline-screen').getAttribute('data-shown'));
  console.log(`playing across 50% and 200%: ${played} pictures shown, ${dropped} dropped`);
  expect(dropped / (played + dropped)).toBeLessThan(0.02);

  // The export: every frame.
  const rb = readBack(await exportIt(app, win, 'Speeds'));
  const ids = rb.video!.ids;
  expect(ids.length).toBe(900 + 909);
  let wrong = 0;
  for (const p of parts)
    for (let k = 0; k < p.len; k++)
      if (ids[p.at + k] !== expectedFrame(0, k, p.speed)) {
        if (wrong++ < 5) console.log(`export: ${p.speed}% frame ${k} shows ${ids[p.at + k]}, expected ${expectedFrame(0, k, p.speed)}`);
      }
  expect(wrong).toBe(0);
  await closeApp(app);
});

test('the sound stays in sync with the picture within a frame at 50% and 200%, and a 1 kHz tone at 50% is still 1 kHz', async ({}, info) => {
  test.setTimeout(300_000);
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  await importAll(app, win, ['n-beeps.mp4', 'm-tone-1k.wav']);

  /** When each beep starts (seconds): the 10 ms slot where the loudness first passes 0.2. */
  const onsets = (peaks: number[]) => peaks.flatMap((v, i) => (v > 0.2 && (i === 0 || peaks[i - 1] <= 0.2) ? [i / 100] : []));
  /** When each whole second of the file first shows (frame numbers 6000, 6030, …): its time in seconds. */
  const seconds = (ids: number[]) => ids.flatMap((id, i) => ((id - 6000) % 30 === 0 && ids[i - 1] !== id ? [i / 30] : []));

  for (const speed of [50, 200]) {
    await win.getByRole('tab', { name: /Project media/ }).click();
    await dropOn(win, 'n-beeps.mp4', 0, 'v1');
    const v = clips(win, 'v1').first();
    await v.click({ position: { x: 10, y: 30 } });
    await win.getByTestId('tab-clip').click();
    await setField(win, 'clip-speed', speed);
    await expect(v).toHaveAttribute('data-speed', String(speed));
    const rb = readBack(await exportIt(app, win, `Beeps ${speed}`));
    const heard = onsets(rb.audio!.peaks);
    const seen = seconds(rb.video!.ids);
    console.log(`${speed}%: beeps at ${heard.join(' ')}; seconds shown at ${seen.map((s) => s.toFixed(3)).join(' ')}`);
    expect(heard.length).toBe(seen.length);
    // Each beep within a frame (1/30 s, plus the 10 ms the loudness is measured in) of its picture.
    for (let i = 0; i < seen.length; i++) expect(Math.abs(heard[i] - seen[i])).toBeLessThan(1 / 30 + 0.01);
    await v.click({ position: { x: 10, y: 30 } });
    await key(win, 'Delete');
    await expect(clips(win, 'v1')).toHaveCount(0);
  }

  // The 1 kHz tone at 50%: twice as long, still 1 kHz; without keeping the pitch, 500 Hz.
  await win.getByRole('tab', { name: /Project media/ }).click();
  await dropOn(win, 'm-tone-1k.wav', 0, 'a1');
  const tone = clips(win, 'a1').first();
  await tone.click({ position: { x: 10, y: 20 } });
  await win.getByTestId('tab-clip').click();
  await setField(win, 'clip-speed', 50);
  await expect(tone).toHaveAttribute('data-out', '180');
  /** The pitch from 1 s to 5 s of the file (the middle of the tone). */
  const pitch = (crossings: number[]) => crossings.slice(100, 500).reduce((a, b) => a + b, 0) / 4;
  const kept = readBack(await exportIt(app, win, 'Tone kept'));
  console.log(`1 kHz at 50%, keeping the pitch: ${pitch(kept.audio!.crossings!)} Hz, ${kept.audio!.duration.toFixed(3)} s`);
  expect(Math.abs(pitch(kept.audio!.crossings!) - 1000)).toBeLessThan(10);
  await win.getByTestId('keep-pitch').uncheck();
  const lower = readBack(await exportIt(app, win, 'Tone lower'));
  console.log(`1 kHz at 50%, not keeping the pitch: ${pitch(lower.audio!.crossings!)} Hz`);
  expect(Math.abs(pitch(lower.audio!.crossings!) - 500)).toBeLessThan(10);
  await closeApp(app);
});
