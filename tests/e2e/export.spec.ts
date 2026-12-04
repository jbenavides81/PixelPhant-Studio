import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { answerDialogs, blockedRequests, closeApp, dialogLog, dragOntoTimeline, FIXTURES, expectSpeed, hashes, importFiles, launch, menu, newProject, NO_GRAPHICS_CARD, tempDir } from './helpers';
import { readBack } from './readBack';

// Stop 1e: export (Phase 0 plan, section 11; docs/Roadmap.md, stop 1e).

const fx = (name: string) => path.join(FIXTURES, name);
const manifest = JSON.parse(readFileSync(fx('manifest.json'), 'utf8')) as { videos: Record<string, { firstFrameNumber: number; frameRate: { num: number; den: number }; frames: number }> };

async function importAll(app: ElectronApplication, win: Page, names: string[]) {
  await importFiles(app, win, names.map(fx));
  await expect(win.getByTestId('media-count')).toHaveText(names.length === 1 ? '1 file' : `${names.length} files`, { timeout: 30_000 });
  for (const n of names) await expect(win.getByTestId('media-list').locator(`[data-name="${n}"]`)).toHaveAttribute('data-state', 'ready');
}

async function dropMedia(win: Page, name: string, frame: number) {
  await dragOntoTimeline(win, win.getByTestId('media-list').locator(`[data-name="${name}"]`).locator('.pp-media-main'), frame, 60);
}

const spans = async (win: Page, kind: 'video' | 'audio') =>
  win
    .getByTestId(`track-${kind}`)
    .getByTestId('clip')
    .evaluateAll((els) => els.map((e) => [Number(e.getAttribute('data-at')), Number(e.getAttribute('data-in')), Number(e.getAttribute('data-out'))]));

/** Saves the project as `file` (Ctrl+S, answering the Save dialog). */
async function saveAs(app: ElectronApplication, win: Page, file: string) {
  await answerDialogs(app, { saveAs: file, messageResponse: 0 });
  await menu(app, 'save-project');
  await expect(win.getByTestId('save-state')).toHaveText('All changes saved');
}

/** File > Export, then Export, and waits for it to finish. */
async function exportNow(app: ElectronApplication, win: Page, options: { preset?: string; messageResponse?: number } = {}) {
  await answerDialogs(app, { messageResponse: options.messageResponse ?? 1 });
  await menu(app, 'export');
  const dialog = win.getByTestId('export-dialog');
  await expect(dialog).toBeVisible();
  if (options.preset) await dialog.locator(`input[name="export-preset"][value="${options.preset}"]`).check();
  await expect(dialog.getByRole('button', { name: 'Export', exact: true })).toBeEnabled({ timeout: 10_000 });
  await dialog.getByRole('button', { name: 'Export', exact: true }).click();
  return dialog;
}

/** The source frame number the preview (and so the export) shows at a timeline frame: the closest one. */
function expectedId(name: string, clip: number[], k: number, projectFps = 30) {
  const v = manifest.videos[name];
  const srcFps = v.frameRate.num / v.frameRate.den;
  const t = (clip[1] + (k - clip[0])) / projectFps;
  return v.firstFrameNumber + Math.min(v.frames - 1, Math.floor(t * srcFps + 0.5 - 1e-6));
}

test('exports the timeline as an MP4 that matches it: frames, size, rate, codecs and the sound in sync', async ({}, info) => {
  test.setTimeout(240_000);
  const before = hashes(FIXTURES);
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  await importAll(app, win, ['a-1080p30.mp4', 'c-1080p2997.mp4', 'd-4k30.mp4']);
  // A second of nothing, then a (300 frames), c (29.97 fps, 90 frames) and d (4K, 90 frames).
  await dropMedia(win, 'a-1080p30.mp4', 30);
  await dropMedia(win, 'c-1080p2997.mp4', 330);
  await dropMedia(win, 'd-4k30.mp4', 420);
  const video = await spans(win, 'video');
  expect(video.map((s) => s[0])).toEqual([30, 330, 420]);
  const end = video.at(-1)![0] + video.at(-1)![2] - video.at(-1)![1];
  expect(end).toBe(510);

  // Saved under a name with spaces, Ω and characters a shell would treat specially.
  const dir = tempDir();
  const projectFile = path.join(dir, 'Summer trip Ω & co; (final) $HOME %TEMP% `x`.pphant');
  await saveAs(app, win, projectFile);
  const dialog = await exportNow(app, win);
  await expect(dialog.getByTestId('export-done')).toBeVisible({ timeout: 180_000 });
  const file = path.join(dir, 'Summer trip Ω & co; (final) $HOME %TEMP% `x`.mp4');
  await expect(dialog.getByTestId('export-done')).toHaveText(`Exported ${path.basename(file)}.`);
  expect(readdirSync(dir).sort()).toEqual([path.basename(projectFile), path.basename(file)].sort());

  const r = readBack(file);
  console.log(`export: ${r.video?.frames} frames, ${r.video?.codec}, ${r.audio?.codec}, ${r.duration.toFixed(3)} s, sound starts at ${r.audio?.onset?.toFixed(4)} s`);
  // Length, frame count, size, frame rate and codecs.
  expect(r.video).not.toBeNull();
  expect(r.video!.frames).toBe(510);
  expect([r.video!.width, r.video!.height]).toEqual([1920, 1080]);
  expect(r.video!.rate).toBeCloseTo(30, 1);
  expect(r.video!.codec).toMatch(/^avc1\./);
  expect(r.audio!.codec).toBe('mp4a.40.2');
  expect([r.audio!.sampleRate, r.audio!.channels]).toEqual([48000, 2]);
  expect(Math.abs(r.duration - 17)).toBeLessThan(1 / 30);
  // Every frame: black for the gap, then the source frame the timeline shows there.
  const wrong: string[] = [];
  for (let k = 0; k < 510; k++) {
    if (k < 30) {
      if (r.video!.light[k] > 3) wrong.push(`${k}: not black`);
      continue;
    }
    const [clip, name] = k < 330 ? [video[0], 'a-1080p30.mp4'] : k < 420 ? [video[1], 'c-1080p2997.mp4'] : [video[2], 'd-4k30.mp4'];
    const want = expectedId(name, clip, k);
    if (r.video!.ids[k] !== want) wrong.push(`${k}: ${r.video!.ids[k]}, not ${want}`);
  }
  expect(wrong).toEqual([]);
  // The sound starts with the first picture: a's own sound starts a few milliseconds in (its
  // encoder's start-up), so the export's starts exactly that long after the 1 s gap.
  const source = readBack(fx('a-1080p30.mp4'));
  expect(r.audio!.onset).not.toBeNull();
  console.log(`sound vs picture: ${((r.audio!.onset! - 1 - source.audio!.onset!) * 1000).toFixed(2)} ms`);
  expect(Math.abs(r.audio!.onset! - 1 - source.audio!.onset!)).toBeLessThan(0.005);
  expect(Math.abs(r.audio!.onset! - 1)).toBeLessThan(1 / 30);
  expect(Math.abs(r.audio!.duration - 17)).toBeLessThan(1 / 30);

  expect(existsSync(`${file}.partial`)).toBe(false);
  expect(await blockedRequests(app)).toEqual([]);
  await closeApp(app);
  expect(hashes(FIXTURES)).toEqual(before);
});

async function goToFrame(win: Page, frame: number) {
  await win.getByTestId('show-timeline').click();
  await win.getByLabel('Position').fill(String(frame));
  await expect(win.getByTestId('timeline-screen')).toHaveAttribute('data-frame', String(frame));
  await win.getByTestId('timeline-screen').click();
}

test('Cancel leaves nothing behind; an existing file is replaced only after asking; closing while exporting asks', async ({}, info) => {
  test.setTimeout(240_000);
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  await importAll(app, win, ['a-1080p30.mp4']);
  await dropMedia(win, 'a-1080p30.mp4', 0);
  const dir = tempDir();
  const projectFile = path.join(dir, 'Cancel test.pphant');
  await saveAs(app, win, projectFile);
  const file = path.join(dir, 'Cancel test.mp4');

  // Cancel part way: no file, and no partial file.
  let dialog = await exportNow(app, win, { preset: '4k30' });
  await expect(dialog.getByTestId('export-progress-text')).toContainText('frame', { timeout: 30_000 });
  await expect(dialog.getByTestId('export-progress')).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel the export' }).click();
  await expect(dialog.getByTestId('export-note')).toHaveText('The export was cancelled. Nothing was saved.', { timeout: 10_000 });
  expect(readdirSync(dir)).toEqual([path.basename(projectFile)]);
  // Escape cancels too.
  await dialog.getByRole('button', { name: 'Export', exact: true }).click();
  await expect(dialog.getByTestId('export-progress-text')).toContainText('frame', { timeout: 30_000 });
  await win.keyboard.press('Escape');
  await expect(dialog.getByTestId('export-note')).toBeVisible({ timeout: 10_000 });
  expect(readdirSync(dir)).toEqual([path.basename(projectFile)]);
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(dialog).toHaveCount(0);

  // A file already there: the dialog says so, and Export asks first. Cancel keeps it as it was.
  writeFileSync(file, 'Not a video: the owner\'s own file.');
  dialog = await exportNow(app, win, { messageResponse: 1 });
  await expect(dialog.getByTestId('export-exists')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Export', exact: true })).toBeVisible();
  expect((await dialogLog(app)).filter((d) => d.kind === 'message').map((d) => d.message)).toContain('Cancel test.mp4 already exists.');
  expect(readFileSync(file, 'utf8')).toBe('Not a video: the owner\'s own file.');
  // Replace: the new video takes its place.
  await answerDialogs(app, { messageResponse: 0 });
  await dialog.getByRole('button', { name: 'Export', exact: true }).click();
  await expect(dialog.getByTestId('export-done')).toBeVisible({ timeout: 120_000 });
  expect(readBack(file, true).video!.frames).toBe(300);
  expect(readdirSync(dir).sort()).toEqual([path.basename(projectFile), path.basename(file)].sort());
  await dialog.getByRole('button', { name: 'Close' }).click();

  // Change…: a name without .mp4 gets it; a file the project uses can't be replaced.
  await answerDialogs(app, { saveAs: path.join(dir, 'Another name') });
  await menu(app, 'export');
  dialog = win.getByTestId('export-dialog');
  await dialog.getByRole('button', { name: 'Change…' }).click();
  await expect(dialog.getByTestId('export-path')).toHaveText(path.join(dir, 'Another name.mp4'));
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  // (A copy of the test media, so a mistake here could never touch the real fixtures.)
  const copy = path.join(dir, 'a copy.mp4');
  writeFileSync(copy, readFileSync(fx('a-1080p30.mp4')));
  const copyHash = hashes(dir)['a copy.mp4'];
  await importFiles(app, win, [copy]);
  await expect(win.getByTestId('media-count')).toHaveText('2 files', { timeout: 30_000 });
  await answerDialogs(app, { saveAs: copy, messageResponse: 0 });
  await menu(app, 'export');
  await dialog.getByRole('button', { name: 'Change…' }).click();
  await expect(dialog.getByTestId('export-path')).toHaveText(copy);
  await dialog.getByRole('button', { name: 'Export', exact: true }).click();
  await expect(dialog.getByRole('alert')).toHaveText("The project uses that file, so it can't be replaced. Choose another name.");
  expect(hashes(dir)['a copy.mp4']).toBe(copyHash);
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();

  // Closing the window while exporting asks; stopping leaves no partial file.
  dialog = await exportNow(app, win, { preset: '4k30', messageResponse: 0 });
  await expect(dialog.getByTestId('export-progress-text')).toContainText('frame', { timeout: 30_000 });
  await app.close();
  expect(readdirSync(dir).filter((n) => n.endsWith('.partial'))).toEqual([]);
});

test('presets, fades and the processor-only encoder: 1080p60 from a 30 fps project, 4K on the processor', async ({}, info) => {
  test.setTimeout(300_000);
  const before = hashes(FIXTURES);
  let { app, win } = await launch(info.project.name);
  await newProject(win);
  await importAll(app, win, ['a-1080p30.mp4']);
  await dropMedia(win, 'a-1080p30.mp4', 0);
  // A 30-frame fade-in on the picture and the sound (Alt+Shift+[ fades both).
  await goToFrame(win, 30);
  await win.getByTestId('track-video').getByTestId('clip').first().click({ position: { x: 200, y: 40 } });
  await win.keyboard.press('Alt+Shift+BracketLeft');
  await expect(win.getByTestId('track-audio').getByTestId('clip').first()).toHaveAttribute('data-fade-in', '30');
  const dir = tempDir();
  await saveAs(app, win, path.join(dir, 'Presets.pphant'));
  const offered = await (async () => {
    await menu(app, 'export');
    const d = win.getByTestId('export-dialog');
    await expect(d.getByRole('button', { name: 'Export', exact: true })).toBeEnabled({ timeout: 10_000 });
    const ids = await d.locator('input[name="export-preset"]').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
    await expect(d.getByTestId('export-summary')).toContainText(NO_GRAPHICS_CARD ? 'Made on the processor (slower).' : 'Made on the graphics card.');
    await d.getByRole('button', { name: 'Cancel', exact: true }).click();
    return ids;
  })();
  console.log(`presets offered: ${offered.join(', ')}`);
  expect(offered.slice(0, 4)).toEqual(['match', '1080p30', '1080p60', '4k30']);

  // 1080p60: every timeline frame shows twice; the fade starts black and ends on frame 30.
  let dialog = await exportNow(app, win, { preset: '1080p60' });
  await expect(dialog.getByTestId('export-done')).toBeVisible({ timeout: 120_000 });
  let r = readBack(path.join(dir, 'Presets.mp4'));
  expect(r.video!.frames).toBe(600);
  expect(r.video!.rate).toBeCloseTo(60, 1);
  expect([r.video!.width, r.video!.height]).toEqual([1920, 1080]);
  const wrong = r.video!.ids.map((id, n) => [n, id] as const).filter(([n, id]) => n >= 60 && id !== Math.floor(n / 2));
  expect(wrong).toEqual([]);
  // Brightness against the same source frame without a fade: 0 at the start, about half at frame 15
  // (the smooth curve is at 0.5 there), and all of it from frame 30.
  const source = readBack(fx('a-1080p30.mp4')).video!.light;
  const ratio = (k: number) => r.video!.light[k * 2] / source[k];
  console.log(`fade-in brightness at timeline frames 0, 10, 15, 20, 30, 60: ${[0, 10, 15, 20, 30, 60].map((k) => ratio(k).toFixed(2)).join(', ')}`);
  expect(r.video!.light[0]).toBeLessThanOrEqual(3);
  expect(ratio(15)).toBeGreaterThan(0.35);
  expect(ratio(15)).toBeLessThan(0.65);
  expect(ratio(10)).toBeLessThan(ratio(15));
  expect(ratio(20)).toBeGreaterThan(ratio(15));
  for (const k of [30, 45, 60, 120]) expect(Math.abs(ratio(k) - 1)).toBeLessThan(0.06);
  // The sound fades in with it: silent at first, about half way at half a second, full after a second.
  const peaks = r.audio!.peaks;
  console.log(`sound fade-in peaks at 0, 0.25, 0.5, 1.5 s: ${[peaks[0], peaks[25], peaks[50], peaks[150]].join(', ')}`);
  expect(peaks[0]).toBeLessThan(0.01);
  expect(peaks[50]).toBeGreaterThan(0.06);
  expect(peaks[50]).toBeLessThan(0.14);
  expect(peaks[150]).toBeGreaterThan(0.18);
  await dialog.getByRole('button', { name: 'Close' }).click();

  // HEVC, where offered, makes a playable HEVC file.
  if (offered.includes('4k30-hevc')) {
    dialog = await exportNow(app, win, { preset: '4k30-hevc', messageResponse: 0 });
    await expect(dialog.getByTestId('export-done')).toBeVisible({ timeout: 180_000 });
    r = readBack(path.join(dir, 'Presets.mp4'));
    expect(r.video!.codec).toMatch(/^(hvc1|hev1)\./);
    expect([r.video!.width, r.video!.height, r.video!.frames]).toEqual([3840, 2160, 300]);
    expect(r.video!.ids.slice(30)).toEqual(Array.from({ length: 270 }, (_, i) => i + 30));
  }
  await closeApp(app);

  // On the processor (as on a PC with no graphics card encoder): 4K H.264 still works, no HEVC.
  ({ app, win } = await launch(info.project.name, undefined, { PIXELPHANT_EXPORT_SOFTWARE: '1' }));
  await newProject(win, '4K, 30 frames a second');
  await importAll(app, win, ['d-4k30.mp4']);
  await dropMedia(win, 'd-4k30.mp4', 0);
  await saveAs(app, win, path.join(dir, 'Processor.pphant'));
  await menu(app, 'export');
  dialog = win.getByTestId('export-dialog');
  await expect(dialog.getByTestId('export-summary')).toContainText('Made on the processor (slower).', { timeout: 10_000 });
  expect(await dialog.locator('input[name="export-preset"][value="4k30-hevc"]').count()).toBe(0);
  await dialog.getByRole('button', { name: 'Export', exact: true }).click();
  await expect(dialog.getByTestId('export-done')).toBeVisible({ timeout: 180_000 });
  await expect(dialog).toContainText('on the processor');
  r = readBack(path.join(dir, 'Processor.mp4'));
  expect(r.video!.codec).toMatch(/^avc1\./);
  expect([r.video!.width, r.video!.height, r.video!.frames]).toEqual([3840, 2160, 90]);
  expect(r.video!.ids).toEqual(Array.from({ length: 90 }, (_, i) => 3000 + i));
  expect(await blockedRequests(app)).toEqual([]);
  await closeApp(app);
  expect(hashes(FIXTURES)).toEqual(before);
});

/** Makes a long project from a saved one: its first linked picture and sound, `times` over, end to end. */
function repeatClips(projectFile: string, times: number) {
  const p = JSON.parse(readFileSync(projectFile, 'utf8'));
  const [v, a] = [p.tracks.find((t: { kind: string }) => t.kind === 'video'), p.tracks.find((t: { kind: string }) => t.kind === 'audio')];
  const [cv, ca] = [v.clips[0], a.clips[0]];
  const len = cv.out - cv.in;
  v.clips = [];
  a.clips = [];
  for (let i = 0; i < times; i++) {
    v.clips.push({ ...cv, id: `v${i}`, at: i * len, linkedTo: `s${i}` });
    a.clips.push({ ...ca, id: `s${i}`, at: i * len, linkedTo: `v${i}` });
  }
  writeFileSync(projectFile, JSON.stringify(p, null, 2));
}

test('export speed meets the Phase 0 targets: 10 minutes of 1080p30 in under 3 minutes, 4K30 in under real time', async ({}, info) => {
  test.setTimeout(900_000);
  const { app, win } = await launch(info.project.name);
  const dir = tempDir();
  const results: string[] = [];
  for (const [name, preset, file, times, limitMs] of [
    ['Speed 1080p', '1080p, 30 frames a second', 'a-1080p30.mp4', 60, 180_000],
    ['Speed 4K', '4K, 30 frames a second', 'd-4k30.mp4', 20, 60_000],
  ] as const) {
    // With no graphics card (GitHub's machines), a shorter export, and its time isn't checked.
    const copies = NO_GRAPHICS_CARD ? 6 : times;
    await newProject(win, preset);
    await importAll(app, win, [file]);
    await dropMedia(win, file, 0);
    const projectFile = path.join(dir, `${name}.pphant`);
    await saveAs(app, win, projectFile);
    repeatClips(projectFile, copies);
    await answerDialogs(app, { open: [projectFile], messageResponse: 0 });
    await menu(app, 'open-project');
    await expect(win.getByTestId('track-video').getByTestId('clip')).toHaveCount(copies, { timeout: 30_000 });
    const started = Date.now();
    const dialog = await exportNow(app, win);
    await expect(dialog.getByTestId('export-time-left')).toHaveText(/^(About|A few seconds)/, { timeout: 60_000 });
    await expect(dialog.getByTestId('export-done')).toBeVisible({ timeout: (NO_GRAPHICS_CARD ? 5 : 1) * limitMs + 60_000 });
    const ms = Date.now() - started;
    const r = readBack(path.join(dir, `${name}.mp4`), true);
    const seconds = r.video!.frames / 30;
    results.push(`${name}: ${seconds} s of video in ${(ms / 1000).toFixed(1)} s (${((seconds * 1000) / ms).toFixed(2)}x real time)`);
    expect(r.video!.frames).toBe(copies * (file.startsWith('a') ? 300 : 90));
    expectSpeed(`${name}: export time`, () => expect(ms).toBeLessThan(limitMs));
    await dialog.getByRole('button', { name: 'Close' }).click();
  }
  console.log(results.join('\n'));
  await closeApp(app);
});