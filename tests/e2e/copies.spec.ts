import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { copyFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { answerDialogs, blockedRequests, closeApp, FIXTURES, goTo, hashes, importFiles, launch, menu, newProject, tempDir } from './helpers';
import { readBack } from './readBack';

// Stop 2g: preview copies (Digital Ghosts; docs/Plan_Phase2.md section 2.7): a smaller copy of 4K
// footage, made in the background into the cache, used by the preview and never by the export;
// Clear cache removes it and it's made again; scrubbing 4K with a copy is at least as quick as
// 1080p; and the preview's quality never changes the export.

const fx = (name: string) => path.join(FIXTURES, name);
const key = (win: Page, k: string) => win.keyboard.press(k);

async function importAll(app: ElectronApplication, win: Page, names: string[]) {
  await importFiles(app, win, names.map(fx));
  await expect(win.getByTestId('media-count')).toHaveText(names.length === 1 ? '1 file' : `${names.length} files`, { timeout: 30_000 });
  for (const n of names) await expect(win.getByTestId('media-list').locator(`[data-name="${n}"]`)).toHaveAttribute('data-state', 'ready');
}

const mediaRow = (win: Page, name: string) => win.getByTestId('media-list').locator(`[data-name="${name}"]`);
const row = (win: Page, id: string) => win.getByTestId('timeline').locator(`[data-track="${id}"]`);

async function dropOn(win: Page, name: string, frame: number, track: string) {
  const zoom = Number(await win.getByTestId('timeline').getAttribute('data-zoom'));
  const r = (await row(win, track).boundingBox())!;
  const t = (await win.getByTestId('timeline').boundingBox())!;
  await mediaRow(win, name)
    .locator('.pp-media-main')
    .dragTo(win.getByTestId('timeline'), { targetPosition: { x: Math.max(1, frame * zoom), y: r.y - t.y + r.height / 2 } });
}

/** The frame number drawn in the timeline's picture, once settled. */
async function shownNumber(win: Page): Promise<number> {
  await expect(win.getByTestId('timeline-screen')).toHaveAttribute('data-rate', '0');
  let last = -1;
  for (let i = 0; i < 60; i++) {
    await win.waitForTimeout(40);
    const now = await win.evaluate(() => {
      const c = document.querySelector<HTMLCanvasElement>('[data-testid="timeline-canvas"]')!;
      const g = c.getContext('2d')!;
      const s = c.width / 14;
      let id = 0;
      for (let b = 0; b < 14; b++) if (g.getImageData(Math.floor(b * s + s / 2), Math.floor(s / 2), 1, 1).data[0] > 128) id |= 1 << b;
      return id;
    });
    if (now === last) return now;
    last = now;
  }
  return last;
}

async function goToFrame(win: Page, frame: number) {
  await win.getByTestId('show-timeline').click();
  await win.getByLabel('Position').fill(String(frame));
  await expect(win.getByTestId('timeline-screen')).toHaveAttribute('data-frame', String(frame));
}

const copiesIn = (userData: string) => {
  try {
    return readdirSync(path.join(userData, 'Cache')).filter((n) => n.endsWith('-copy-v1.mp4'));
  } catch {
    return [];
  }
};

async function exportIt(app: ElectronApplication, win: Page, name: string): Promise<string> {
  const file = path.join(tempDir(), `${name}.pphant`);
  await answerDialogs(app, { saveAs: file, messageResponse: 0 });
  await menu(app, 'save-project-as');
  await expect(win.getByTestId('save-state')).toHaveText('All changes saved');
  await answerDialogs(app, { messageResponse: 1 });
  await menu(app, 'export');
  const dialog = win.getByTestId('export-dialog');
  await expect(dialog.getByRole('button', { name: 'Export', exact: true })).toBeEnabled({ timeout: 10_000 });
  await dialog.getByRole('button', { name: 'Export', exact: true }).click();
  await expect(dialog.getByTestId('export-done')).toBeVisible({ timeout: 120_000 });
  await dialog.getByRole('button', { name: 'Close' }).click();
  return file.replace(/\.pphant$/, '.mp4');
}

test('a preview copy of 4K is made by itself, used by the preview and never the export; Clear cache removes it, and it is made again', async ({}, info) => {
  test.setTimeout(300_000);
  const before = hashes(FIXTURES);
  const first = await launch(info.project.name);
  let { app, win } = first;
  const { userData } = first;
  await newProject(win);
  await importAll(app, win, ['d-4k30.mp4', 'a-1080p30.mp4']);
  // 4K gets a copy by itself; 1080p doesn't, but can have one made.
  await expect(mediaRow(win, 'd-4k30.mp4').getByTestId('media-copy')).toHaveAttribute('data-copy', 'ready', { timeout: 60_000 });
  await expect(mediaRow(win, 'd-4k30.mp4').getByTestId('media-copy')).toHaveText('Preview copy ready');
  await expect(mediaRow(win, 'a-1080p30.mp4').getByTestId('media-copy')).toHaveCount(0);
  await expect(mediaRow(win, 'a-1080p30.mp4').getByTestId('make-copy')).toBeVisible();
  expect(copiesIn(userData)).toHaveLength(1);
  // The copy: 1920 × 1080, every frame, the same frame numbers at the same times.
  const copy = path.join(userData, 'Cache', copiesIn(userData)[0]);
  const rb = readBack(copy);
  expect([rb.video!.width, rb.video!.height, rb.video!.frames]).toEqual([1920, 1080, 90]);
  expect(rb.video!.ids.slice(0, 3)).toEqual([3000, 3001, 3002]);
  expect(rb.video!.times[45]).toBeCloseTo(1.5, 3);
  await closeApp(app);

  // To show which file each one reads, the copy is swapped for another video (frames 0 to 89):
  // the preview shows those, while the export shows the 4K original's (3000 on).
  copyFileSync(fx('a-1080p30.mp4'), copy);
  ({ app, win } = await launch(info.project.name, userData));
  await newProject(win);
  await importAll(app, win, ['d-4k30.mp4']);
  await expect(mediaRow(win, 'd-4k30.mp4').getByTestId('media-copy')).toHaveText('Preview copy ready');
  await dropOn(win, 'd-4k30.mp4', 0, 'v1');
  await goToFrame(win, 40);
  expect(await shownNumber(win)).toBe(40);
  const out = readBack(await exportIt(app, win, 'Original'));
  expect(out.video!.ids.slice(38, 42)).toEqual([3038, 3039, 3040, 3041]);

  // Clear cache: the copy goes, the preview shows the original, and the copy is made again.
  await goTo(win, 'Settings');
  await win.getByRole('button', { name: 'Clear cache' }).click();
  await expect(win.getByTestId('cache-usage')).toHaveText('The cache is empty.');
  await goTo(win, 'Project');
  await expect(mediaRow(win, 'd-4k30.mp4').getByTestId('media-copy')).toHaveAttribute('data-copy', 'ready', { timeout: 60_000 });
  expect(copiesIn(userData)).toHaveLength(1);
  await goToFrame(win, 41);
  expect(await shownNumber(win)).toBe(3041);

  // Turned off in Settings: no copy is made by itself; Make preview copy still makes one.
  await goTo(win, 'Settings');
  // (The box changes once the setting is saved, so: click, then wait for it.)
  await win.getByTestId('preview-copies').click();
  await expect(win.getByTestId('preview-copies')).not.toBeChecked();
  await win.getByRole('button', { name: 'Clear cache' }).click();
  await goTo(win, 'Project');
  await win.waitForTimeout(1500);
  expect(copiesIn(userData)).toHaveLength(0);
  await mediaRow(win, 'd-4k30.mp4').getByTestId('make-copy').click();
  await expect(mediaRow(win, 'd-4k30.mp4').getByTestId('media-copy')).toHaveAttribute('data-copy', 'ready', { timeout: 60_000 });

  expect(await blockedRequests(app)).toEqual([]);
  await closeApp(app);
  expect(hashes(FIXTURES)).toEqual(before);
});

test('scrubbing 4K with a preview copy is at least as quick as 1080p; the preview quality never changes the export', async ({}, info) => {
  test.setTimeout(300_000);
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  await importAll(app, win, ['a-1080p30.mp4', 'd-4k30.mp4']);
  await expect(mediaRow(win, 'd-4k30.mp4').getByTestId('media-copy')).toHaveAttribute('data-copy', 'ready', { timeout: 60_000 });
  await dropOn(win, 'a-1080p30.mp4', 0, 'v1');
  await win.getByTestId('timeline').click({ position: { x: 5, y: 5 } });
  for (let i = 0; i < 3; i++) await key(win, '-');
  await dropOn(win, 'd-4k30.mp4', 300, 'v1');
  await expect(row(win, 'v1').locator('[data-testid="clip"]')).toHaveCount(2);

  /** Jumps to each frame and waits for its picture: the average time a jump takes, in ms. */
  const scrub = async (frames: number[], number: (f: number) => number) => {
    await goToFrame(win, frames[0]);
    await shownNumber(win);
    let total = 0;
    for (const f of frames.slice(1)) {
      const t0 = Date.now();
      await win.getByLabel('Position').fill(String(f));
      await expect.poll(() => shownNumber(win), { timeout: 10_000, intervals: [5] }).toBe(number(f));
      total += Date.now() - t0;
    }
    return total / (frames.length - 1);
  };
  // The same jumps, back and forth, in each clip.
  const jumps = [5, 80, 20, 65, 35, 50, 10, 85, 40, 70, 15, 60];
  const hd = await scrub(
    jumps.map((j) => j * 3),
    (f) => f,
  );
  const k4 = await scrub(
    jumps.map((j) => 300 + j),
    (f) => 3000 + f - 300,
  );
  console.log(`scrubbing: 1080p ${hd.toFixed(0)} ms a jump; 4K with a preview copy ${k4.toFixed(0)} ms a jump`);
  expect(k4).toBeLessThanOrEqual(hd * 1.1 + 10);

  // Preview quality: Half and Quarter draw the picture smaller; the setting is kept.
  const width = () => win.evaluate(() => document.querySelector<HTMLCanvasElement>('[data-testid="timeline-canvas"]')!.width);
  expect(await width()).toBe(1920);
  await win.getByTestId('preview-quality').selectOption('half');
  await expect.poll(width).toBe(960);
  await goToFrame(win, 100);
  expect(await shownNumber(win)).toBe(100);
  await win.getByTestId('preview-quality').selectOption('quarter');
  await expect.poll(width).toBe(480);
  // The export is full size whatever the preview's quality.
  const out = readBack(await exportIt(app, win, 'Quarter'), true);
  expect([out.video!.width, out.video!.height]).toEqual([1920, 1080]);
  await win.getByTestId('preview-quality').selectOption('full');
  await expect.poll(width).toBe(1920);
  await closeApp(app);
});
