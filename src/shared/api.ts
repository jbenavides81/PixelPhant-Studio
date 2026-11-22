// The bridge between the screens and the rest of the app (src/preload/index.ts). The screens
// can ask for these things and nothing else.
import type { Project } from './project';
import type { Settings, SettingsChange } from './settings';

export type { SettingsChange };

export interface AppInfo {
  version: string;
  trial: boolean;
  /** Set when settings.json couldn't be used as it was. */
  settingsNotice: string | null;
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

export type SaveProjectResult =
  | { ok: true; path: string }
  | { ok: false; reason: 'cancelled' }
  | { ok: false; reason: 'failed'; message: string };

export interface SaveProjectRequest {
  project: Project;
  /** Where it was opened from or last saved. Null: ask where to save. */
  path: string | null;
  /** Always ask where to save (Save as). */
  saveAs: boolean;
}

export type MenuCommand = 'new-project' | 'open-project' | 'save-project' | 'save-project-as' | 'close-project' | 'show-settings' | 'show-about';

export interface PixelPhantApi {
  appInfo(): Promise<AppInfo>;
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
}
