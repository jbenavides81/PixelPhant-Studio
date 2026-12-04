import { expect, test, type Page } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { blockedRequests, choose, closeApp, FIXTURES, goTo, importFiles, launch, newProject, tempDir } from './helpers';

// Small windows (docs/Plan_SmallScreens.md): in a window like GitHub's (1024 × 768 screen), at every
// text size, the editor fits: the header is on one line, nothing sits on top of anything else, the
// lists keep room for three rows and the panel scrolls when it must. In the app's first window
// size, it's as it was.

/** The window's inside: GitHub's 1024 × 728 test space, and the app's first size, 1280 × 860. */
const SMALL = { width: 1010, height: 665 };
const BIG = { width: 1266, height: 797 };

/** Sizes the inside of the window (the page's viewport), whatever the screen's size. */
async function sizeTo(win: Page, size: { width: number; height: number }) {
  await win.setViewportSize(size);
  // Let the layout settle (the timeline's limits follow the window).
  await win.waitForTimeout(300);
}

interface Box {
  name: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Every control you can see in the editor, and where it is, on screen. */
function controls(win: Page): Promise<Box[]> {
  return win.evaluate(() => {
    const out: Box[] = [];
    const editor = document.querySelector('[data-testid="project-screen"]')!;
    // Not the bar above the timeline: its grab area reaches 4 pixels over the panels on purpose, in any window.
    for (const e of editor.querySelectorAll<HTMLElement>('button, select, input, [role="tab"]')) {
      const r = e.getBoundingClientRect();
      if (r.width < 2 || r.height < 2 || getComputedStyle(e).visibility === 'hidden') continue;
      // Only what's in view: not scrolled out of its panel or the timeline.
      let clip = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
      for (let p = e.parentElement; p; p = p.parentElement) {
        const s = getComputedStyle(p);
        if (s.overflowX !== 'visible' || s.overflowY !== 'visible') {
          const c = p.getBoundingClientRect();
          clip = { left: Math.max(clip.left, c.left), top: Math.max(clip.top, c.top), right: Math.min(clip.right, c.right), bottom: Math.min(clip.bottom, c.bottom) };
        }
      }
      const box = { left: Math.max(r.left, clip.left), top: Math.max(r.top, clip.top), right: Math.min(r.right, clip.right), bottom: Math.min(r.bottom, clip.bottom) };
      if (box.right - box.left < 2 || box.bottom - box.top < 2) continue;
      const name = e.getAttribute('aria-label') || e.getAttribute('data-testid') || e.textContent?.trim().slice(0, 30) || e.tagName;
      out.push({ name, ...box });
    }
    return out;
  }) as Promise<Box[]>;
}

/** Pairs of controls that sit on top of each other (more than a pixel). */
function overlaps(list: Box[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i];
      const b = list[j];
      const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (w > 1 && h > 1) out.push(`${a.name} / ${b.name}`);
    }
  return out;
}

const height = async (win: Page, selector: string) => win.evaluate((s) => document.querySelector(s)!.getBoundingClientRect().height, selector);

/** The page itself never scrolls: everything fits in the window, across and down. */
async function expectNoPageScroll(win: Page, what: string) {
  const page = await win.evaluate(() => [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight]);
  expect(page, `${what}: the page scrolls`).toEqual([0, 0]);
}

/** The header's parts are side by side on one line. */
async function expectHeaderOnOneLine(win: Page, what: string) {
  const parts = await win.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.pp-editor-head > *')].map((e) => {
      const r = e.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom };
    }),
  );
  const lowestTop = Math.max(...parts.map((p) => p.top));
  const highestBottom = Math.min(...parts.map((p) => p.bottom));
  expect(lowestTop, `${what}: the header is on one line`).toBeLessThan(highestBottom);
}

test('in a small window the editor fits at every text size: one-line header, nothing on top of anything, lists of three rows', async ({}, info) => {
  test.setTimeout(180_000);
  const userData = tempDir();
  // The Explorer opens on the test files: more than three rows, and a note about the files it hides.
  writeFileSync(path.join(userData, 'settings.json'), JSON.stringify({ explorerFolder: FIXTURES }));
  const { app, win } = await launch(info.project.name, userData);
  await sizeTo(win, SMALL);
  await newProject(win);
  await importFiles(app, win, ['a-1080p30.mp4', 'g-tone.wav', 'i-still.png', 'b-1080p60.mp4', 'n-warm.cube'].map((f) => path.join(FIXTURES, f)));
  await expect(win.getByTestId('media-count')).toHaveText('5 files', { timeout: 30_000 });
  await expect(win.getByTestId('media-list').locator('li')).toHaveCount(4);
  await win.getByRole('button', { name: 'Dismiss the message' }).click();

  for (const size of ['small', 'default', 'large'] as const) {
    await goTo(win, 'Settings');
    await choose(win.locator(`input[name="text-size"][value="${size}"]`));
    await goTo(win, 'Project');
    await win.waitForTimeout(300);
    const what = `${size} text`;

    // The menu shows only its icons, with the names in tooltips and for screen readers.
    const nav = win.getByRole('navigation', { name: 'Main' });
    expect((await nav.boundingBox())!.width, what).toBeLessThan(80);
    for (const name of ['Start', 'Project', 'Settings', 'About']) await expect(nav.getByRole('button', { name, exact: true })).toHaveAttribute('title', name);
    // The project's place is in the name's tooltip.
    await expect(win.getByTestId('project-name')).toHaveAttribute('title', 'Not saved yet.');

    await expectHeaderOnOneLine(win, what);
    await expectNoPageScroll(win, what);
    // The panels and preview keep about 300 pixels above the timeline.
    expect(await height(win, '.pp-editor-body'), what).toBeGreaterThanOrEqual(296);

    // Project media: every row is there to scroll to, and nothing overlaps.
    await win.getByRole('tab', { name: /Project media/ }).click();
    expect(overlaps(await controls(win)), `${what}, Project media`).toEqual([]);
    const panel = win.locator('.pp-tabpanel:not([hidden])');
    const rows = win.getByTestId('media-list').locator('li');
    const rowHeight = (await rows.first().boundingBox())!.height;
    expect(await height(win, '[data-testid="media-list"]'), what).toBeGreaterThanOrEqual(3 * rowHeight);
    // The panel scrolls as a whole when it's too short: the last file and the LUT can be reached.
    expect(await panel.evaluate((e) => e.scrollHeight > e.clientHeight), what).toBe(true);
    await win.getByTestId('lut-list').locator('li').first().scrollIntoViewIfNeeded();
    await expect(win.getByTestId('lut-list').locator('li').first()).toBeInViewport();
    await panel.evaluate((e) => e.scrollTo(0, 0));

    // The Explorer: room for at least three rows, the note under the list, and nothing overlaps.
    await win.getByRole('tab', { name: 'Explorer' }).click();
    const list = win.getByTestId('explorer-list');
    await expect(list.locator('li').nth(3)).toBeAttached();
    const explorerRow = (await list.locator('li').first().boundingBox())!.height;
    expect(await list.evaluate((e) => e.clientHeight), what).toBeGreaterThanOrEqual(3 * explorerRow - 1);
    expect(overlaps(await controls(win)), `${what}, Explorer`).toEqual([]);
    await expectNoPageScroll(win, `${what}, Explorer`);

    // The other tabs: nothing overlaps.
    for (const tab of ['Mixer', 'Scopes', 'Clip', 'Transitions', 'Titles']) {
      await win.getByRole('tab', { name: new RegExp(`^${tab}`) }).click();
      expect(overlaps(await controls(win)), `${what}, ${tab}`).toEqual([]);
      await expectNoPageScroll(win, `${what}, ${tab}`);
    }
  }

  // Back in a big window, the editor is as it was: the menu's names, the project's place under its name.
  await sizeTo(win, BIG);
  await goTo(win, 'Settings');
  await choose(win.locator('input[name="text-size"][value="default"]'));
  await goTo(win, 'Project');
  const nav = win.getByRole('navigation', { name: 'Main' });
  await expect(nav.getByText('PixelPhantΩ Studio')).toBeVisible();
  expect(Math.round((await nav.boundingBox())!.width)).toBe(14 * 16);
  await expect(nav.getByRole('button', { name: 'Project', exact: true })).not.toHaveAttribute('title');
  await expect(win.getByTestId('project-path')).toBeVisible();
  await expect(win.getByTestId('project-name')).not.toHaveAttribute('title');
  await expect(win.locator('.pp-editor-head').getByText('Size and frame rate')).toBeVisible();
  expect(await blockedRequests(app)).toEqual([]);
  await closeApp(app);
});

test('a taller timeline is shortened to fit a small window, and grows back in a big one, without changing the setting', async ({}, info) => {
  test.setTimeout(120_000);
  const { app, win, userData } = await launch(info.project.name);
  await sizeTo(win, BIG);
  await newProject(win);
  const area = win.getByTestId('timeline-area');
  const bar = win.getByTestId('timeline-splitter');
  const areaHeight = async () => Math.round((await area.boundingBox())!.height);
  const saved = () => JSON.parse(readFileSync(path.join(userData, 'settings.json'), 'utf8')).timelineHeight as number;

  // As tall as it goes in the big window.
  await bar.focus();
  await win.keyboard.press('Home');
  await expect.poll(() => height(win, '.pp-editor-body')).toBeCloseTo(14 * 16, -0.5);
  await expect.poll(saved).toBeGreaterThan(0);
  const tall = await areaHeight();
  const setting = saved();

  // In a small window, it's shortened so the panels above keep about 300 pixels; the setting stays.
  await sizeTo(win, SMALL);
  await expect.poll(() => height(win, '.pp-editor-body')).toBeGreaterThanOrEqual(296);
  expect(await areaHeight()).toBeLessThan(tall);
  await expectNoPageScroll(win, 'small window');
  expect(saved()).toBe(setting);

  // Back in the big window: as tall as before.
  await sizeTo(win, BIG);
  await expect.poll(areaHeight).toBeCloseTo(tall, -0.5);

  // Home in the small window: as tall as it goes there, still keeping the 300 pixels.
  await sizeTo(win, SMALL);
  await bar.focus();
  await win.keyboard.press('End');
  await win.keyboard.press('Home');
  await expect.poll(() => height(win, '.pp-editor-body')).toBeCloseTo(300, -0.5);
  await expectNoPageScroll(win, 'small window, as tall as it goes');
  expect(await blockedRequests(app)).toEqual([]);
  await closeApp(app);
});
