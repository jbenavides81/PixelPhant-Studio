// The installed app (the unpacked installer build in release/win-unpacked): the same checks as
// the development build, on the files that actually ship.
import { expect, test } from '@playwright/test';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { parseProject } from '../../src/shared/project';
import { answerDialogs, blockedRequests, FIXTURES, goTo, hashes, launch, newProject, PACKAGED_DIR, PACKAGED_EXE, setTheme, tempDir, VERSION } from './helpers';

function allFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f);
    return statSync(p).isDirectory() ? allFiles(p) : [p];
  });
}

test('the installed app starts, saves a project and makes no network requests', async ({}, info) => {
  test.skip(!existsSync(PACKAGED_EXE), 'Run "npm run pack" first.');
  const before = hashes(FIXTURES);
  const { app, win } = await launch(info.project.name);
  await goTo(win, 'About');
  await expect(win.getByTestId('about-version')).toHaveText(`Version ${VERSION}`);
  await win.getByText('Third-party notices', { exact: true }).click();
  await expect(win.getByTestId('notices')).toContainText('mediabunny 1.66.2');

  const file = path.join(tempDir(), 'Packaged Ω.pphant');
  await newProject(win, '1080p, 60 frames a second');
  await answerDialogs(app, { saveAs: file });
  await win.getByRole('button', { name: 'Save project' }).click();
  await expect(win.getByTestId('save-state')).toHaveText('All changes saved');
  const saved = parseProject(readFileSync(file, 'utf8'));
  expect(saved.ok && saved.project.settings.frameRate).toEqual({ num: 60, den: 1 });

  for (const theme of ['mask', 'high-contrast', 'megalopolis']) await setTheme(win, theme);

  // The video engine works in the installed build too.
  const h264 = await win.evaluate(async () => (await VideoEncoder.isConfigSupported({ codec: 'avc1.640028', width: 1920, height: 1080, bitrate: 8e6, framerate: 30 })).supported);
  expect(h264).toBe(true);
  expect(await blockedRequests(app)).toEqual([]);
  await app.close();
  expect(hashes(FIXTURES)).toEqual(before);
});

test('the installed files: no FFmpeg of our own, and the notices and licence ship', () => {
  test.skip(!existsSync(PACKAGED_EXE), 'Run "npm run pack" first.');
  const files = allFiles(PACKAGED_DIR).map((f) => path.relative(PACKAGED_DIR, f).toLowerCase());
  // Electron ships its own "ffmpeg.dll" (Chromium's media library), which plays video in the
  // window. That is part of Electron, not a separate FFmpeg program: nothing else may appear.
  expect(files.filter((f) => f.includes('ffmpeg') || f.includes('avcodec') || f.includes('avformat'))).toEqual(['ffmpeg.dll']);
  expect(files).toContain(path.join('resources', 'third-party-notices.md'));
  expect(files).toContain(path.join('resources', 'license'));
  // Chromium's and Electron's own notices, which THIRD-PARTY-NOTICES.md points to.
  expect(files).toContain('licenses.chromium.html');
  expect(files).toContain('license.electron.txt');
  expect(files).toContain(path.join('resources', 'app.asar'));
  // No node_modules or source maps outside the app archive.
  expect(files.filter((f) => f.includes('node_modules') || f.endsWith('.map'))).toEqual([]);
});
