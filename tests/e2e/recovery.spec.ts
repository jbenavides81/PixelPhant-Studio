import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { newProject as blankProject } from '../../src/shared/project';
import { serializeRecovery } from '../../src/shared/recovery';
import { answerDialogs, blockedRequests, closeApp, FIXTURES, goTo, hashes, importFiles, launch, menu, newProject, tempDir } from './helpers';

// Autosave and recovery (stop 1d, the Custodian).

const AUTOSAVE = { PIXELPHANT_AUTOSAVE_SECONDS: '2' };
const recoveryDir = (userData: string) => path.join(userData, 'Recovery');
const copies = (userData: string) => (existsSync(recoveryDir(userData)) ? readdirSync(recoveryDir(userData)).filter((f) => f.endsWith('.recovery')) : []);

async function importClip(app: ElectronApplication, win: Page, name: string) {
  await importFiles(app, win, [path.join(FIXTURES, name)]);
  await expect(win.getByTestId('media-list').locator(`[data-name="${name}"]`)).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
}

async function dropOnVideoTrack(win: Page, name: string) {
  const tl = win.getByTestId('timeline');
  const box = (await tl.boundingBox())!;
  const track = (await win.getByTestId('track-video').boundingBox())!;
  await win
    .getByTestId('media-list')
    .locator(`[data-name="${name}"]`)
    .locator('.pp-media-main')
    .dragTo(tl, { targetPosition: { x: 1, y: track.y - box.y + track.height / 2 } });
  await expect(win.getByTestId('track-video').locator(`[data-name="${name}"]`)).toHaveCount(1);
}

/** Ends the app the way Task Manager's End task would: the app and its helpers, with no chance to tidy up. */
async function kill(app: ElectronApplication) {
  const proc = app.process();
  const gone = new Promise((resolve) => proc.once('exit', resolve));
  execFileSync('taskkill', ['/pid', String(proc.pid), '/t', '/f'], { stdio: 'ignore' });
  await gone;
}

test('killed mid-edit: the next launch recovers the edit, and the saved project is unchanged until you save', async ({}, info) => {
  test.setTimeout(120_000);
  const fixturesBefore = hashes(FIXTURES);
  const dir = tempDir();
  const file = path.join(dir, 'Crash test Ω.pphant');
  const first = await launch(info.project.name, undefined, AUTOSAVE);
  const { app, win, userData } = first;

  // A saved project with one file in it.
  await newProject(win);
  await importClip(app, win, 'a-1080p30.mp4');
  await answerDialogs(app, { saveAs: file });
  await menu(app, 'save-project');
  await expect(win.getByTestId('save-state')).toHaveText('All changes saved');
  const savedBytes = readFileSync(file);
  // The copy written when the file was added goes once it's saved.
  await expect.poll(() => copies(userData)).toEqual([]);

  // An edit that isn't saved: autosave writes a copy, never the project file.
  await dropOnVideoTrack(win, 'a-1080p30.mp4');
  await expect(win.getByTestId('save-state')).toHaveText('Unsaved changes');
  await expect.poll(() => copies(userData).length, { timeout: 15_000 }).toBe(1);
  expect(readFileSync(file).equals(savedBytes)).toBe(true);
  expect(readdirSync(dir)).toEqual(['Crash test Ω.pphant']);

  await kill(app);

  // Next launch: it offers the copy, with when it was saved.
  const second = await launch(info.project.name, userData, AUTOSAVE);
  const dialog = second.win.getByTestId('recover-dialog');
  await expect(dialog).toBeVisible();
  const item = dialog.getByTestId('recovery-list').locator('li');
  await expect(item).toHaveCount(1);
  await expect(item).toContainText('Crash test Ω');
  await expect(item.getByTestId('recovery-when')).toHaveText(/^Saved today at .+\. 2 clips, 1 media file$/);
  await expect(item).toContainText(file);
  await item.getByRole('button', { name: 'Recover', exact: true }).click();

  // The edit is back, still unsaved, and the project file hasn't been touched.
  await expect(second.win.getByTestId('project-screen')).toBeVisible();
  await expect(second.win.getByTestId('track-video').locator('[data-name="a-1080p30.mp4"]')).toHaveCount(1);
  await expect(second.win.getByTestId('project-name')).toHaveText('Crash test Ω');
  await expect(second.win.getByTestId('save-state')).toHaveText('Unsaved changes');
  await expect(second.win.getByTestId('message')).toContainText("The project file hasn't been changed");
  expect(readFileSync(file).equals(savedBytes)).toBe(true);
  expect(copies(userData).length).toBe(1);

  // Saving writes the project and removes the copy.
  await answerDialogs(second.app, {});
  await menu(second.app, 'save-project');
  await expect(second.win.getByTestId('save-state')).toHaveText('All changes saved');
  await expect.poll(() => copies(userData).length).toBe(0);
  expect(readFileSync(file).equals(savedBytes)).toBe(false);
  expect(JSON.parse(readFileSync(file, 'utf8')).tracks[0].clips).toHaveLength(1);

  expect(await blockedRequests(second.app)).toEqual([]);
  await closeApp(second.app);

  // Nothing is offered next time.
  const third = await launch(info.project.name, userData);
  await expect(third.win.getByRole('heading', { name: 'Start a project' })).toBeVisible();
  await expect(third.win.getByTestId('recover-dialog')).toHaveCount(0);
  await closeApp(third.app);
  expect(hashes(FIXTURES)).toEqual(fixturesBefore);
});

test('a damaged copy shows a plain message; deciding later keeps copies; discarding asks first', async ({}, info) => {
  const userData = tempDir();
  mkdirSync(recoveryDir(userData), { recursive: true });
  const good = '11111111-2222-4333-8444-555555555555';
  const damaged = '99999999-8888-4777-8666-555555555555';
  writeFileSync(path.join(recoveryDir(userData), `${good}.recovery`), serializeRecovery({ savedAt: new Date().toISOString(), projectPath: null, project: blankProject() }));
  writeFileSync(path.join(recoveryDir(userData), `${damaged}.recovery`), '{"format":"pixelphant-recovery","version":1,"proj');

  let { app, win } = await launch(info.project.name, userData);
  const dialog = win.getByTestId('recover-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator(`li[data-id="${good}"]`)).toContainText('Untitled project');
  await expect(dialog.locator(`li[data-id="${good}"]`)).toContainText('Never saved as a project file');
  const bad = dialog.locator(`li[data-id="${damaged}"]`);
  await expect(bad).toContainText("This recovery copy is damaged, so it can't be recovered.");
  await expect(bad.getByRole('button', { name: 'Recover', exact: true })).toHaveCount(0);

  // Decide later (or Escape): the app works, and the copies are on Start.
  await win.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  const start = win.getByTestId('recovery-list');
  await expect(start.locator('li')).toHaveCount(2);
  await newProject(win);
  await goTo(win, 'Start');
  await closeApp(app);
  expect(copies(userData).sort()).toEqual([`${good}.recovery`, `${damaged}.recovery`].sort());

  // Still offered after a restart. Discard asks first; Keep it keeps it.
  ({ app, win } = await launch(info.project.name, userData));
  await win.getByTestId('recover-dialog').getByRole('button', { name: 'Decide later' }).click();
  await win.getByTestId('recovery-list').locator(`li[data-id="${damaged}"]`).getByRole('button', { name: 'Discard' }).click();
  const confirm = win.getByTestId('discard-recovery-dialog');
  await expect(confirm).toContainText("can't be undone");
  await confirm.getByRole('button', { name: 'Keep it' }).click();
  expect(copies(userData)).toHaveLength(2);
  await win.getByTestId('recovery-list').locator(`li[data-id="${damaged}"]`).getByRole('button', { name: 'Discard' }).click();
  await win.getByTestId('discard-recovery-dialog').getByRole('button', { name: 'Discard' }).click();
  await expect(win.getByTestId('recovery-list').locator('li')).toHaveCount(1);
  expect(copies(userData)).toEqual([`${good}.recovery`]);

  // Recovering the untitled one: Save asks where.
  await win.getByTestId('recovery-list').getByRole('button', { name: 'Recover', exact: true }).click();
  await expect(win.getByTestId('project-name')).toHaveText('Untitled project');
  await expect(win.getByTestId('save-state')).toHaveText('Unsaved changes');
  const file = path.join(tempDir(), 'Recovered.pphant');
  await answerDialogs(app, { saveAs: file });
  await menu(app, 'save-project');
  await expect(win.getByTestId('save-state')).toHaveText('All changes saved');
  await expect.poll(() => copies(userData)).toEqual([]);
  expect(existsSync(file)).toBe(true);
  expect(await blockedRequests(app)).toEqual([]);
  await closeApp(app);
});

test('autosave keeps a copy only while there are unsaved changes, and discarding them removes it', async ({}, info) => {
  test.setTimeout(90_000);
  const { app, win, userData } = await launch(info.project.name, undefined, AUTOSAVE);

  // A new, empty project has nothing to recover.
  await newProject(win);
  await win.waitForTimeout(3_000);
  expect(copies(userData)).toEqual([]);

  // Media added: a copy appears. Saving removes it.
  await importClip(app, win, 'g-tone.wav');
  await expect.poll(() => copies(userData).length, { timeout: 15_000 }).toBe(1);
  const file = path.join(tempDir(), 'Autosave.pphant');
  await answerDialogs(app, { saveAs: file });
  await menu(app, 'save-project');
  await expect(win.getByTestId('save-state')).toHaveText('All changes saved');
  await expect.poll(() => copies(userData).length).toBe(0);

  // Another change: a copy again. Closing the project without saving removes it.
  await win.getByTestId('project-preset').selectOption('1080p60');
  await expect.poll(() => copies(userData).length, { timeout: 15_000 }).toBe(1);
  await answerDialogs(app, { messageResponse: 0 });
  await menu(app, 'close-project');
  await expect(win.getByRole('heading', { name: 'Start a project' })).toBeVisible();
  await expect.poll(() => copies(userData).length).toBe(0);

  // Open it again, change it, and close the window without saving: no copy is left behind.
  await win.getByTestId('recent-list').locator('.pp-recent-open', { hasText: 'Autosave' }).click();
  await win.getByTestId('project-preset').selectOption('1080p25');
  await expect.poll(() => copies(userData).length, { timeout: 15_000 }).toBe(1);
  await closeApp(app);
  expect(copies(userData)).toEqual([]);
  // The saved project still has its saved settings.
  expect(JSON.parse(readFileSync(file, 'utf8')).settings.frameRate).toEqual({ num: 30, den: 1 });
});

// docs/Plan_ReloadRecovery.md: trial mode's development server reloaded the window while the app
// kept running, and the only copy of the work was hidden, then deleted when the app closed.
test('the window starting over: its work is offered back, and survives closing the app', async ({}, info) => {
  test.setTimeout(120_000);
  // The usual autosave timer (a minute): the first copy mustn't wait for it.
  const { app, win, userData } = await launch(info.project.name);
  await newProject(win);
  await importClip(app, win, 'a-1080p30.mp4');
  await expect.poll(() => copies(userData).length, { timeout: 10_000 }).toBe(1);

  // The window starts over; the app keeps running.
  await win.reload();
  await win.waitForSelector('.pp-nav');
  const dialog = win.getByTestId('recover-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId('recovery-list').locator('li')).toHaveCount(1);

  // Deciding later, then closing the app normally, keeps the copy for next time.
  await dialog.getByRole('button', { name: /later/i }).click();
  await closeApp(app);
  expect(copies(userData).length).toBe(1);

  const next = await launch(info.project.name, userData);
  const item = next.win.getByTestId('recover-dialog').getByTestId('recovery-list').locator('li');
  await expect(item).toHaveCount(1);
  await item.getByRole('button', { name: 'Recover', exact: true }).click();
  await expect(next.win.getByTestId('project-screen')).toBeVisible();
  // The copy written when the file was added: the file is back in Project media.
  await expect(next.win.getByTestId('media-list').locator('[data-name="a-1080p30.mp4"]')).toHaveCount(1);
  expect(await blockedRequests(next.app)).toEqual([]);
  await closeApp(next.app);
});
