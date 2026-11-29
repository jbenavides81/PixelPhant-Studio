import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { readCaptions, type CaptionFormat } from '../../src/shared/captionFiles';
import { srtProblems, vttProblems } from '../captionRules';
import { answerDialogs, blockedRequests, closeApp, dialogLog, FIXTURES, hashes, launch, menu, newProject, tempDir } from './helpers';
import { readBack } from './readBack';

// Stop 3e: exporting captions (docs/Plan_Phase3.md section 3.4). Burned into the picture: read back
// from the exported frames, in the right place, at the right frames, matching the preview. As a
// separate .srt file next to the video: read back, the same text and times as the timeline, to the
// frame, and asked about before replacing one. And File > Export captions, as SRT and WebVTT: files
// that follow each format's rules, and that Chromium's own WebVTT reader reads.

const row = (win: Page, id: string) => win.getByTestId('timeline').locator(`[data-track="${id}"]`);
const captions = (win: Page, track = 'cc1') => row(win, track).locator('[data-testid="clip"]');
const sha = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');

/** Each caption on a track, as [start, end, text]. */
async function cues(win: Page, track = 'cc1'): Promise<[number, number, string][]> {
  return captions(win, track).evaluateAll((els) =>
    els.map((e) => {
      const d = (e as HTMLElement).dataset;
      return [Number(d.at), Number(d.at) + Number(d.out) - Number(d.in), d.caption ?? ''] as [number, number, string];
    }),
  );
}

/** A caption file read back with the app's own reader: [start, end, text], in frames at 30 a second. */
function fileCues(file: string, format: CaptionFormat): [number, number, string][] {
  const r = readCaptions(new Uint8Array(readFileSync(file)), format);
  if (!r.ok) throw new Error(r.message);
  return r.cues.map((c) => [Math.round(c.start * 30), Math.round(c.end * 30), c.text]);
}

async function importCaptions(app: ElectronApplication, win: Page, file: string) {
  await answerDialogs(app, { open: [file], messageResponse: 0 });
  await menu(app, 'import-captions');
  const dialog = win.getByTestId('caption-import-dialog');
  await dialog.getByTestId('caption-start-start').check();
  await dialog.getByTestId('caption-import').click();
  await expect(dialog).toBeHidden();
}

async function goToFrame(win: Page, frame: number) {
  await win.getByTestId('show-timeline').click();
  await win.getByLabel('Position').fill(String(frame));
  await expect(win.getByTestId('timeline-screen')).toHaveAttribute('data-frame', String(frame));
}

/** The box round the preview's bright pixels (fractions of the frame, as the read-back measures them), once settled. */
async function previewBox(win: Page): Promise<number[] | null> {
  await expect(win.getByTestId('timeline-screen')).toHaveAttribute('data-rate', '0');
  let last = '';
  for (let i = 0; i < 40; i++) {
    await win.waitForTimeout(60);
    const now = JSON.stringify(
      await win.evaluate(() => {
        const c = document.querySelector<HTMLCanvasElement>('[data-testid="timeline-canvas"]')!;
        const { width: w, height: h } = c;
        const d = c.getContext('2d')!.getImageData(0, 0, w, h).data;
        let x0 = w, y0 = h, x1 = -1, y1 = -1;
        for (let y = 0; y < h; y++)
          for (let x = 0; x < w; x++) {
            const k = (y * w + x) * 4;
            if ((d[k] + d[k + 1] + d[k + 2]) / 3 > 128) {
              x0 = Math.min(x0, x);
              x1 = Math.max(x1, x);
              y0 = Math.min(y0, y);
              y1 = Math.max(y1, y);
            }
          }
        return x1 < 0 ? null : [x0 / w, y0 / h, (x1 + 1) / w, (y1 + 1) / h];
      }),
    );
    if (now === last) return JSON.parse(now);
    last = now;
  }
  return JSON.parse(last);
}

async function saveAs(app: ElectronApplication, win: Page, file: string) {
  await answerDialogs(app, { saveAs: file, messageResponse: 0 });
  await menu(app, 'save-project-as');
  await expect(win.getByTestId('save-state')).toHaveText('All changes saved');
}

test('captions burned into the export are in the right place, at the right frames, matching the preview; the .srt next to it reads back to the frame', async ({}, info) => {
  test.setTimeout(240_000);
  const before = hashes(FIXTURES);
  const dir = tempDir();
  // English: three captions with gaps between them, emoji, Ω, slanted and bold text, two lines.
  const en = path.join(dir, 'Film.en.srt');
  writeFileSync(en, '1\n00:00:00,500 --> 00:00:02,000\nPixelPhantΩ 🎬 <i>café</i>\n\n2\n00:00:02,500 --> 00:00:04,000\nTwo lines\nof text\n\n3\n00:00:04,500 --> 00:00:05,000\n<b>Last</b>\n');
  // French: one caption, in the English track's first gap, so it shows if it's wrongly burned in.
  const fr = path.join(dir, 'Film.fr.srt');
  writeFileSync(fr, '1\n00:00:02,000 --> 00:00:02,500\nPas celui-ci\n');
  const sums = { en: sha(en), fr: sha(fr) };

  const { app, win } = await launch(info.project.name);
  await newProject(win);
  await importCaptions(app, win, en);
  await importCaptions(app, win, fr);
  const timeline = await cues(win);
  expect(timeline).toEqual([
    [15, 60, 'PixelPhantΩ 🎬 <i>café</i>'],
    [75, 120, 'Two lines\nof text'],
    [135, 150, '<b>Last</b>'],
  ]);

  // The preview, at a frame of each English caption (the French one hidden, so only English shows).
  await win.locator('[data-track-head="cc2"]').getByTestId('track-hidden').click();
  const shown: Record<number, number[]> = {};
  for (const f of [30, 100, 140]) {
    await goToFrame(win, f);
    shown[f] = (await previewBox(win))!;
    expect(shown[f], `a caption in the preview at frame ${f}`).not.toBeNull();
    // Inside the safe area for text, at the bottom, in the middle.
    expect(shown[f][1]).toBeGreaterThan(0.7);
    expect(shown[f][3]).toBeLessThanOrEqual(0.905);
    expect(Math.abs((shown[f][0] + shown[f][2]) / 2 - 0.5)).toBeLessThan(0.01);
  }
  await win.locator('[data-track-head="cc2"]').getByTestId('track-hidden').click();

  const project = path.join(dir, 'Film.pphant');
  await saveAs(app, win, project);
  const video = path.join(dir, 'Film.mp4');
  const sidecar = path.join(dir, 'Film.srt');
  // A caption file is already where the new one goes: the dialog says so, and the app asks first.
  writeFileSync(sidecar, 'the owner’s captions');

  await answerDialogs(app, { messageResponse: 1 });
  await menu(app, 'export');
  const dialog = win.getByTestId('export-dialog');
  await expect(dialog.getByTestId('export-captions')).toBeVisible();
  // English is chosen, the separate file is ticked, and burning in isn't, at first.
  await expect(dialog.getByTestId('export-caption-track')).toHaveValue('cc1');
  await expect(dialog.getByTestId('export-caption-file')).toBeChecked();
  await expect(dialog.getByTestId('export-burn-captions')).not.toBeChecked();
  await expect(dialog.getByTestId('export-caption-file').locator('..')).toContainText('Film.srt');
  await expect(dialog.getByTestId('export-captions-exist')).toBeVisible();
  await dialog.getByTestId('export-burn-captions').check();
  const exportButton = dialog.getByRole('button', { name: 'Export', exact: true });
  await expect(exportButton).toBeEnabled({ timeout: 10_000 });
  // Cancel, when asked about replacing it: nothing is written, and the file there is kept.
  await exportButton.click();
  await expect.poll(async () => (await dialogLog(app)).filter((d) => d.kind === 'message').map((d) => d.message)).toContain('Film.srt already exists.');
  await expect(exportButton).toBeVisible();
  expect(readFileSync(sidecar, 'utf8')).toBe('the owner’s captions');
  expect(readdirSync(dir).sort()).toEqual(['Film.en.srt', 'Film.fr.srt', 'Film.pphant', 'Film.srt']);
  // Replace, this time.
  await answerDialogs(app, { messageResponse: 0 });
  await exportButton.click();
  await expect(dialog.getByTestId('export-done')).toHaveText('Exported Film.mp4 and its captions, Film.srt.', { timeout: 120_000 });
  await dialog.getByRole('button', { name: 'Close' }).click();
  expect(readdirSync(dir).sort()).toEqual(['Film.en.srt', 'Film.fr.srt', 'Film.mp4', 'Film.pphant', 'Film.srt']);

  // The separate file: SRT's rules, and read back, the same text and times as the timeline, to the frame.
  const srt = readFileSync(sidecar, 'utf8');
  expect(srtProblems(srt)).toEqual([]);
  expect(fileCues(sidecar, 'srt')).toEqual(timeline);

  // Burned in: read back from every frame. Only the English captions, at exactly their frames, where the preview has them.
  const rb = readBack(video, false, [], true);
  expect(rb.video!.frames).toBe(150);
  const boxes = rb.video!.boxes!;
  const near = (a: number[] | null, b: number[]) => !!a && a.every((v, i) => Math.abs(v - b[i]) < 0.006);
  const expected = (f: number) => (f >= 15 && f < 60 ? 30 : f >= 75 && f < 120 ? 100 : f >= 135 ? 140 : null);
  let worst = 0;
  for (let f = 0; f < 150; f++) {
    const want = expected(f);
    if (want !== null && boxes[f]) worst = Math.max(worst, ...boxes[f]!.map((v, i) => Math.abs(v - shown[want][i])));
    if (want === null) expect(boxes[f], `nothing at frame ${f}`).toBeNull();
    else expect(near(boxes[f], shown[want]), `frame ${f}: ${boxes[f]} where the preview has ${shown[want].map((v) => v.toFixed(4))}`).toBe(true);
  }

  console.log(`burned-in captions: at most ${worst.toFixed(4)} of the frame from where the preview has them`);

  // Exported without burning in: the picture has no captions, and the file is written again.
  await answerDialogs(app, { messageResponse: 0 });
  await menu(app, 'export');
  await expect(dialog.getByTestId('export-burn-captions')).not.toBeChecked();
  await expect(exportButton).toBeEnabled({ timeout: 10_000 });
  await exportButton.click();
  await expect(dialog.getByTestId('export-done')).toBeVisible({ timeout: 120_000 });
  await dialog.getByRole('button', { name: 'Close' }).click();
  expect(readBack(video, false, [], true).video!.boxes!.every((b) => b === null)).toBe(true);
  expect(readdirSync(dir).filter((f) => f.endsWith('.partial'))).toEqual([]);

  expect(sha(en)).toBe(sums.en);
  expect(sha(fr)).toBe(sums.fr);
  expect(await blockedRequests(app)).toEqual([]);
  await closeApp(app);
  expect(hashes(FIXTURES)).toEqual(before);
});

test('File > Export captions writes SRT and WebVTT files that follow their rules, and that Chromium reads', async ({}, info) => {
  test.setTimeout(180_000);
  const dir = tempDir();
  const en = path.join(dir, 'Talk.en.srt');
  writeFileSync(en, '1\n00:00:01,000 --> 00:00:02,000\nFish & chips <3\n\n2\n00:00:02,000 --> 00:00:03,500\n<b>Zoë</b> says a < b > c\n<i>Ωmega 🎬</i>\n');
  const { app, win } = await launch(info.project.name);
  await newProject(win);

  // With no captions: a plain message, nothing to choose.
  await menu(app, 'export-captions');
  const dialog = win.getByTestId('caption-export-dialog');
  await expect(dialog).toContainText('There are no captions to export');
  await dialog.getByRole('button', { name: 'Close' }).click();

  await importCaptions(app, win, en);
  const timeline = await cues(win);
  expect(timeline).toEqual([
    [30, 60, 'Fish & chips <3'],
    [60, 105, '<b>Zoë</b> says a < b > c\n<i>Ωmega 🎬</i>'],
  ]);

  // SRT, starting with the project's name and the track's language.
  const srtFile = path.join(dir, 'Out.srt');
  await answerDialogs(app, { saveAs: srtFile, messageResponse: 0 });
  await menu(app, 'export-captions');
  await expect(dialog.getByTestId('caption-export-track')).toHaveValue('cc1');
  await expect(dialog.getByTestId('caption-export-srt')).toBeChecked();
  await dialog.getByTestId('caption-export-save').click();
  await expect(dialog.getByTestId('caption-export-done')).toHaveText('Exported Out.srt.');
  await dialog.getByRole('button', { name: 'Close' }).click();
  const asked = (await dialogLog(app)).filter((d) => d.kind === 'save').at(-1)!;
  expect(path.basename(asked.defaultPath!)).toMatch(/\.en\.srt$/);
  const srt = readFileSync(srtFile, 'utf8');
  expect(srtProblems(srt)).toEqual([]);
  expect(fileCues(srtFile, 'srt')).toEqual(timeline);

  // WebVTT, chosen without an extension: ".vtt" is added.
  await answerDialogs(app, { saveAs: path.join(dir, 'Out'), messageResponse: 0 });
  await menu(app, 'export-captions');
  await dialog.getByTestId('caption-export-vtt').check();
  await dialog.getByTestId('caption-export-save').click();
  await expect(dialog.getByTestId('caption-export-done')).toHaveText('Exported Out.vtt.');
  await dialog.getByRole('button', { name: 'Close' }).click();
  const vttFile = path.join(dir, 'Out.vtt');
  const vtt = readFileSync(vttFile, 'utf8');
  expect(vttProblems(vtt)).toEqual([]);
  expect(vtt).toContain('Fish &amp; chips &lt;3');
  expect(fileCues(vttFile, 'vtt')).toEqual(timeline);

  // Chromium's own WebVTT reader (the one a web page's <track> uses) reads the same captions.
  const read = await win.evaluate(async (text) => {
    const v = document.createElement('video');
    const t = document.createElement('track');
    t.kind = 'captions';
    t.src = URL.createObjectURL(new Blob([text], { type: 'text/vtt' }));
    v.append(t);
    document.body.append(v);
    t.track.mode = 'hidden';
    try {
      await new Promise<void>((resolve, reject) => {
        t.addEventListener('load', () => resolve());
        t.addEventListener('error', () => reject(new Error("Chromium couldn't read it")));
        setTimeout(() => reject(new Error('Chromium took too long')), 10_000);
      });
      return [...(t.track.cues ?? [])].map((c) => {
        const cue = c as VTTCue;
        return [Math.round(cue.startTime * 30), Math.round(cue.endTime * 30), cue.getCueAsHTML().textContent, cue.getCueAsHTML().querySelectorAll('b, i').length];
      });
    } finally {
      v.remove();
    }
  }, vtt);
  expect(read).toEqual([
    [30, 60, 'Fish & chips <3', 0],
    [60, 105, 'Zoë says a < b > c\nΩmega 🎬', 2],
  ]);

  // The file chosen is replaced only when asked: Windows' Save dialog asks about the name chosen; the app asks about one that gained ".vtt".
  writeFileSync(path.join(dir, 'Kept.vtt'), 'the owner’s file');
  await answerDialogs(app, { saveAs: path.join(dir, 'Kept'), messageResponse: 1 });
  await menu(app, 'export-captions');
  await dialog.getByTestId('caption-export-vtt').check();
  await dialog.getByTestId('caption-export-save').click();
  await expect(dialog.getByTestId('caption-export-save')).toBeEnabled();
  expect(readFileSync(path.join(dir, 'Kept.vtt'), 'utf8')).toBe('the owner’s file');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  expect(readdirSync(dir).filter((f) => /saving|partial/.test(f))).toEqual([]);
  expect(existsSync(path.join(dir, 'Kept'))).toBe(false);

  expect(await blockedRequests(app)).toEqual([]);
  await closeApp(app);
});
