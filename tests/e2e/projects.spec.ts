import { expect, test } from '@playwright/test';
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseProject } from '../../src/shared/project';
import { answerDialogs, blockedRequests, choose, closeApp, dialogLog, FIXTURES, goTo, hashes, launch, menu, newProject, tempDir } from './helpers';

test('new project, save, change, save again, close and reopen from the recent list', async ({}, info) => {
  const fixturesBefore = hashes(FIXTURES);
  const dir = tempDir();
  const file = path.join(dir, 'My first cut Ω.pphant');
  const run = await launch(info.project.name);
  const { app, win } = run;

  await newProject(win, '4K, 30 frames a second');
  await expect(win.getByTestId('project-name')).toHaveText('Untitled project');
  await expect(win.getByTestId('save-state')).toHaveText('Unsaved changes');
  await expect(win.getByTestId('project-preset')).toHaveValue('4k30');

  // Save: the first save asks where. The ".pphant" is added if left off.
  await answerDialogs(app, { saveAs: file.replace(/\.pphant$/, '') });
  await win.getByRole('button', { name: 'Save project' }).click();
  await expect(win.getByTestId('save-state')).toHaveText('All changes saved');
  await expect(win.getByTestId('project-name')).toHaveText('My first cut Ω');
  await expect(win.getByTestId('project-path')).toHaveText(file);
  const saved = parseProject(readFileSync(file, 'utf8'));
  expect(saved.ok && saved.project.settings).toMatchObject({ width: 3840, height: 2160, frameRate: { num: 30, den: 1 } });

  // A change, then Ctrl+S saves to the same file without asking.
  await win.getByTestId('project-preset').selectOption('1080p2997');
  await expect(win.getByTestId('save-state')).toHaveText('Unsaved changes');
  await answerDialogs(app, {});
  await menu(app, 'save-project');
  await expect(win.getByTestId('save-state')).toHaveText('All changes saved');
  expect((await dialogLog(app)).filter((d) => d.kind === 'save').length).toBe(1);
  const again = parseProject(readFileSync(file, 'utf8'));
  expect(again.ok && again.project.settings.frameRate).toEqual({ num: 30000, den: 1001 });

  // Close, then reopen from the recent list.
  await menu(app, 'close-project');
  await expect(win.getByRole('heading', { name: 'Start a project' })).toBeVisible();
  const list = win.getByTestId('recent-list');
  await expect(list.getByText('My first cut Ω')).toBeVisible();
  await list.locator('.pp-recent-open', { hasText: 'My first cut Ω' }).click();
  await expect(win.getByTestId('project-preset')).toHaveValue('1080p2997');
  await expect(win.getByTestId('save-state')).toHaveText('All changes saved');

  expect(await blockedRequests(app)).toEqual([]);
  await app.close();
  expect(hashes(FIXTURES)).toEqual(fixturesBefore);
});

test('unsaved changes: closing the window, opening and new all ask first', async ({}, info) => {
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  // "Keep editing": nothing happens.
  await answerDialogs(app, { messageResponse: 1 });
  await menu(app, 'new-project');
  await expect(win.getByTestId('new-project-dialog')).toHaveCount(0);
  await menu(app, 'close-project');
  await expect(win.getByTestId('project-screen')).toBeVisible();
  // Closing the window asks too.
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
  await expect.poll(async () => (await dialogLog(app)).filter((d) => d.kind === 'message').length).toBe(3);
  await expect(win.getByTestId('project-screen')).toBeVisible();
  const messages = (await dialogLog(app)).filter((d) => d.kind === 'message').map((d) => d.message);
  expect(new Set(messages)).toEqual(new Set(["This project has changes that aren't saved yet."]));
  // "Continue without saving" closes it.
  await closeApp(app);
});

test('files that are not good projects get a plain message and are never changed', async ({}, info) => {
  const dir = tempDir();
  const damaged = path.join(dir, 'damaged.pphant');
  writeFileSync(damaged, '{"format":"pixelphant-project","version":1,"settings":{"width":1921}}');
  const newer = path.join(dir, 'newer.pphant');
  writeFileSync(newer, '{"format":"pixelphant-project","version":99}');
  const notJson = path.join(dir, 'not-json.pphant');
  writeFileSync(notJson, 'hello');
  const video = path.join(dir, 'a-1080p30.mp4');
  copyFileSync(path.join(FIXTURES, 'a-1080p30.mp4'), video);
  const before = hashes(dir);

  const { app, win } = await launch(info.project.name);
  const tryOpen = async (file: string, expected: RegExp) => {
    await answerDialogs(app, { open: [file] });
    await goTo(win, 'Start');
    await win.getByRole('button', { name: 'Open a project…' }).click();
    await expect(win.getByTestId('message')).toContainText(expected);
    await expect(win.getByRole('heading', { name: 'Start a project' })).toBeVisible();
  };
  await tryOpen(damaged, /damaged, so it can't be opened. The file hasn't been changed/);
  await win.getByTestId('message').getByText('Details').click();
  await expect(win.getByTestId('message')).toContainText('settings');
  await tryOpen(newer, /made by a newer version/);
  await tryOpen(notJson, /isn't a PixelPhantΩ Studio project/);
  await tryOpen(video, /Projects are \.pphant files/);
  await tryOpen(path.join(dir, 'gone.pphant'), /isn't there any more/);
  // None of them joined the recent list, and none was changed.
  await expect(win.getByText('Projects you save or open will appear here.')).toBeVisible();
  await app.close();
  expect(hashes(dir)).toEqual(before);
});

test('recent projects: removable, clearable, and can be turned off', async ({}, info) => {
  const dir = tempDir();
  const { app, win, userData } = await launch(info.project.name);
  for (const name of ['One', 'Two']) {
    await newProject(win);
    await answerDialogs(app, { saveAs: path.join(dir, `${name}.pphant`), messageResponse: 0 });
    await win.getByRole('button', { name: 'Save project' }).click();
    await expect(win.getByTestId('save-state')).toHaveText('All changes saved');
  }
  await goTo(win, 'Start');
  await win.getByRole('button', { name: 'Remove One from the list' }).click();
  await expect(win.getByTestId('recent-list').getByText('One')).toHaveCount(0);
  await expect(win.getByTestId('recent-list').getByText('Two')).toBeVisible();
  await win.getByRole('button', { name: 'Clear the list' }).click();
  await expect(win.getByText('Projects you save or open will appear here.')).toBeVisible();

  await answerDialogs(app, { open: [path.join(dir, 'Two.pphant')] });
  await win.getByRole('button', { name: 'Open a project…' }).click();
  await expect(win.getByTestId('project-screen')).toBeVisible();
  await goTo(win, 'Settings');
  await choose(win.getByLabel('Remember the projects I open and save'), false);
  await goTo(win, 'Start');
  await expect(win.getByText('Recent projects are turned off in Settings.')).toBeVisible();
  const saved = JSON.parse(readFileSync(path.join(userData, 'settings.json'), 'utf8'));
  expect(saved.recentProjects).toEqual([]);
  await app.close();
});

test('the New project dialog works by keyboard and Escape cancels it', async ({}, info) => {
  const { app, win } = await launch(info.project.name);
  await win.getByRole('button', { name: 'New project…' }).click();
  const dialog = win.getByTestId('new-project-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel('1080p, 30 frames a second', { exact: true })).toBeChecked();
  await win.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(win.getByRole('button', { name: 'Project', exact: true })).toBeDisabled();
  await app.close();
});
