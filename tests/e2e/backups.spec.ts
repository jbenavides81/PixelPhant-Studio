import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { answerDialogs, blockedRequests, closeApp, dialogLog, FIXTURES, goTo, hashes, importFiles, launch, menu, newProject, tempDir } from './helpers';

// Stop 4a: backups to a synced folder (docs/Plan_Phase4.md section 3). Choosing the folder in
// Settings, a copy at each save with changes (none when nothing changed), File > Open a backup…
// opening one as a copy without touching the project file, and a missing folder never stopping a
// save. Nothing is fetched from anywhere, and media is only read.

const sha = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');
const backupsIn = (dir: string) => readdirSync(dir).filter((f) => f.endsWith('.pphant'));

/** File > Save, after clearing the last message so the new one can be told apart. */
async function save(app: ElectronApplication, win: Page) {
  await win.getByRole('button', { name: 'Dismiss the message' }).click();
  await menu(app, 'save-project');
}

test('backups: one copy for each save with changes, opened as a copy, and a missing folder never stops a save', async ({}, info) => {
  test.setTimeout(180_000);
  const before = hashes(FIXTURES);
  const folder = tempDir();
  const work = tempDir();
  const { app, win } = await launch(info.project.name);

  // Settings: off at first, then a folder is chosen.
  await goTo(win, 'Settings');
  const settings = win.getByTestId('backups-settings');
  await expect(settings.getByTestId('backups-on')).not.toBeChecked();
  await expect(settings.getByTestId('backups-on')).toBeDisabled();
  await expect(settings.getByTestId('backup-folder')).toHaveText('No folder chosen yet.');
  await answerDialogs(app, { open: [folder] });
  await settings.getByTestId('backup-choose').click();
  await expect(settings.getByTestId('backups-on')).toBeChecked();
  await expect(settings.getByTestId('backup-folder')).toHaveText(`In ${folder}\\PixelPhant Studio backups`);
  await expect(settings.getByTestId('backups-keep')).toHaveValue('20');

  // A project, saved: the first copy.
  await newProject(win);
  await importFiles(app, win, [path.join(FIXTURES, 'a-1080p30.mp4')]);
  await expect(win.getByTestId('media-list').locator('[data-state="ready"]')).toHaveCount(1, { timeout: 30_000 });
  await win.getByTestId('media-list').locator('.pp-media-main').first().dragTo(win.getByTestId('timeline'), { targetPosition: { x: 1, y: 60 } });
  const projectPath = path.join(work, 'Summer trip Ω.pphant');
  await answerDialogs(app, { saveAs: projectPath, messageResponse: 0 });
  await menu(app, 'save-project');
  await expect(win.getByTestId('message')).toHaveText('Saved Summer trip Ω, and kept a backup.');
  const dir = path.join(folder, 'PixelPhant Studio backups', 'Summer trip Ω');
  expect(backupsIn(dir)).toHaveLength(1);
  expect(readdirSync(path.join(folder, 'PixelPhant Studio backups'))).toEqual(['README.txt', 'Summer trip Ω']);

  // Saving with nothing changed: no new copy.
  await save(app, win);
  await expect(win.getByTestId('message')).toHaveText('Saved Summer trip Ω.');
  expect(backupsIn(dir)).toHaveLength(1);

  // A change, saved: a second copy (a second later, so the names differ by their time).
  await win.waitForTimeout(1100);
  await win.getByTestId('timeline').locator('[data-testid="clip"]').first().click();
  await win.keyboard.press('Delete');
  await save(app, win);
  await expect(win.getByTestId('message')).toHaveText('Saved Summer trip Ω, and kept a backup.');
  expect(backupsIn(dir)).toHaveLength(2);
  const projectHash = sha(projectPath);

  // File > Open a backup…: the older one (with the clip), as a copy.
  await menu(app, 'open-backup');
  const dialog = win.getByTestId('backups-dialog');
  await expect(dialog.getByTestId('backup-item')).toHaveCount(2);
  await expect(dialog.getByTestId('backup-item').first()).toBeChecked();
  await expect(dialog.getByTestId('backups-list')).toContainText('(0 clips)');
  await expect(dialog.getByTestId('backups-list')).toContainText('(2 clips)');
  await dialog.getByTestId('backup-item').nth(1).check();
  await dialog.getByTestId('backup-open').click();
  await expect(dialog).toBeHidden();
  await expect(win.getByTestId('message')).toContainText('Opened a backup of Summer trip Ω as a copy');
  await expect(win.getByTestId('timeline').locator('[data-testid="clip"]')).toHaveCount(2);
  await expect(win.getByTestId('media-list').locator('[data-state="ready"]')).toHaveCount(1, { timeout: 30_000 });
  await expect(win.getByTestId('save-state')).not.toHaveText('All changes saved');
  // Saving asks where, starting with a name beside the project.
  const copyPath = path.join(work, 'Summer trip Ω (backup).pphant');
  await answerDialogs(app, { saveAs: copyPath, messageResponse: 0 });
  await menu(app, 'save-project');
  await expect(win.getByTestId('save-state')).toHaveText('All changes saved');
  const asked = (await dialogLog(app)).filter((d) => d.kind === 'save').at(-1)!;
  expect(path.dirname(asked.defaultPath!)).toBe(work);
  expect(path.basename(asked.defaultPath!)).toMatch(/^Summer trip Ω \(backup \d{4}-\d{2}-\d{2} \d{2}\.\d{2}\)\.pphant$/);
  expect(sha(projectPath)).toBe(projectHash);

  // The folder gone (a drive unplugged): the project still saves, and the message says why.
  rmSync(folder, { recursive: true, force: true });
  await win.getByTestId('timeline').locator('[data-testid="clip"]').first().click();
  await win.keyboard.press('Delete');
  await save(app, win);
  await expect(win.getByTestId('message')).toContainText("Saved Summer trip Ω (backup). The backup couldn't be made: The backup folder isn't there");
  await expect(win.getByTestId('save-state')).toHaveText('All changes saved');

  expect(await blockedRequests(app)).toEqual([]);
  await closeApp(app);
  expect(hashes(FIXTURES)).toEqual(before);
});
