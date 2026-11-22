import { expect, test } from '@playwright/test';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { answerDialogs, blockedRequests, closeApp, menu, FIXTURES, goTo, hashes, importFiles, launch, newProject, openFiles, settledFrame } from './helpers';

const fx = (name: string) => path.join(FIXTURES, name);
const GOOD = ['a-1080p30.mp4', 'b-1080p60.mp4', 'c-1080p2997.mp4', 'd-4k30.mp4', 'e-vfr.mp4', 'f-1080p30-vp9.webm', 'g-tone.wav', 'h-tone.m4a', 'i-still.png'];
const BAD = ['x-truncated.mp4', 'y-not-video.mp4', 'z-empty.mp4'];

test('importing every fixture: good files are added with their details, damaged ones are refused plainly', async ({}, info) => {
  const before = hashes(FIXTURES);
  const { app, win, userData } = await launch(info.project.name);
  await newProject(win);
  await expect(win.getByTestId('media-empty')).toBeVisible();
  await importFiles(app, win, [...GOOD, ...BAD].map(fx));

  const message = win.getByTestId('message');
  await expect(message).toContainText('Added 9 files to the project. 3 files were not added.', { timeout: 60_000 });
  await message.getByText('Details').click();
  await expect(message).toContainText('x-truncated.mp4');
  await expect(message).toContainText('y-not-video.mp4');
  await expect(message).toContainText('z-empty.mp4: The file is empty.');
  await expect(win.getByTestId('media-count')).toHaveText('9 files');

  const row = (name: string) => win.getByTestId('media-list').locator(`[data-name="${name}"]`);
  await expect(row('a-1080p30.mp4')).toContainText('0:10 · 1920 × 1080 · 30 fps · H.264');
  await expect(row('b-1080p60.mp4')).toContainText('60 fps');
  await expect(row('c-1080p2997.mp4')).toContainText('29.97 fps');
  await expect(row('d-4k30.mp4')).toContainText('3840 × 2160');
  await expect(row('e-vfr.mp4')).toContainText('(varies)');
  await expect(row('f-1080p30-vp9.webm')).toContainText('VP9');
  await expect(row('g-tone.wav')).toContainText('0:03');
  await expect(row('i-still.png')).toContainText('1920 × 1080');
  // Thumbnails for every video and the picture, waveforms for the sound files.
  await expect(win.getByTestId('media-list').getByTestId('thumb')).toHaveCount(7, { timeout: 60_000 });
  await expect(win.getByTestId('media-list').getByTestId('wave')).toHaveCount(2, { timeout: 60_000 });
  expect(readdirSync(path.join(userData, 'Cache')).filter((f) => f.endsWith('.bin')).length).toBeGreaterThanOrEqual(9);

  // Importing the same file again doesn't add it twice.
  await importFiles(app, win, [fx('a-1080p30.mp4')]);
  await expect(message).toContainText('1 file was not added.');
  await expect(win.getByTestId('media-count')).toHaveText('9 files');

  // The first frame of the first clip shows in the preview.
  await row('a-1080p30.mp4').getByRole('button').first().click();
  expect(await settledFrame(win)).toBe(0);

  expect(await blockedRequests(app)).toEqual([]);
  await closeApp(app);
  expect(hashes(FIXTURES)).toEqual(before);
});

test('no media file is left open after the project closes', async ({}, info) => {
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  await importFiles(app, win, [fx('a-1080p30.mp4'), fx('g-tone.wav')]);
  await expect(win.getByTestId('media-list').getByTestId('thumb')).toHaveCount(1, { timeout: 30_000 });
  await win.getByTestId('media-list').locator('[data-name="a-1080p30.mp4"]').getByRole('button').first().click();
  await settledFrame(win);
  expect(await openFiles(app)).toBe(1);
  await answerDialogs(app, { messageResponse: 0 });
  await menu(app, 'close-project');
  await expect(win.getByRole('heading', { name: 'Start a project' })).toBeVisible();
  await expect.poll(() => openFiles(app)).toBe(0);
  await goTo(win, 'Start');
  await closeApp(app);
});
