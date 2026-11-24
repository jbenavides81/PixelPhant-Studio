import { isTrial } from './paths';
import { dataDir } from './paths';
import { app, BrowserWindow, dialog, ipcMain, nativeTheme } from 'electron';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AppInfo, GpuInfo, SaveProjectRequest, SettingsChange } from '../shared/api';
import { applyChange } from '../shared/settings';
import { presetFor } from '../shared/themes';
import { Cache } from './cache';
import { chooseMedia, chooseOne, closeMedia, facts, fingerprint, listFolder, openCount, openMedia, places, readMedia } from './media';
import { buildMenu } from './menu';
import { APP_ORIGIN, blockNetwork, registerAppScheme, serveApp } from './network';
import { isTestWindow, placeAndShow } from './placement';
import { clearRecent, forgetRecent, openProjectDialog, openProjectPath, recentProjects, saveProject } from './projects';
import { RecoveryStore } from './recovery';
import { SettingsStore } from './settingsStore';

const here = import.meta.dirname;
const rendererDir = path.join(here, '../renderer');
const devServer = process.env.ELECTRON_RENDERER_URL;
const TITLE = isTrial ? 'PixelPhantΩ Studio (trial)' : 'PixelPhantΩ Studio';

let store: SettingsStore;
let cache: Cache;
let recovery: RecoveryStore;
/** The screens stopped unexpectedly: their recovery copies stay for the next launch. */
let screensGone = false;
let mainWindow: BrowserWindow | null = null;
/** The project has changes that aren't saved: closing the window asks first. */
let unsaved = false;

function askDiscard(win: BrowserWindow): Promise<boolean> {
  return dialog
    .showMessageBox(win, {
      type: 'warning',
      title: 'Unsaved changes',
      message: "This project has changes that aren't saved yet.",
      detail: 'If you continue, they are lost. To keep them, choose Keep editing, then Save project (Ctrl+S).',
      buttons: ['Continue without saving', 'Keep editing'],
      defaultId: 1,
      cancelId: 1,
      noLink: true,
    })
    .then(({ response }) => response === 0);
}

function createWindow(): BrowserWindow {
  const preset = presetFor(store.get().theme, nativeTheme.shouldUseDarkColors);
  const devIcon = path.join(here, '../../build/icon.png');
  const win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 900,
    minHeight: 600,
    show: false,
    title: TITLE,
    backgroundColor: preset.tokens.bg,
    icon: existsSync(devIcon) ? devIcon : undefined,
    webPreferences: {
      preload: path.join(here, '../preload/index.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      spellcheck: false,
      navigateOnDragDrop: false,
    },
  });

  // Keep "PixelPhantΩ Studio (trial)" in the title bar; the page's own title would replace it.
  win.on('page-title-updated', (event) => event.preventDefault());

  win.on('close', (event) => {
    if (!unsaved) return;
    event.preventDefault();
    void askDiscard(win).then((discard) => {
      if (discard) {
        unsaved = false;
        // The changes are discarded, so their recovery copy goes too.
        recovery.discardMine();
        win.close();
      }
    });
  });

  // The window only ever shows the app's own screens.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, url) => {
    const ownScreens = url.startsWith(`${APP_ORIGIN}/`) || (devServer !== undefined && url.startsWith(devServer));
    if (!ownScreens) event.preventDefault();
  });
  win.webContents.on('will-attach-webview', (event) => event.preventDefault());
  win.webContents.on('render-process-gone', () => {
    screensGone = true;
  });

  buildMenu(win);
  placeAndShow(win);
  if (devServer) void win.loadURL(devServer);
  else void win.loadURL(`${APP_ORIGIN}/index.html`);
  return win;
}

function registerHandlers(): void {
  const win = () => {
    if (!mainWindow) throw new Error('No window');
    return mainWindow;
  };
  ipcMain.handle('app:info', (): AppInfo => ({ version: app.getVersion(), trial: isTrial, settingsNotice: store.notice, autosaveSeconds: testAutosaveSeconds() }));
  ipcMain.handle('settings:get', () => store.get());
  ipcMain.handle('settings:change', (_e, change: SettingsChange) => {
    const next = store.set(applyChange(store.get(), change ?? {}));
    if (change?.theme !== undefined) win().setBackgroundColor(presetFor(next.theme, nativeTheme.shouldUseDarkColors).tokens.bg);
    return next;
  });
  ipcMain.handle('project:open-dialog', () => openProjectDialog(win(), store));
  ipcMain.handle('project:open-path', (_e, filePath: string) => openProjectPath(filePath, store));
  ipcMain.handle('project:save', (_e, request: SaveProjectRequest) => saveProject(win(), store, request));
  ipcMain.on('project:unsaved', (_e, value: unknown) => {
    unsaved = value === true;
  });
  ipcMain.handle('project:confirm-discard', () => (unsaved ? askDiscard(win()) : true));
  ipcMain.handle('recovery:write', (_e, id: unknown, projectPath: unknown, project: unknown) => recovery.write(id, projectPath, project));
  ipcMain.handle('recovery:discard', (_e, id: unknown) => {
    recovery.discard(id);
    return recovery.list();
  });
  ipcMain.handle('recovery:list', () => recovery.list());
  ipcMain.handle('recovery:read', (_e, id: unknown) => {
    const result = recovery.read(id);
    if (result.ok) recovery.adopt(id);
    return result;
  });
  ipcMain.handle('recent:list', () => recentProjects(store));
  ipcMain.handle('recent:remove', (_e, filePath: string) => forgetRecent(store, filePath));
  ipcMain.handle('recent:clear', () => clearRecent(store));

  ipcMain.handle('app:gpu', () => gpuInfo());
  ipcMain.handle('media:choose', () => chooseMedia(win()));
  ipcMain.handle('media:choose-replacement', (_e, missingName: unknown, startFolder: unknown) =>
    chooseOne(win(), `Find ${String(missingName).slice(0, 200)}`, typeof startFolder === 'string' && existsSync(startFolder) ? startFolder : undefined),
  );
  ipcMain.handle('media:facts', (_e, paths: unknown) => facts(paths));
  ipcMain.handle('media:fingerprint', (_e, p: unknown) => fingerprint(p));
  ipcMain.handle('media:open', (_e, p: unknown) => openMedia(p));
  ipcMain.handle('media:read', (_e, handle: unknown, start: unknown, end: unknown) => readMedia(handle, start, end));
  ipcMain.handle('media:close', (_e, handle: unknown) => closeMedia(handle));
  ipcMain.handle('explorer:places', () => places());
  ipcMain.handle('explorer:list', (_e, folder: unknown, showAll: unknown) => listFolder(folder, showAll));
  ipcMain.on('explorer:remember', (_e, folder: unknown) => {
    const settings = store.get();
    if (settings.rememberRecent && typeof folder === 'string' && folder.length < 4096) store.set({ ...settings, explorerFolder: folder });
  });
  ipcMain.handle('cache:get', (_e, key: unknown) => cache.get(key));
  ipcMain.handle('cache:put', (_e, key: unknown, bytes: unknown) => cache.put(key, bytes));
  ipcMain.handle('cache:usage', () => cache.usage());
  ipcMain.handle('cache:clear', () => cache.clear());
  // For the whole-app tests: how many media files are open now.
  (globalThis as Record<string, unknown>).__pixelphantOpenFiles = openCount;
}

/** Whole-app tests can make autosave run every few seconds. Never in normal use. */
function testAutosaveSeconds(): number | null {
  const n = Number(process.env.PIXELPHANT_AUTOSAVE_SECONDS);
  return isTestWindow() && Number.isFinite(n) && n >= 1 && n <= 600 ? n : null;
}

async function gpuInfo(): Promise<GpuInfo> {
  const status = app.getGPUFeatureStatus() as unknown as Record<string, string>;
  let device: string | null = null;
  let driver: string | null = null;
  let vendorId: number | null = null;
  try {
    const info = (await app.getGPUInfo('complete')) as { gpuDevice?: { active?: boolean; vendorId?: number; deviceString?: string; driverVersion?: string }[] };
    const active = info.gpuDevice?.find((d) => d.active) ?? info.gpuDevice?.[0];
    device = active?.deviceString ?? null;
    driver = active?.driverVersion ?? null;
    vendorId = active?.vendorId ?? null;
  } catch {
    // Reported as unknown.
  }
  const vendor = vendorId === null ? null : vendorId === 0x1002 ? 'AMD' : vendorId === 0x10de ? 'NVIDIA' : vendorId === 0x8086 ? 'Intel' : 'other';
  return {
    device,
    vendor,
    driver,
    videoDecode: status.video_decode ?? 'unknown',
    videoEncode: status.video_encode ?? 'unknown',
    processors: os.cpus().length,
    processorName: os.cpus()[0]?.model.trim() ?? '',
  };
}

// One window per data folder. Test runs each have their own folder.
const onlyInstance = isTestWindow() || app.requestSingleInstanceLock();
if (!onlyInstance) {
  app.quit();
} else {
  registerAppScheme();

  app.whenReady().then(() => {
    store = new SettingsStore(dataDir());
    cache = new Cache(dataDir(), () => store.get().cacheLimitGb * 1024 ** 3);
    recovery = new RecoveryStore(dataDir());
    blockNetwork(rendererDir, devServer);
    serveApp(rendererDir);
    registerHandlers();
    mainWindow = createWindow();
    mainWindow.on('closed', () => {
      mainWindow = null;
    });
  });

  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  // A normal close: anything left of this run's recovery copies isn't needed (saving or
  // discarding removes them already). After the screens stop unexpectedly, they stay.
  app.on('window-all-closed', () => {
    if (!screensGone) recovery?.discardMine();
    app.quit();
  });
}
