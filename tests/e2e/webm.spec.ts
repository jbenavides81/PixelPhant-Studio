import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import path from 'node:path';
import { answerDialogs, blockedRequests, closeApp, FIXTURES, hashes, importFiles, launch, menu, newProject, tempDir } from './helpers';
import { readBack } from './readBack';

// Stop 2h: more export formats (docs/Plan_Phase2.md section 2.8): WebM with VP9 or AV1 video and
// Opus sound. Each file is read back: the right codecs, length, frame count and frame rate; every
// frame matches the timeline; the sound is in sync; and the export's time and its "time left".

const fx = (name: string) => path.join(FIXTURES, name);
const key = (win: Page, k: string) => win.keyboard.press(k);

async function importAll(app: ElectronApplication, win: Page, names: string[]) {
  await importFiles(app, win, names.map(fx));
  await expect(win.getByTestId('media-count')).toHaveText(names.length === 1 ? '1 file' : `${names.length} files`, { timeout: 30_000 });
  for (const n of names) await expect(win.getByTestId('media-list').locator(`[data-name="${n}"]`)).toHaveAttribute('data-state', 'ready');
}

const row = (win: Page, id: string) => win.getByTestId('timeline').locator(`[data-track="${id}"]`);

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

/**
 * Exports in a format, watching the progress: the file, how long it took, and the time left the
 * dialog said halfway through against how long the rest really took.
 */
async function exportAs(app: ElectronApplication, win: Page, format: string): Promise<{ file: string; ms: number; said: number | null; took: number | null }> {
  await answerDialogs(app, { messageResponse: 1 });
  await menu(app, 'export');
  const dialog = win.getByTestId('export-dialog');
  await dialog.getByTestId(`export-format-${format}`).check();
  const ext = format === 'mp4' ? '.mp4' : '.webm';
  await expect(dialog.getByTestId('export-path')).toHaveText(new RegExp(`\\${ext}$`));
  const file = (await dialog.getByTestId('export-path').textContent())!;
  await expect(dialog.getByRole('button', { name: 'Export', exact: true })).toBeEnabled({ timeout: 10_000 });
  const t0 = Date.now();
  await dialog.getByRole('button', { name: 'Export', exact: true }).click();
  // Halfway: what the dialog says is left.
  let said: number | null = null;
  let at = 0;
  for (;;) {
    if (await dialog.getByTestId('export-done').isVisible()) break;
    if (await dialog.getByTestId('export-note').isVisible()) throw new Error(`The ${format} export stopped: ${await dialog.getByTestId('export-note').textContent()}`);
    const failed = dialog.getByTestId('export-failed');
    if (await failed.isVisible()) throw new Error(`The ${format} export failed: ${await failed.textContent()}`);
    const bar = dialog.getByTestId('export-progress');
    if (said === null && (await bar.count())) {
      const done = Number(await bar.getAttribute('aria-valuenow'));
      const total = Number(await bar.getAttribute('aria-valuemax'));
      const secs = await dialog.getByTestId('export-time-left').getAttribute('data-seconds').catch(() => '');
      if (secs && done / total >= 0.4 && done / total <= 0.7) {
        said = Number(secs);
        at = Date.now();
      }
    }
    await win.waitForTimeout(100);
  }
  const ms = Date.now() - t0;
  const took = said === null ? null : (Date.now() - at) / 1000;
  await dialog.getByRole('button', { name: 'Close' }).click();
  return { file, ms, said, took };
}

test('WebM with VP9 and with AV1: the right codecs, length and frames, the sound in sync, and the time left', async ({}, info) => {
  test.setTimeout(600_000);
  const before = hashes(FIXTURES);
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  await importAll(app, win, ['n-beeps.mp4', 'a-1080p30.mp4']);
  // 30 seconds: the beeps (frames 6000 on), then a twice (frames 0 to 299 each time).
  await dropOn(win, 'n-beeps.mp4', 0, 'v1');
  await win.getByTestId('timeline').click({ position: { x: 5, y: 5 } });
  for (let i = 0; i < 3; i++) await key(win, '-');
  await dropOn(win, 'a-1080p30.mp4', 300, 'v1');
  await dropOn(win, 'a-1080p30.mp4', 600, 'v1');
  await expect(row(win, 'v1').locator('[data-testid="clip"]')).toHaveCount(3);
  await answerDialogs(app, { saveAs: path.join(tempDir(), 'Formats.pphant'), messageResponse: 0 });
  await menu(app, 'save-project');
  await expect(win.getByTestId('save-state')).toHaveText('All changes saved');

  // The dialog: three kinds of file, MP4 first and chosen; HEVC only with MP4; the name follows.
  await answerDialogs(app, { messageResponse: 1 });
  await menu(app, 'export');
  const dialog = win.getByTestId('export-dialog');
  await expect(dialog.getByTestId('export-format-mp4')).toBeChecked();
  await expect(dialog.getByTestId('export-path')).toHaveText(/Formats\.mp4$/);
  await dialog.getByTestId('export-format-webm-av1').check();
  await expect(dialog.getByTestId('export-path')).toHaveText(/Formats\.webm$/);
  await expect(dialog.getByText('HEVC')).toHaveCount(0);
  await expect(dialog.getByTestId('export-summary')).toContainText('Made on the');
  await dialog.getByTestId('export-format-mp4').check();
  await expect(dialog.getByTestId('export-path')).toHaveText(/Formats\.mp4$/);
  await dialog.getByRole('button', { name: 'Cancel' }).click();

  const expected = (k: number) => (k < 300 ? 6000 + k : (k - 300) % 300);
  const onsets = (peaks: number[]) => peaks.flatMap((v, i) => (i < 990 && v > 0.2 && (i === 0 || peaks[i - 1] <= 0.2) ? [i / 100] : []));
  const seconds = (ids: number[]) => ids.flatMap((id, i) => (i < 300 && (id - 6000) % 30 === 0 && ids[i - 1] !== id ? [i / 30] : []));
  for (const [format, codec] of [
    ['webm-vp9', 'vp09'],
    ['webm-av1', 'av01'],
  ] as const) {
    // Each export its own name (the next would otherwise ask before replacing the last).
    await answerDialogs(app, { saveAs: path.join(tempDir(), `Formats ${format}.pphant`), messageResponse: 0 });
    await menu(app, 'save-project-as');
    await expect(win.getByTestId('save-state')).toHaveText('All changes saved');
    const r = await exportAs(app, win, format);
    expect(r.file).toMatch(/\.webm$/);
    const rb = readBack(r.file);
    const v = rb.video!;
    const a = rb.audio!;
    console.log(`${format}: ${v.codec} ${v.width}x${v.height}, ${v.frames} frames at ${v.rate.toFixed(2)} fps, ${rb.duration.toFixed(3)} s, sound ${a.codec}; made in ${(r.ms / 1000).toFixed(1)} s; halfway it said ${r.said?.toFixed(1)} s left, and the rest took ${r.took?.toFixed(1)} s`);
    expect(v.codec.startsWith(codec)).toBe(true);
    expect(a.codec).toBe('opus');
    expect([v.width, v.height, v.frames]).toEqual([1920, 1080, 900]);
    expect(Math.abs(v.rate - 30)).toBeLessThan(0.1);
    expect(Math.abs(rb.duration - 30)).toBeLessThan(0.05);
    // Every frame is the timeline's.
    const wrong = v.ids.filter((id, k) => id !== expected(k)).length;
    expect(wrong).toBe(0);
    // The sound: each beep within a frame of its picture.
    const heard = onsets(a.peaks);
    const seen = seconds(v.ids);
    expect(heard.length).toBe(seen.length);
    for (let i = 0; i < seen.length; i++) expect(Math.abs(heard[i] - seen[i])).toBeLessThan(1 / 30 + 0.01);
    // The time left halfway was right: within a third, or 3 seconds.
    if (r.said !== null && r.took !== null) expect(Math.abs(r.said - r.took)).toBeLessThanOrEqual(Math.max(3, r.took / 3));
  }

  expect(await blockedRequests(app)).toEqual([]);
  await closeApp(app);
  expect(hashes(FIXTURES)).toEqual(before);
});
