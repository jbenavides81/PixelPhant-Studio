// The bridge between the screens and the rest of the app (src/preload/index.ts). The screens
// can ask for these things and nothing else.
import type { ExplorerListing, ExplorerPlace, FileFacts, OpenMediaResult } from './media';
import type { ExportFormat, ExportPresetId } from './exportPlan';
import type { Project } from './project';
import type { Settings, SettingsChange } from './settings';

export type { SettingsChange };

export interface AppInfo {
  version: string;
  trial: boolean;
  /** Set when settings.json couldn't be used as it was. */
  settingsNotice: string | null;
  /** Whole-app tests only: autosave every this many seconds instead of the setting. */
  autosaveSeconds: number | null;
  /** Whole-app tests only: exports use the processor, not the graphics card. */
  exportSoftware: boolean;
}

/** Where an export will go, and whether a file is there already. */
export interface ExportSuggestion {
  path: string;
  exists: boolean;
  /** Whether the caption file that would go next to it (`<name>.srt`, stop 3e) is there already. */
  captionsExist: boolean;
}

export type ExportBeginResult = { ok: true; job: number } | { ok: false; reason: 'cancelled' } | { ok: false; reason: 'failed'; message: string };
/** `captions`: the caption file written next to the video (stop 3e), or why it couldn't be. */
export type ExportFinishResult = { ok: true; path: string; bytes: number; captions?: { ok: true; path: string } | { ok: false; message: string } } | { ok: false; message: string };
/** Captions > Export captions (stop 3e). */
export type SaveCaptionsResult = { ok: true; path: string } | { ok: false; reason: 'cancelled' } | { ok: false; reason: 'failed'; message: string };

/** What Electron reports about the graphics card (About, and the AMD checks). */
export interface GpuInfo {
  /** The card in use, e.g. "AMD Radeon RX 7900 XTX", or null if it couldn't be told. */
  device: string | null;
  vendor: 'AMD' | 'NVIDIA' | 'Intel' | 'other' | null;
  driver: string | null;
  /** Chromium's own status for hardware video decoding and encoding ("enabled" means on the card). */
  videoDecode: string;
  videoEncode: string;
  /** Logical processors (the Ryzen 9 5900X has 24). */
  processors: number;
  processorName: string;
}

export interface RecentProject {
  path: string;
  name: string;
  folder: string;
  exists: boolean;
}

export type OpenProjectResult =
  | { ok: true; path: string; project: Project }
  | { ok: false; reason: 'cancelled' }
  | { ok: false; reason: 'not-found' | 'unreadable' | 'too-large' | 'not-project'; path: string; message: string; detail: string[] };

/** What the hidden window renders, from the command line (stop 4b): the project (its media found), where the video goes, and the choices. */
export interface CliJob {
  project: Project;
  projectPath: string;
  target: string;
  preset: ExportPresetId;
  format: ExportFormat;
  /** Caption track ids: burned in, and written as an .srt next to the video. */
  burnCaptions: string | null;
  captionFile: string | null;
  /** Whole-app tests only: the processor, not the graphics card. */
  software: boolean;
}

/** What the hidden window tells the command line as it renders. */
export type CliReport =
  | { type: 'start'; line: string }
  | { type: 'progress'; frame: number; total: number; left: string | null }
  | { type: 'done'; ok: true; path: string; bytes: number; captions?: { ok: true; path: string } | { ok: false; message: string } }
  | { type: 'done'; ok: false; code: number; message: string };

/** A backup made after saving (stop 4a): its path, or null when nothing had changed since the last one; or why it couldn't be made. */
export type BackupResult = { ok: true; made: string | null } | { ok: false; message: string };

/** `backup`: what happened to the backup, when backups are on. */
export type SaveProjectResult = { ok: true; path: string; project: Project; backup?: BackupResult } | { ok: false; reason: 'cancelled' } | { ok: false; reason: 'failed'; message: string };

/** One backup of a project: where it is, when it was saved (ISO time), and how many clips it has (null if it couldn't be read). */
export interface BackupItem {
  path: string;
  savedAt: string;
  clips: number | null;
}
export type BackupList = { ok: true; folder: string; items: BackupItem[] } | { ok: false; message: string };
/** A backup opened as a copy: `project` with its media paths as they were; `base` is where it was read from, for finding moved media. */
export type OpenBackupResult = { ok: true; project: Project; base: string } | { ok: false; message: string };

export interface SaveProjectRequest {
  project: Project;
  /** Where it was opened from or last saved. Null: ask where to save. */
  path: string | null;
  /** Where Save as starts, when `path` is null (a backup opened as a copy, stop 4a). */
  suggest?: string;
  /** Always ask where to save (Save as). */
  saveAs: boolean;
}

/** A recovery copy left by a crash or forced close, shown on Start and when the app opens. */
export type RecoveryItem =
  | { id: string; ok: true; name: string; projectPath: string | null; savedAt: string; clips: number; media: number }
  | { id: string; ok: false; message: string; savedAt: string };

export type ReadRecoveryResult = { ok: true; projectPath: string | null; project: Project } | { ok: false; message: string };

export type MenuCommand =
  | 'new-project'
  | 'open-project'
  | 'save-project'
  | 'save-project-as'
  | 'close-project'
  | 'import-media'
  | 'import-captions'
  | 'export'
  | 'export-captions'
  | 'add-caption'
  | 'captions-from-speech'
  | 'open-backup'
  | 'show-settings'
  | 'show-about'
  | 'undo'
  | 'redo'
  | 'show-shortcuts';

export interface PixelPhantApi {
  appInfo(): Promise<AppInfo>;
  gpuInfo(): Promise<GpuInfo>;
  /** Opens the releases page in the web browser (stop 4e). Only that one address: the screens can't open any other. */
  openReleasesPage(): Promise<void>;
  getSettings(): Promise<Settings>;
  changeSettings(change: SettingsChange): Promise<Settings>;
  openProjectDialog(): Promise<OpenProjectResult>;
  openProjectPath(path: string): Promise<OpenProjectResult>;
  saveProject(request: SaveProjectRequest): Promise<SaveProjectResult>;
  /** Tells the window whether closing it should ask about unsaved changes. */
  setUnsaved(unsaved: boolean): void;
  /** Asks before discarding unsaved changes. True: go ahead. */
  confirmDiscard(): Promise<boolean>;
  pathForFile(file: File): string;
  recentProjects(): Promise<RecentProject[]>;
  removeRecent(path: string): Promise<RecentProject[]>;
  clearRecent(): Promise<RecentProject[]>;
  onMenu(listener: (command: MenuCommand) => void): () => void;

  // ---- autosave and recovery (the Custodian) ----
  /** Writes the recovery copy for an open project. False: it couldn't be written. */
  writeRecovery(id: string, projectPath: string | null, project: Project): Promise<boolean>;
  /** Removes a recovery copy (after saving, or when the changes are discarded). */
  discardRecovery(id: string): Promise<RecoveryItem[]>;
  /** Recovery copies left from before this launch, newest first. */
  listRecovery(): Promise<RecoveryItem[]>;
  readRecovery(id: string): Promise<ReadRecoveryResult>;

  // ---- media files (read only) ----
  /** File > Import: the media files chosen, or none. */
  chooseMedia(): Promise<string[]>;
  /** Captions > Import captions (stop 3d): the `.srt` or `.vtt` file chosen, or null. */
  chooseCaptions(): Promise<string | null>;
  /** Find file: one replacement for a missing file. */
  chooseReplacement(missingName: string, startFolder: string): Promise<string | null>;
  fileFacts(paths: string[]): Promise<FileFacts[]>;
  fingerprint(path: string): Promise<string | null>;
  openMedia(path: string): Promise<OpenMediaResult>;
  readMedia(handle: number, start: number, end: number): Promise<Uint8Array>;
  closeMedia(handle: number): Promise<void>;

  // ---- the Explorer tab ----
  explorerPlaces(): Promise<ExplorerPlace[]>;
  explorerList(folder: string, showAll: boolean): Promise<ExplorerListing>;
  rememberExplorerFolder(folder: string): void;

  // ---- export (Resonance) ----
  /** The default place for an export: `<project name>.mp4` in the export folder. */
  suggestExport(projectPath: string | null, name: string, ext?: 'mp4' | 'webm'): Promise<ExportSuggestion>;
  /** The chosen export path with another format's extension (stop 2h). Null if that path wasn't chosen. */
  retargetExport(current: string, ext: 'mp4' | 'webm'): Promise<ExportSuggestion | null>;
  /** Change…: Windows' Save dialog. Null: cancelled. */
  chooseExport(current: string, ext?: 'mp4' | 'webm'): Promise<ExportSuggestion | null>;
  /**
   * Starts writing `<target>.partial`, asking first if `target` exists. Never a file the project uses.
   * `captions` (stop 3e): an SRT file's text, written as `<name>.srt.partial` next to it (asking first if that's there).
   */
  beginExport(target: string, mediaPaths: string[], captions?: string): Promise<ExportBeginResult>;
  writeExport(job: number, position: number, bytes: Uint8Array): Promise<void>;
  /** Renames the partial file to the target. */
  finishExport(job: number): Promise<ExportFinishResult>;
  /** Deletes the partial file. */
  cancelExport(job: number): Promise<void>;
  /** Shows a finished export in File Explorer. */
  showExport(path: string): Promise<void>;
  /**
   * Captions > Export captions (stop 3e): Windows' Save dialog, starting at `<base>.srt` (or .vtt) in the
   * export folder, then the caption file's text written there safely.
   */
  saveCaptions(projectPath: string | null, base: string, ext: 'srt' | 'vtt', text: string): Promise<SaveCaptionsResult>;
  /** Chooses the backup folder (stop 4a) with Windows' folder picker, or uses `folder` (OneDrive's, when suggested); the settings after. */
  chooseBackupFolder(folder?: string): Promise<Settings>;
  /** OneDrive's folder, when Windows says there is one. */
  oneDriveFolder(): Promise<string | null>;
  /** The open project's backups, newest first. */
  listBackups(projectPath: string): Promise<BackupList>;
  /** Reads one of the project's backups, to open as a copy. */
  openBackup(projectPath: string, backupPath: string): Promise<OpenBackupResult>;
  /** The render job, in the command line's hidden window (stop 4b); null in the app's own window. */
  cliJob(): Promise<CliJob | null>;
  /** Tells the command line how the render is going. */
  cliReport(report: CliReport): void;
  /** Whether the speech-to-text model (stop 3f) is with the app. */
  speechModelReady(): Promise<boolean>;
  /** The names of the speech model's files. */
  speechModelFiles(): Promise<string[]>;
  /** One of the speech model's files, read from the app's own folder; null if it can't be read. */
  speechModelFile(name: string): Promise<ArrayBuffer | null>;

  // ---- the cache: thumbnails and waveforms ----
  cacheGet(key: string): Promise<Uint8Array | null>;
  cachePut(key: string, bytes: Uint8Array): Promise<boolean>;
  cacheUsage(): Promise<{ bytes: number; items: number }>;
  cacheClear(): Promise<void>;
  // ---- preview copies in the cache (stop 2g) ----
  /** Where a finished preview copy is, or null. */
  copyPath(key: string): Promise<string | null>;
  copyBegin(key: string): Promise<number | null>;
  copyWrite(job: number, position: number, bytes: Uint8Array): Promise<boolean>;
  copyFinish(job: number): Promise<string | null>;
  copyCancel(job: number): Promise<void>;
}
