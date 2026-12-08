import { isTrial } from './paths';
import { dataDir } from './paths';
import { app, BrowserWindow, dialog, ipcMain, nativeTheme, shell } from 'electron';
import { existsSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AppInfo, ExportSuggestion, GpuInfo, SaveCaptionsResult, SaveProjectRequest, SettingsChange } from '../shared/api';
import { MAX_CAPTION_BYTES } from '../shared/captionFiles';
import { RELEASES_URL } from '../shared/links';
import { captionFileFor, exportFileName, withCaptionExtension, withExtension } from '../shared/exportPlan';
import { writeSafely } from './fileWrite';
import { applyChange } from '../shared/settings';
import { presetFor } from '../shared/themes';
import { Cache } from './cache';
import { ExportFiles } from './exportFiles';
import { chooseCaptions, chooseMedia, chooseOne, closeMedia, closeMediaUnder, facts, fingerprint, listFolder, openCount, openMedia, places, readMedia } from './media';
import { buildMenu } from './menu';
import { runCli } from './cli';
import { cliWords } from '../shared/cli';
import { SPEECH_MODEL_FILES, speechModelFile, speechModelReady } from './models';
import { isBackupOf, listBackups, oneDriveFolder } from './backups';
import { APP_ORIGIN, blockNetwork, registerAppScheme, serveApp } from './network';
import { isTestWindow, placeAndShow } from './placement';
import { clearRecent, forgetRecent, openProjectDialog, openProjectPath, readProject, recentProjects, saveProject } from './projects';
import { RecoveryStore } from './recovery';
import { SettingsStore } from './settingsStore';

const here = import.meta.dirname;
const rendererDir = path.join(here, '../renderer');
const devServer = process.env.ELECTRON_RENDERER_URL;
const TITLE = isTrial ? 'PixelPhantΩ Studio (trial)' : 'PixelPhantΩ Studio';

let store: SettingsStore;
let cache: Cache;
let recovery: RecoveryStore;
let exportFiles: ExportFiles;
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

function askStopExport(win: BrowserWindow): Promise<boolean> {
  return dialog
    .showMessageBox(win, {
      type: 'warning',
      title: 'Export running',
      message: 'A video is still being exported.',
      detail: 'If you close now, the export stops and nothing is saved.',
      buttons: ['Stop the export and close', 'Keep exporting'],
      defaultId: 1,
      cancelId: 1,
      noLink: true,
    })
    .then(({ response }) => response === 0);
}

function askReplace(target: string): Promise<boolean> {
  const w = mainWindow;
  const options = {
    type: 'warning' as const,
    title: 'Replace the file?',
    message: `${path.basename(target)} already exists.`,
    detail: 'Replacing it deletes the file that is there now. To keep it, choose Cancel, then Change to pick another name.',
    buttons: ['Replace', 'Cancel'],
    defaultId: 1,
    cancelId: 1,
    noLink: true,
  };
  return (w ? dialog.showMessageBox(w, options) : dialog.showMessageBox(options)).then(({ response }) => response === 0);
}

/** Where an export goes unless the owner chooses: the export folder in the settings, else the project's folder, else Videos. */
/** The kind of file an export is: MP4, or WebM (stop 2h). */
const extensionArg = (ext: unknown): 'mp4' | 'webm' => (ext === 'webm' ? 'webm' : 'mp4');

function exportFolder(projectPath: unknown): string {
  const setting = store.get().exportFolder;
  return setting && existsSync(setting) ? setting : typeof projectPath === 'string' && path.isAbsolute(projectPath) && existsSync(path.dirname(projectPath)) ? path.dirname(projectPath) : app.getPath('videos');
}

/** Where an export goes, and whether it (and the caption file that would go next to it) is there already. */
const suggestion = (target: string): ExportSuggestion => ({ path: target, exists: existsSync(target), captionsExist: existsSync(captionFileFor(target)) });

function suggestExport(projectPath: unknown, name: unknown, ext?: unknown): ExportSuggestion {
  const target = path.join(exportFolder(projectPath), exportFileName(typeof name === 'string' ? name : 'Untitled project', extensionArg(ext)));
  exportFiles.approve(target, false);
  return suggestion(target);
}

/** Captions > Export captions (stop 3e): Windows' Save dialog, then the file written safely (a temporary file, then renamed). */
async function saveCaptions(win: BrowserWindow, projectPath: unknown, base: unknown, ext: unknown, text: unknown): Promise<SaveCaptionsResult> {
  if ((ext !== 'srt' && ext !== 'vtt') || typeof text !== 'string' || text.length > MAX_CAPTION_BYTES) return { ok: false, reason: 'failed', message: "The captions couldn't be exported." };
  const result = await dialog.showSaveDialog(win, {
    title: 'Export captions',
    defaultPath: path.join(exportFolder(projectPath), exportFileName(typeof base === 'string' ? base : 'Untitled project', ext)),
    filters: [ext === 'srt' ? { name: 'SRT captions', extensions: ['srt'] } : { name: 'WebVTT captions', extensions: ['vtt'] }],
  });
  if (result.canceled || !result.filePath) return { ok: false, reason: 'cancelled' };
  const target = withCaptionExtension(result.filePath, ext);
  if (existsSync(target)) {
    if (statSync(target).isDirectory()) return { ok: false, reason: 'failed', message: 'There is a folder with that name. Choose another name.' };
    // Windows' Save dialog asked about the name chosen; a name that gained ".srt" here wasn't asked about.
    if (target !== result.filePath && !(await askReplace(target))) return { ok: false, reason: 'cancelled' };
  }
  try {
    writeSafely(target, Buffer.from(text, 'utf8'));
  } catch {
    return { ok: false, reason: 'failed', message: `The captions couldn't be saved in ${path.dirname(target)}. Check you can save files there, and that the file isn't open in another program.` };
  }
  exportFiles.markFinished(target);
  return { ok: true, path: target };
}

async function chooseExport(win: BrowserWindow, current: unknown, ext?: unknown): Promise<ExportSuggestion | null> {
  const extension = extensionArg(ext);
  const result = await dialog.showSaveDialog(win, {
    title: 'Export the video',
    defaultPath: typeof current === 'string' && path.isAbsolute(current) ? current : undefined,
    filters: [extension === 'webm' ? { name: 'WebM video', extensions: ['webm'] } : { name: 'MP4 video', extensions: ['mp4'] }],
  });
  if (result.canceled || !result.filePath) return null;
  const target = withExtension(result.filePath, extension);
  // Windows' Save dialog itself asks before choosing a file that exists: Microsoft's docs for
  // FOS_OVERWRITEPROMPT call it "a default value for the Save dialog" (the manual test checks it
  // too). A name that gained ".mp4" here wasn't asked about, so the app asks before replacing it.
  exportFiles.approve(target, target === result.filePath);
  return suggestion(target);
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
    if (exportFiles.running > 0) {
      event.preventDefault();
      void askStopExport(win).then((stop) => {
        if (!stop) return;
        exportFiles.cancelAll();
        win.close();
      });
      return;
    }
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
  // The window starting over while the app keeps running (trial mode's development server can
  // reload it): the project that was open is gone from the screen, so its recovery copy is handed
  // back, to be offered on Start (docs/Plan_ReloadRecovery.md).
  let loaded = false;
  win.webContents.on('did-start-navigation', (details) => {
    if (!details.isMainFrame || details.isSameDocument) return;
    if (loaded) {
      unsaved = false;
      recovery.releaseMine();
    }
    loaded = true;
  });
  win.webContents.on('render-process-gone', () => {
    screensGone = true;
    // An export can't finish without the screens: its partial file goes.
    exportFiles.cancelAll();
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
  ipcMain.handle('app:info', (): AppInfo => ({ version: app.getVersion(), trial: isTrial, settingsNotice: store.notice, autosaveSeconds: testAutosaveSeconds(), exportSoftware: testExportSoftware() }));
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
  // The releases page, in the web browser (stop 4e). A fixed address: nothing from the screens is opened.
  ipcMain.handle('app:open-releases', () => shell.openExternal(RELEASES_URL));
  ipcMain.handle('media:choose', () => chooseMedia(win()));
  ipcMain.handle('captions:choose', () => chooseCaptions(win()));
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
  ipcMain.handle('export:suggest', (_e, projectPath: unknown, name: unknown, ext: unknown) => suggestExport(projectPath, name, ext));
  ipcMain.handle('export:choose', (_e, current: unknown, ext: unknown) => chooseExport(win(), current, ext));
  // Another format: the same chosen name with its extension (it asks before replacing a file of that name).
  ipcMain.handle('export:retarget', (_e, current: unknown, ext: unknown): ExportSuggestion | null => {
    if (typeof current !== 'string' || !path.isAbsolute(current) || !exportFiles.isApproved(current)) return null;
    const target = withExtension(current, extensionArg(ext));
    exportFiles.approve(target, false);
    return suggestion(target);
  });
  ipcMain.handle('export:begin', (_e, target: unknown, mediaPaths: unknown, captions: unknown) => exportFiles.begin(target, mediaPaths, captions));
  ipcMain.handle('backups:choose-folder', async (_e, folder: unknown) => {
    let chosen = typeof folder === 'string' && folder === oneDriveFolder() ? folder : null;
    if (!chosen) {
      const r = await dialog.showOpenDialog(win(), { title: 'Choose a folder for backups', properties: ['openDirectory', 'createDirectory'], defaultPath: store.get().backupFolder || oneDriveFolder() || undefined });
      if (r.canceled || r.filePaths.length === 0) return store.get();
      chosen = r.filePaths[0];
    }
    return store.set({ ...store.get(), backupFolder: chosen, backupsOn: true });
  });
  ipcMain.handle('backups:onedrive', () => oneDriveFolder());
  ipcMain.handle('backups:list', (_e, projectPath: unknown) => (typeof projectPath === 'string' && path.isAbsolute(projectPath) ? listBackups(store.get(), projectPath) : { ok: false, message: 'Save the project first: backups are kept for saved projects.' }));
  ipcMain.handle('backups:open', async (_e, projectPath: unknown, backupPath: unknown) => {
    if (typeof projectPath !== 'string' || typeof backupPath !== 'string' || !isBackupOf(store.get(), projectPath, backupPath)) return { ok: false, message: "That backup couldn't be opened." };
    const r = await readProject(backupPath);
    return r.ok ? { ok: true, project: r.project, base: backupPath } : { ok: false, message: r.reason === 'cancelled' ? "That backup couldn't be opened." : r.message };
  });
  ipcMain.handle('speech:model-ready', () => speechModelReady());
  ipcMain.handle('speech:model-files', () => [...SPEECH_MODEL_FILES]);
  ipcMain.handle('speech:model-file', (_e, name: unknown) => speechModelFile(name));
  ipcMain.handle('captions:save', (_e, projectPath: unknown, base: unknown, ext: unknown, text: unknown) => saveCaptions(win(), projectPath, base, ext, text));
  ipcMain.handle('export:write', (_e, job: unknown, position: unknown, bytes: unknown) => exportFiles.write(job, position, bytes));
  ipcMain.handle('export:finish', (_e, job: unknown) => exportFiles.finish(job));
  ipcMain.handle('export:cancel', (_e, job: unknown) => exportFiles.cancel(job));
  ipcMain.handle('export:show', (_e, p: unknown) => {
    if (exportFiles.isFinished(p) && existsSync(p)) shell.showItemInFolder(p);
  });
  ipcMain.handle('cache:get', (_e, key: unknown) => cache.get(key));
  ipcMain.handle('cache:put', (_e, key: unknown, bytes: unknown) => cache.put(key, bytes));
  ipcMain.handle('cache:usage', () => cache.usage());
  ipcMain.handle('cache:clear', async () => {
    // Preview copies the window has open are let go of first, so Windows lets them be deleted.
    await closeMediaUnder(cache.dir);
    cache.clear();
  });
  ipcMain.handle('copy:path', (_e, key: unknown) => cache.copyPath(key));
  ipcMain.handle('copy:begin', (_e, key: unknown) => cache.copyBegin(key));
  ipcMain.handle('copy:write', (_e, job: unknown, position: unknown, bytes: unknown) => cache.copyWrite(job, position, bytes));
  ipcMain.handle('copy:finish', (_e, job: unknown) => cache.copyFinish(job));
  ipcMain.handle('copy:cancel', (_e, job: unknown) => cache.copyCancel(job));
  // For the whole-app tests: how many media files are open now.
  (globalThis as Record<string, unknown>).__pixelphantOpenFiles = openCount;
}

/** Whole-app tests can make autosave run every few seconds. Never in normal use. */
function testAutosaveSeconds(): number | null {
  const n = Number(process.env.PIXELPHANT_AUTOSAVE_SECONDS);
  return isTestWindow() && Number.isFinite(n) && n >= 1 && n <= 600 ? n : null;
}

/** Whole-app tests can make exports use the processor instead of the graphics card (Phase 0 plan, section 13). */
function testExportSoftware(): boolean {
  return isTestWindow() && process.env.PIXELPHANT_EXPORT_SOFTWARE === '1';
}

async function gpuInfo(): Promise<GpuInfo> {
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
  // Read only after the full GPU info is in: until the graphics process has started, Chromium
  // reports video as "disabled_software" (Electron's docs: the feature status is only usable once
  // GPU info has been collected).
  const status = app.getGPUFeatureStatus() as unknown as Record<string, string>;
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

// Started from the command line (pixelphant --render ...): render and exit, without the window.
const words = cliWords(process.argv, process.defaultApp === true);

// Otherwise one window per data folder. Test runs each have their own folder.
const onlyInstance = words !== null || isTestWindow() || app.requestSingleInstanceLock();
if (words !== null) {
  runCli(words, rendererDir, devServer);
} else if (!onlyInstance) {
  app.quit();
} else {
  registerAppScheme();

  app.whenReady().then(() => {
    store = new SettingsStore(dataDir());
    cache = new Cache(dataDir(), () => store.get().cacheLimitGb * 1024 ** 3);
    recovery = new RecoveryStore(dataDir());
    exportFiles = new ExportFiles(askReplace);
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
    exportFiles?.cancelAll();
    if (!screensGone) recovery?.discardMine();
    app.quit();
  });
}
