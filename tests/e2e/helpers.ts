// Adapted from ScribeForge's tests/e2e/helpers.ts.
import { _electron as electron, expect, type ElectronApplication, type Locator, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

export const ROOT = path.resolve(import.meta.dirname, '../..');
export const FIXTURES = path.join(ROOT, 'tests/fixtures/out');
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
export async function launch(project: string, userData?: string, extraEnv: Record<string, string> = {}): Promise<Running> {
  const data = userData ?? tempDir();
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) if (v !== undefined) env[k] = v;
  delete env.ELECTRON_RENDERER_URL;
  delete env.PIXELPHANT_TRIAL;
  Object.assign(env, extraEnv);
  // Always last: a test run never uses the real or trial data folders.
  env.PIXELPHANT_USER_DATA = data;
  env.PIXELPHANT_TEST_WINDOW = 'left';
  const app = project === 'packaged' ? await electron.launch({ executablePath: PACKAGED_EXE, env }) : await electron.launch({ args: [ROOT], env });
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

export function hashes(dir: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of readdirSync(dir)) out[f] = createHash('sha256').update(readFileSync(path.join(dir, f))).digest('hex');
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

/** New project with a preset, through the Start screen. */
export async function newProject(win: Page, presetLabel = '1080p, 30 frames a second'): Promise<void> {
  await goTo(win, 'Start');
  await win.getByRole('button', { name: 'New project…' }).click();
  const dialog = win.getByTestId('new-project-dialog');
  await dialog.getByLabel(presetLabel, { exact: true }).check();
  await dialog.getByRole('button', { name: 'Create project' }).click();
  await expect(win.getByTestId('project-screen')).toBeVisible();
}
