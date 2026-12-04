// Adapted from ScribeForge's tests/e2e/helpers.ts.
import { _electron as electron, expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

export const ROOT = path.resolve(import.meta.dirname, '../..');
export const FIXTURES = path.join(ROOT, 'tests/fixtures/out');
/** GitHub's Windows machines have no graphics card: video is decoded and encoded on the processor
 *  there, and the tests that check the graphics card is used check the processor is used instead. */
export const NO_GRAPHICS_CARD = process.env.GITHUB_ACTIONS === 'true';

/**
 * Speed figures (frames dropped, frames shown, export time) are checked on a PC with a graphics
 * card. GitHub's machines have none, so there the figure isn't checked: a note in the test's
 * results says so. Everything else the test checks is still checked there.
 */
export function expectSpeed(what: string, check: () => void): void {
  if (!NO_GRAPHICS_CARD) {
    check();
    return;
  }
  test.info().annotations.push({ type: 'speed not checked', description: `${what}: GitHub's machines have no graphics card.` });
}
export const SCREENS = path.join(ROOT, 'test-results/screens');
export const PACKAGED_DIR = path.join(ROOT, 'release/win-unpacked');
export const PACKAGED_EXE = path.join(PACKAGED_DIR, 'PixelPhant Studio.exe');
export const VERSION: string = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;

export interface Running {
  app: ElectronApplication;
  win: Page;
  userData: string;
}

/** A fresh throwaway folder (removed by tests/e2e/cleanup.ts). */
export function tempDir(): string {
  return mkdtempSync(path.join(tmpdir(), 'pixelphant-e2e-'));
}

/**
 * Starts PixelPhantΩ Studio with its own throwaway data folder. The window opens on the
 * left-most monitor without taking keyboard focus, and the real mouse passes through it.
 */
export async function launch(project: string, userData?: string, extraEnv: Record<string, string> = {}, exe?: string): Promise<Running> {
  const data = userData ?? tempDir();
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) if (v !== undefined) env[k] = v;
  delete env.ELECTRON_RENDERER_URL;
  delete env.PIXELPHANT_TRIAL;
  Object.assign(env, extraEnv);
  // Always last: a test run never uses the real or trial data folders.
  env.PIXELPHANT_USER_DATA = data;
  env.PIXELPHANT_TEST_WINDOW = 'left';
  // "installer" runs the app the installer test just installed, given as `exe`.
  const app = exe ? await electron.launch({ executablePath: exe, env }) : project === 'packaged' ? await electron.launch({ executablePath: PACKAGED_EXE, env }) : await electron.launch({ args: [ROOT], env });
  const win = await app.firstWindow();
  await win.waitForSelector('.pp-nav');
  return { app, win, userData: data };
}

export interface DialogAnswers {
  /** Files chosen in an Open dialog (empty: Cancel). */
  open?: string[];
  /** Path chosen in a Save dialog (undefined: Cancel). */
  saveAs?: string;
  /** Button pressed in a message box: 0 is the first button. */
  messageResponse?: number;
}

/** Answers the app's dialogs without showing them, and records what was asked. */
export async function answerDialogs(app: ElectronApplication, answers: DialogAnswers): Promise<void> {
  await app.evaluate(({ dialog }, a) => {
    const g = globalThis as Record<string, unknown>;
    const log = (g.__dialogLog as unknown[]) ?? (g.__dialogLog = []);
    const optionsOf = (args: unknown[]) => (args.length > 1 ? args[1] : args[0]) as Record<string, unknown>;
    dialog.showOpenDialog = (async (...args: unknown[]) => {
      log.push({ kind: 'open', title: optionsOf(args).title });
      return a.open?.length ? { canceled: false, filePaths: a.open } : { canceled: true, filePaths: [] };
    }) as typeof dialog.showOpenDialog;
    dialog.showSaveDialog = (async (...args: unknown[]) => {
      log.push({ kind: 'save', defaultPath: optionsOf(args).defaultPath });
      return a.saveAs ? { canceled: false, filePath: a.saveAs } : { canceled: true, filePath: '' };
    }) as typeof dialog.showSaveDialog;
    dialog.showMessageBox = (async (...args: unknown[]) => {
      log.push({ kind: 'message', message: optionsOf(args).message });
      return { response: a.messageResponse ?? 1, checkboxChecked: false };
    }) as typeof dialog.showMessageBox;
  }, answers);
}

export async function dialogLog(app: ElectronApplication): Promise<{ kind: string; title?: string; defaultPath?: string; message?: string }[]> {
  return app.evaluate(() => ((globalThis as Record<string, unknown>).__dialogLog as never[]) ?? []);
}

/** Closes the app, answering "Continue without saving" if it asks about unsaved changes. */
export async function closeApp(app: ElectronApplication): Promise<void> {
  await answerDialogs(app, { messageResponse: 0 });
  await app.close();
}

/** Every request the app's network guard cancelled. */
export async function blockedRequests(app: ElectronApplication): Promise<string[]> {
  return app.evaluate(() => [...((globalThis as Record<string, unknown>).__pixelphantBlocked as string[])]);
}

export async function goTo(win: Page, screen: 'Start' | 'Project' | 'Settings' | 'About'): Promise<void> {
  await win.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: screen, exact: true }).click();
}

/** Sends a menu command, as choosing it from the window's menu would. */
export async function menu(app: ElectronApplication, command: string): Promise<void> {
  await app.evaluate(({ BrowserWindow }, c) => BrowserWindow.getAllWindows()[0].webContents.send('menu', c), command);
}

/** From now on, links the app opens in the web browser are recorded instead of opened (stop 4e). */
export async function recordOpenedLinks(app: ElectronApplication): Promise<void> {
  await app.evaluate(({ shell }) => {
    const g = globalThis as Record<string, unknown>;
    g.__openedLinks = [];
    shell.openExternal = (async (address: string) => {
      (g.__openedLinks as string[]).push(address);
    }) as typeof shell.openExternal;
  });
}

/** The links the app asked the web browser to open, since recordOpenedLinks. */
export async function openedLinks(app: ElectronApplication): Promise<string[]> {
  return app.evaluate(() => ((globalThis as Record<string, unknown>).__openedLinks as string[]) ?? []);
}

/** A checksum of every file in a folder and its subfolders. */
export function hashes(dir: string, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {};
  for (const d of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, d.name);
    if (d.isDirectory()) Object.assign(out, hashes(full, `${prefix}${d.name}/`));
    else out[`${prefix}${d.name}`] = createHash('sha256').update(readFileSync(full)).digest('hex');
  }
  return out;
}

/** Ticks (or unticks) a choice, then waits until it shows: settings are saved first, then shown. */
export async function choose(input: Locator, on = true): Promise<void> {
  if ((await input.isChecked()) !== on) await input.click();
  if (on) await expect(input).toBeChecked();
  else await expect(input).not.toBeChecked();
}

export async function setTheme(win: Page, id: string): Promise<void> {
  await goTo(win, 'Settings');
  await choose(win.locator(`input[name="theme"][value="${id}"]`));
  await win.waitForFunction((t) => document.documentElement.dataset.theme === t || t === 'system', id);
}

/**
 * Drags `source` (a row in Project media) onto the timeline at `frame`, `y` pixels down from the
 * timeline's top. The tracks are scrolled first so the spot is in view, as you would in a small
 * window, where a late frame or a low track can be out of sight.
 */
export async function dragOntoTimeline(win: Page, source: Locator, frame: number, y: number): Promise<void> {
  const tl = win.getByTestId('timeline');
  const x = Math.max(1, frame * Number(await tl.getAttribute('data-zoom')));
  await win.locator('.pp-tl-scroll').evaluate((el, p) => {
    const view = el.getBoundingClientRect();
    const content = el.querySelector('[data-testid="timeline"]')!.getBoundingClientRect();
    const left = content.left - view.left + el.scrollLeft + p.x;
    const top = content.top - view.top + el.scrollTop + p.y;
    if (left < el.scrollLeft + 20 || left > el.scrollLeft + el.clientWidth - 20) el.scrollLeft = Math.max(0, left - el.clientWidth / 2);
    // Below the ruler, which stays at the top.
    if (top < el.scrollTop + 60 || top > el.scrollTop + el.clientHeight - 20) el.scrollTop = Math.max(0, top - el.clientHeight / 2);
  }, { x, y });
  await source.scrollIntoViewIfNeeded();
  // By hand: Playwright's own drag scrolls the whole timeline into view again, losing the spot.
  const from = (await source.boundingBox())!;
  const to = (await tl.boundingBox())!;
  await win.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await win.mouse.down();
  // A step past the spot and back, so the drop lands exactly on it.
  await win.mouse.move(to.x + x + 1, to.y + y, { steps: 5 });
  await win.mouse.move(to.x + x, to.y + y, { steps: 2 });
  await win.mouse.up();
}

/** New project with a preset, through the Start screen. */
export async function newProject(win: Page, presetLabel = '1080p, 30 frames a second'): Promise<void> {
  await goTo(win, 'Start');
  await win.getByRole('button', { name: 'New project…' }).click();
  const dialog = win.getByTestId('new-project-dialog');
  await dialog.getByLabel(presetLabel, { exact: true }).check();
  await dialog.getByRole('button', { name: 'Create project' }).click();
  await expect(win.getByTestId('project-screen')).toBeVisible();
}

/** Reads the frame number drawn into the preview (14 black and white blocks across the top). */
export async function previewFrameNumber(win: Page): Promise<number> {
  return win.evaluate(() => {
    const c = document.querySelector<HTMLCanvasElement>('[data-testid="preview-canvas"]')!;
    const g = c.getContext('2d')!;
    const s = c.width / 14;
    let id = 0;
    for (let b = 0; b < 14; b++) if (g.getImageData(Math.floor(b * s + s / 2), Math.floor(s / 2), 1, 1).data[0] > 128) id |= 1 << b;
    return id;
  });
}

/** Waits until the preview has settled on a frame (not playing) and returns its number. */
export async function settledFrame(win: Page): Promise<number> {
  const screen = win.getByTestId('preview-screen');
  await expect(screen).toHaveAttribute('data-ready', 'true');
  await expect(screen).toHaveAttribute('data-rate', '0');
  let last = -1;
  for (let i = 0; i < 40; i++) {
    await win.waitForTimeout(50);
    const now = await previewFrameNumber(win);
    if (now === last) return now;
    last = now;
  }
  return last;
}

/** How many media files the app has open right now. */
export async function openFiles(app: ElectronApplication): Promise<number> {
  return app.evaluate(() => ((globalThis as Record<string, unknown>).__pixelphantOpenFiles as () => number)());
}

/** Imports files through File > Import media, answering the dialog. */
export async function importFiles(app: ElectronApplication, win: Page, files: string[]): Promise<void> {
  await answerDialogs(app, { open: files, messageResponse: 0 });
  await win.getByTestId('media-panel').getByRole('button', { name: 'Import media…' }).click();
}
