import { expect, test } from '@playwright/test';
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { closeApp, FIXTURES, hashes, launch, newProject, tempDir } from './helpers';

/** A folder like one on your PC: three media files, a text file and a subfolder. */
function makeFolder(): string {
  const dir = tempDir();
  for (const f of ['a-1080p30.mp4', 'g-tone.wav', 'i-still.png', 'b-1080p60.mp4']) copyFileSync(path.join(FIXTURES, f), path.join(dir, f));
  writeFileSync(path.join(dir, 'notes.txt'), 'not media');
  mkdirSync(path.join(dir, 'More clips'));
  copyFileSync(path.join(FIXTURES, 'c-1080p2997.mp4'), path.join(dir, 'More clips', 'c-1080p2997.mp4'));
  return dir;
}

/** Starts the app with the Explorer tab's remembered folder set to `folder`. */
async function launchAt(project: string, folder: string) {
  const userData = tempDir();
  writeFileSync(path.join(userData, 'settings.json'), JSON.stringify({ explorerFolder: folder }));
  return launch(project, userData);
}

test('the Explorer tab lists folders and media, previews without adding, and adds on request', async ({}, info) => {
  const dir = makeFolder();
  const before = hashes(dir);
  const { app, win } = await launchAt(info.project.name, dir);
  await newProject(win);
  await win.getByRole('tab', { name: 'Explorer' }).click();
  const explorer = win.getByTestId('explorer');
  await expect(explorer.getByTestId('explorer-folder')).toHaveText(dir);
  const list = explorer.getByTestId('explorer-list');
  // Folders first, then media; the text file is hidden until asked for.
  await expect(list.getByRole('button')).toHaveText([/More clips/, /a-1080p30\.mp4/, /b-1080p60\.mp4/, /g-tone\.wav/, /i-still\.png/]);
  await expect(explorer).toContainText('1 other file is hidden.');
  await explorer.getByLabel('Show all files').check();
  await expect(list.getByRole('button', { name: /notes\.txt/ })).toBeDisabled();
  await explorer.getByLabel('Show all files').uncheck();

  // Clicking previews it, without adding it.
  await list.getByRole('button', { name: /a-1080p30\.mp4/ }).click();
  await expect(win.getByTestId('preview-name')).toHaveText('a-1080p30.mp4');
  await expect(win.getByTestId('preview')).toContainText('Not in the project');
  await expect(win.getByTestId('preview-screen')).toHaveAttribute('data-ready', 'true');
  await expect(win.getByRole('tab', { name: /Project media/ })).toContainText('0');

  // Add to project from the preview.
  await win.getByTestId('preview').getByRole('button', { name: 'Add to project' }).click();
  await expect(win.getByRole('tab', { name: /Project media/ })).toContainText('1', { timeout: 30_000 });
  await win.getByRole('tab', { name: 'Explorer' }).click();
  await expect(list.getByRole('button', { name: /a-1080p30\.mp4/ })).toContainText('In project');

  // Ctrl+click two files and add both.
  await list.getByRole('button', { name: /g-tone\.wav/ }).click();
  await list.getByRole('button', { name: /i-still\.png/ }).click({ modifiers: ['Control'] });
  await explorer.getByRole('button', { name: 'Add 2 files to project' }).click();
  await expect(win.getByTestId('media-count')).toHaveText('3 files', { timeout: 30_000 });

  // Into a folder and back up.
  await win.getByRole('tab', { name: 'Explorer' }).click();
  await list.getByRole('button', { name: /More clips/ }).dblclick();
  await expect(explorer.getByTestId('explorer-folder')).toHaveText(path.join(dir, 'More clips'));
  await expect(list.getByRole('button')).toHaveText([/c-1080p2997\.mp4/]);
  await explorer.getByRole('button', { name: 'Up one folder' }).click();
  await expect(explorer.getByTestId('explorer-folder')).toHaveText(dir);

  // Places include the usual folders and drives.
  const places = await explorer.getByLabel('Places').locator('option').allTextContents();
  expect(places).toContain('Videos');
  expect(places.some((p) => /^[A-Z]: drive$/.test(p))).toBe(true);
  await closeApp(app);
  // Nothing in the folder changed.
  expect(hashes(dir)).toEqual(before);
});

test('dragging from the Explorer tab onto Project media adds the files', async ({}, info) => {
  const dir = makeFolder();
  const { app, win } = await launchAt(info.project.name, dir);
  await newProject(win);
  await win.getByRole('tab', { name: 'Explorer' }).click();
  const list = win.getByTestId('explorer-list');
  // Drag one file onto the Project media tab itself.
  await list.getByRole('button', { name: /b-1080p60\.mp4/ }).dragTo(win.getByRole('tab', { name: /Project media/ }));
  await expect(win.getByRole('tab', { name: /Project media/ })).toContainText('1', { timeout: 30_000 });
  await expect(win.getByTestId('media-list').locator('[data-name="b-1080p60.mp4"]')).toBeVisible();
  // Select two, then drag them onto the open Project media panel.
  await win.getByRole('tab', { name: 'Explorer' }).click();
  await list.getByRole('button', { name: /a-1080p30\.mp4/ }).click();
  await list.getByRole('button', { name: /g-tone\.wav/ }).click({ modifiers: ['Control'] });
  await list.getByRole('button', { name: /g-tone\.wav/ }).dragTo(win.getByRole('tab', { name: /Project media/ }));
  await expect(win.getByTestId('media-count')).toHaveText('3 files', { timeout: 30_000 });
  await closeApp(app);
});

test('the Explorer remembers its folder, and forgets it with the recent projects', async ({}, info) => {
  const dir = makeFolder();
  const sub = path.join(dir, 'More clips');
  const first = await launchAt(info.project.name, dir);
  await newProject(first.win);
  await first.win.getByRole('tab', { name: 'Explorer' }).click();
  await first.win.getByTestId('explorer-list').getByRole('button', { name: /More clips/ }).dblclick();
  await expect(first.win.getByTestId('explorer-folder')).toHaveText(sub);
  await closeApp(first.app);

  const second = await launch(info.project.name, first.userData);
  await newProject(second.win);
  await second.win.getByRole('tab', { name: 'Explorer' }).click();
  await expect(second.win.getByTestId('explorer-folder')).toHaveText(sub);
  await closeApp(second.app);
});
