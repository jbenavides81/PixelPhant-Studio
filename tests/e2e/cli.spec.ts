import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { readCaptions } from '../../src/shared/captionFiles';
import { answerDialogs, blockedRequests, closeApp, FIXTURES, hashes, importFiles, launch, menu, newProject, PACKAGED_DIR, PACKAGED_EXE, ROOT, tempDir } from './helpers';
import { readBack } from './readBack';

// Stop 4b: rendering from the command line (docs/Plan_Phase4.md section 4). The same project
// rendered from the command line and exported from the window gives the same frames and sound.
// A missing project, a damaged one, missing media and a file already there each give a plain
// message and an exit code, and leave no .partial file. No network request is made.

const electronExe = createRequire(import.meta.url)('electron') as unknown as string;

/** Runs the command line, as pixelphant.cmd does, and waits for it. */
function cli(project: string, args: string[], extraEnv: Record<string, string> = {}) {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) if (v !== undefined) env[k] = v;
  delete env.ELECTRON_RENDERER_URL;
  delete env.ELECTRON_RUN_AS_NODE;
  Object.assign(env, { PIXELPHANT_TEST_WINDOW: 'left' }, extraEnv);
  const r = project === 'packaged' ? spawnSync(PACKAGED_EXE, ['--cli', ...args], { env, encoding: 'utf8', timeout: 240_000 }) : spawnSync(electronExe, [ROOT, '--cli', ...args], { env, encoding: 'utf8', timeout: 240_000 });
  return { code: r.status, out: r.stdout ?? '', err: r.stderr ?? '' };
}

const partials = (dir: string) => readdirSync(dir).filter((f) => f.endsWith('.partial'));

async function makeProject(app: ElectronApplication, win: Page, dir: string): Promise<string> {
  await newProject(win);
  await importFiles(app, win, [path.join(FIXTURES, 'a-1080p30.mp4')]);
  await expect(win.getByTestId('media-list').locator('[data-state="ready"]')).toHaveCount(1, { timeout: 30_000 });
  await win.getByTestId('media-list').locator('.pp-media-main').first().dragTo(win.getByTestId('timeline'), { targetPosition: { x: 1, y: 60 } });
  await answerDialogs(app, { open: [path.join(FIXTURES, 'v-captions.en.srt')], messageResponse: 0 });
  await menu(app, 'import-captions');
  await win.getByTestId('caption-import').click();
  const projectPath = path.join(dir, 'Film Ω.pphant');
  await answerDialogs(app, { saveAs: projectPath, messageResponse: 0 });
  await menu(app, 'save-project');
  await expect(win.getByTestId('save-state')).toHaveText('All changes saved');
  return projectPath;
}

test('the help, the version, and words it can\'t follow', async ({}, info) => {
  const help = cli(info.project.name, ['--help']);
  expect(help.code).toBe(0);
  expect(help.out).toContain('pixelphant --render "My film.pphant"');
  expect(help.out).toContain('--caption-file TRACK');
  const version = cli(info.project.name, ['--version']);
  expect(version.code).toBe(0);
  expect(version.out.trim()).toMatch(/^PixelPhant Studio \d+\.\d+\.\d+$/);
  const bad = cli(info.project.name, ['--render', 'x.pphant', '--colour', 'red']);
  expect(bad.code).toBe(1);
  expect(bad.err).toContain('"--colour" isn\'t one of the choices.');
  expect(cli(info.project.name, ['--render', 'x.pphant', '--kind', 'webm-vp9', '--out', 'x.mp4']).err).toContain('--out must end in .webm');
  if (info.project.name === 'packaged') expect(existsSync(path.join(PACKAGED_DIR, 'pixelphant.cmd'))).toBe(true);
});

test('a command-line render matches the window\'s export, captions too, with nothing fetched', async ({}, info) => {
  test.setTimeout(300_000);
  const before = hashes(FIXTURES);
  const dir = tempDir();
  const { app, win } = await launch(info.project.name);
  const projectPath = await makeProject(app, win, dir);
  // The window's export, with the captions burned in and as a file.
  const fromWindow = path.join(dir, 'From the window.mp4');
  await answerDialogs(app, { saveAs: fromWindow, messageResponse: 0 });
  await menu(app, 'export');
  const dialog = win.getByTestId('export-dialog');
  await expect(dialog.getByRole('button', { name: 'Export', exact: true })).toBeEnabled({ timeout: 10_000 });
  await dialog.getByRole('button', { name: 'Change…' }).click();
  await dialog.getByTestId('export-burn-captions').check();
  const windowHardware = (await dialog.getByTestId('export-summary').textContent())?.includes('graphics card');
  await dialog.getByRole('button', { name: 'Export', exact: true }).click();
  await expect(dialog.getByTestId('export-done')).toBeVisible({ timeout: 120_000 });
  await dialog.getByRole('button', { name: 'Close' }).click();

  // The same from the command line, while the app is open.
  const fromCli = path.join(dir, 'From the command line.mp4');
  const r = cli(info.project.name, ['--render', projectPath, '--out', fromCli, '--captions', 'V-CAPTIONS.EN', '--caption-file', 'v-captions.en'], windowHardware ? {} : { PIXELPHANT_EXPORT_SOFTWARE: '1' });
  console.log(r.out);
  expect(r.err).toBe('');
  expect(r.code).toBe(0);
  expect(r.out).toContain(`Rendering Film Ω.pphant to ${fromCli}`);
  expect(r.out).toContain('Same as the project (1920 × 1080, 30 frames a second), MP4');
  expect(r.out).toMatch(/Made .*From the command line\.mp4 \(.+\) in /);
  expect(r.out).toContain('And its captions, ');
  expect(partials(dir)).toEqual([]);

  const a = readBack(fromWindow);
  const b = readBack(fromCli);
  expect(b.video!.frames).toBe(a.video!.frames);
  expect(b.video!.ids).toEqual(a.video!.ids);
  expect(b.video!.width).toBe(a.video!.width);
  for (const [i, l] of a.video!.light.entries()) expect(Math.abs(b.video!.light[i] - l)).toBeLessThan(2);
  expect(b.audio!.duration).toBeCloseTo(a.audio!.duration, 3);
  for (const [i, p] of a.audio!.peaks.entries()) expect(Math.abs(b.audio!.peaks[i] - p)).toBeLessThan(0.02);
  // The caption files are the same.
  const srt = (f: string) => {
    const c = readCaptions(new Uint8Array(readFileSync(f)), 'srt');
    if (!c.ok) throw new Error(c.message);
    return c.cues;
  };
  expect(srt(path.join(dir, 'From the command line.srt'))).toEqual(srt(path.join(dir, 'From the window.srt')));

  // Without --out: next to the project, named after it; then, being there, not replaced.
  const plain = cli(info.project.name, ['--render', projectPath, '--preset', 'project']);
  expect(plain.code).toBe(0);
  expect(existsSync(path.join(dir, 'Film Ω.mp4'))).toBe(true);
  const again = cli(info.project.name, ['--render', projectPath]);
  expect(again.code).toBe(2);
  expect(again.err).toContain('Film Ω.mp4 is already there. Add --replace to replace it');
  const replaced = cli(info.project.name, ['--render', projectPath, '--replace']);
  expect(replaced.code).toBe(0);
  expect(partials(dir)).toEqual([]);

  expect(await blockedRequests(app)).toEqual([]);
  await closeApp(app);
  expect(hashes(FIXTURES)).toEqual(before);
});

test('plain messages and exit codes for a missing project, a damaged one, missing media and an unknown caption track', async ({}, info) => {
  test.setTimeout(240_000);
  const dir = tempDir();
  const missing = cli(info.project.name, ['--render', path.join(dir, 'Not here.pphant')]);
  expect(missing.code).toBe(2);
  expect(missing.err).toContain("This project isn't there any more");

  const damaged = path.join(dir, 'Damaged.pphant');
  writeFileSync(damaged, '{ "format": "pixelphant-project", "version": 1, "tracks": [');
  const d = cli(info.project.name, ['--render', damaged]);
  expect(d.code).toBe(2);
  expect(d.err.trim().length).toBeGreaterThan(0);

  // A project whose video has gone.
  const { app, win } = await launch(info.project.name);
  const media = path.join(dir, 'clip.mp4');
  copyFileSync(path.join(FIXTURES, 'a-1080p30.mp4'), media);
  await newProject(win);
  await importFiles(app, win, [media]);
  await expect(win.getByTestId('media-list').locator('[data-state="ready"]')).toHaveCount(1, { timeout: 30_000 });
  await win.getByTestId('media-list').locator('.pp-media-main').first().dragTo(win.getByTestId('timeline'), { targetPosition: { x: 1, y: 60 } });
  const projectPath = path.join(dir, 'Gone.pphant');
  await answerDialogs(app, { saveAs: projectPath, messageResponse: 0 });
  await menu(app, 'save-project');
  await expect(win.getByTestId('save-state')).toHaveText('All changes saved');
  await closeApp(app);
  const noTrack = cli(info.project.name, ['--render', projectPath, '--captions', 'English']);
  expect(noTrack.code).toBe(1);
  expect(noTrack.err).toContain('--captions: the project has no captions.');
  writeFileSync(media, '');
  const { unlinkSync } = await import('node:fs');
  unlinkSync(media);
  const gone = cli(info.project.name, ['--render', projectPath]);
  expect(gone.code).toBe(2);
  expect(gone.err).toContain("A file the project uses isn't there");
  expect(gone.err).toContain('clip.mp4');
  expect(existsSync(path.join(dir, 'Gone.mp4'))).toBe(false);
  expect(partials(dir)).toEqual([]);
});
