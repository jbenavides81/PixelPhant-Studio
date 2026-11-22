import { isTrial } from './paths';
import { dataDir } from './paths';
import { app, BrowserWindow, dialog, ipcMain, nativeTheme } from 'electron';
import { existsSync } from 'node:fs';
import path from 'node:path';
import type { AppInfo, SaveProjectRequest, SettingsChange } from '../shared/api';
import { applyChange } from '../shared/settings';
import { presetFor } from '../shared/themes';
import { buildMenu } from './menu';
import { APP_ORIGIN, blockNetwork, registerAppScheme, serveApp } from './network';
import { isTestWindow, placeAndShow } from './placement';
import { clearRecent, forgetRecent, openProjectDialog, openProjectPath, recentProjects, saveProject } from './projects';
import { SettingsStore } from './settingsStore';

const here = import.meta.dirname;
const rendererDir = path.join(here, '../renderer');
const devServer = process.env.ELECTRON_RENDERER_URL;
const TITLE = isTrial ? 'PixelPhantΩ Studio (trial)' : 'PixelPhantΩ Studio';

let store: SettingsStore;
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
  ipcMain.handle('app:info', (): AppInfo => ({ version: app.getVersion(), trial: isTrial, settingsNotice: store.notice }));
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
  ipcMain.handle('recent:list', () => recentProjects(store));
  ipcMain.handle('recent:remove', (_e, filePath: string) => forgetRecent(store, filePath));
  ipcMain.handle('recent:clear', () => clearRecent(store));
}

// One window per data folder. Test runs each have their own folder.
const onlyInstance = isTestWindow() || app.requestSingleInstanceLock();
if (!onlyInstance) {
  app.quit();
} else {
  registerAppScheme();

  app.whenReady().then(() => {
    store = new SettingsStore(dataDir());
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

  app.on('window-all-closed', () => app.quit());
}
