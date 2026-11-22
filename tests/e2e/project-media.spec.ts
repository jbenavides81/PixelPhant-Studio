import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { appendFileSync, copyFileSync, mkdirSync, readdirSync, readFileSync, renameSync } from 'node:fs';
import path from 'node:path';
import { parseProject } from '../../src/shared/project';
import { answerDialogs, closeApp, FIXTURES, goTo, importFiles, launch, menu, newProject, openFiles, tempDir } from './helpers';

/** A project folder with its own media folder, as people often keep them. */
function makeProjectFolder() {
  const root = tempDir();
  const media = path.join(root, 'Footage');
  mkdirSync(media);
  for (const f of ['a-1080p30.mp4', 'b-1080p60.mp4']) copyFileSync(path.join(FIXTURES, f), path.join(media, f));
  return { root, media, project: path.join(root, 'Edit', 'My cut.pphant') };
}

async function saveAs(app: ElectronApplication, win: Page, file: string) {
  mkdirSync(path.dirname(file), { recursive: true });
  await answerDialogs(app, { saveAs: file, messageResponse: 0 });
  await menu(app, 'save-project-as');
  await expect(win.getByTestId('save-state')).toHaveText('All changes saved');
}

async function reopen(app: ElectronApplication, win: Page, file: string) {
  await answerDialogs(app, { open: [file], messageResponse: 0 });
  await menu(app, 'open-project');
  await expect(win.getByTestId('project-screen')).toBeVisible();
  await expect(win.getByTestId('project-path')).toHaveText(file);
}

const row = (win: Page, name: string) => win.getByTestId('media-list').locator(`[data-name="${name}"]`);

test('saved projects keep each file path relative to the project, and a moved project folder still finds its media', async ({}, info) => {
  const f = makeProjectFolder();
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  await importFiles(app, win, [path.join(f.media, 'a-1080p30.mp4')]);
  await expect(win.getByTestId('media-count')).toHaveText('1 file', { timeout: 30_000 });
  await saveAs(app, win, f.project);
  const saved = parseProject(readFileSync(f.project, 'utf8'));
  expect(saved.ok && saved.project.media[0]).toMatchObject({ kind: 'video', relativePath: path.join('..', 'Footage', 'a-1080p30.mp4') });
  // The sound runs 5 ms past the last picture, so the file is a touch over 10 s.
  expect(saved.ok && saved.project.media[0].duration).toBeCloseTo(10, 1);
  await menu(app, 'close-project');

  // Move the whole folder, then open the project from its new place.
  const moved = `${f.root} moved`;
  // The app has let go of every file once the project is closed...
  await expect.poll(() => openFiles(app)).toBe(0);
  // ...but Windows itself (search indexing, virus scanning) may still be looking at new files.
  await expect
    .poll(() => {
      try {
        renameSync(f.root, moved);
        return true;
      } catch {
        return false;
      }
    }, { timeout: 15_000 })
    .toBe(true);
  const project = path.join(moved, 'Edit', 'My cut.pphant');
  await reopen(app, win, project);
  await expect(win.getByTestId('message')).toContainText("Found 1 file in the project's folder");
  await expect(row(win, 'a-1080p30.mp4')).toHaveAttribute('data-state', 'ready');
  await expect(win.getByTestId('save-state')).toHaveText('Unsaved changes');
  await closeApp(app);
});

test('a missing file shows as offline, and Find file links it again', async ({}, info) => {
  const f = makeProjectFolder();
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  await importFiles(app, win, [path.join(f.media, 'a-1080p30.mp4')]);
  await expect(win.getByTestId('media-count')).toHaveText('1 file', { timeout: 30_000 });
  await saveAs(app, win, f.project);
  await menu(app, 'close-project');

  // Renamed: it isn't where the project says, nor next to it.
  const renamed = path.join(f.media, 'renamed clip.mp4');
  renameSync(path.join(f.media, 'a-1080p30.mp4'), renamed);
  await reopen(app, win, f.project);
  await expect(row(win, 'a-1080p30.mp4')).toHaveAttribute('data-state', 'offline');
  await expect(row(win, 'a-1080p30.mp4').getByTestId('media-offline')).toBeVisible();
  // Offline files can't be previewed.
  await expect(row(win, 'a-1080p30.mp4').getByRole('button').first()).toBeDisabled();

  // Find file: the same file under a new name links straight back.
  await answerDialogs(app, { open: [renamed] });
  await row(win, 'a-1080p30.mp4').getByRole('button', { name: 'Find file…' }).click();
  await expect(win.getByTestId('message')).toContainText('renamed clip.mp4 is linked again.');
  await expect(row(win, 'renamed clip.mp4')).toHaveAttribute('data-state', 'ready');
  await closeApp(app);
});

test('choosing a different file, or a file that changed, asks first', async ({}, info) => {
  const f = makeProjectFolder();
  const clip = path.join(f.media, 'a-1080p30.mp4');
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  await importFiles(app, win, [clip]);
  await expect(win.getByTestId('media-count')).toHaveText('1 file', { timeout: 30_000 });
  await saveAs(app, win, f.project);
  await menu(app, 'close-project');

  // The file changes on disk (one byte added at the end).
  appendFileSync(clip, Buffer.from([0]));
  await reopen(app, win, f.project);
  await expect(row(win, 'a-1080p30.mp4')).toHaveAttribute('data-state', 'changed');
  await answerDialogs(app, { open: [clip] });
  await row(win, 'a-1080p30.mp4').getByRole('button', { name: 'Check the file…' }).click();
  const dialog = win.getByTestId('relink-dialog');
  await expect(dialog).toContainText('has changed since it was added');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(row(win, 'a-1080p30.mp4')).toHaveAttribute('data-state', 'changed');
  await row(win, 'a-1080p30.mp4').getByRole('button', { name: 'Check the file…' }).click();
  await dialog.getByRole('button', { name: 'Use this file' }).click();
  await expect(row(win, 'a-1080p30.mp4')).toHaveAttribute('data-state', 'ready');

  // A different file for a missing one asks too.
  await saveAs(app, win, f.project);
  await menu(app, 'close-project');
  renameSync(clip, `${clip}.gone`);
  await reopen(app, win, f.project);
  await expect(row(win, 'a-1080p30.mp4')).toHaveAttribute('data-state', 'offline');
  await answerDialogs(app, { open: [path.join(f.media, 'b-1080p60.mp4')] });
  await row(win, 'a-1080p30.mp4').getByRole('button', { name: 'Find file…' }).click();
  await expect(dialog).toContainText("isn't the same as a-1080p30.mp4");
  await dialog.getByRole('button', { name: 'Use this file' }).click();
  await expect(row(win, 'b-1080p60.mp4')).toContainText('60 fps');
  await closeApp(app);
});

test('removing media leaves the file alone, and clearing the cache remakes thumbnails without changing the project', async ({}, info) => {
  const f = makeProjectFolder();
  const { app, win, userData } = await launch(info.project.name);
  await newProject(win);
  await importFiles(app, win, ['a-1080p30.mp4', 'b-1080p60.mp4'].map((n) => path.join(f.media, n)));
  await expect(win.getByTestId('media-list').getByTestId('thumb')).toHaveCount(2, { timeout: 30_000 });
  await saveAs(app, win, f.project);

  // Clear the cache: the project stays saved, and the thumbnails come back.
  await goTo(win, 'Settings');
  // A thumbnail and a waveform for each clip.
  await expect(win.getByTestId('cache-usage')).toContainText('The cache holds 4');
  await win.getByRole('button', { name: 'Clear cache' }).click();
  await expect(win.getByTestId('cache-usage')).toHaveText('The cache is empty.');
  await goTo(win, 'Project');
  await expect(win.getByTestId('media-list').getByTestId('thumb')).toHaveCount(2, { timeout: 30_000 });
  await expect(win.getByTestId('save-state')).toHaveText('All changes saved');
  await expect.poll(() => readdirSync(path.join(userData, 'Cache')).filter((n) => n.endsWith('.bin')).length).toBe(4);

  // Remove one from the project: the file stays on disk.
  await row(win, 'b-1080p60.mp4').getByRole('button', { name: 'Remove b-1080p60.mp4 from the project' }).click();
  await expect(win.getByTestId('media-count')).toHaveText('1 file');
  await expect(win.getByTestId('message')).toContainText("The file itself hasn't been touched.");
  expect(readdirSync(f.media)).toContain('b-1080p60.mp4');
  await closeApp(app);
});
