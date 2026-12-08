import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { CliReport, MenuCommand, PixelPhantApi, SaveProjectRequest, SettingsChange } from '../shared/api';
import type { Project } from '../shared/project';

// The only things the screens can ask the rest of the app to do.
const api: PixelPhantApi = {
  appInfo: () => ipcRenderer.invoke('app:info'),
  gpuInfo: () => ipcRenderer.invoke('app:gpu'),
  openReleasesPage: () => ipcRenderer.invoke('app:open-releases'),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  changeSettings: (change: SettingsChange) => ipcRenderer.invoke('settings:change', change),
  openProjectDialog: () => ipcRenderer.invoke('project:open-dialog'),
  openProjectPath: (path: string) => ipcRenderer.invoke('project:open-path', path),
  saveProject: (request: SaveProjectRequest) => ipcRenderer.invoke('project:save', request),
  setUnsaved: (unsaved: boolean) => ipcRenderer.send('project:unsaved', unsaved === true),
  confirmDiscard: () => ipcRenderer.invoke('project:confirm-discard'),
  pathForFile: (file: File) => webUtils.getPathForFile(file),
  recentProjects: () => ipcRenderer.invoke('recent:list'),
  removeRecent: (path: string) => ipcRenderer.invoke('recent:remove', path),
  clearRecent: () => ipcRenderer.invoke('recent:clear'),
  onMenu: (listener: (command: MenuCommand) => void) => {
    const handler = (_event: unknown, command: MenuCommand) => listener(command);
    ipcRenderer.on('menu', handler);
    return () => {
      ipcRenderer.removeListener('menu', handler);
    };
  },
  writeRecovery: (id: string, projectPath: string | null, project: Project) => ipcRenderer.invoke('recovery:write', id, projectPath, project),
  discardRecovery: (id: string) => ipcRenderer.invoke('recovery:discard', id),
  listRecovery: () => ipcRenderer.invoke('recovery:list'),
  readRecovery: (id: string) => ipcRenderer.invoke('recovery:read', id),
  chooseMedia: () => ipcRenderer.invoke('media:choose'),
  chooseCaptions: () => ipcRenderer.invoke('captions:choose'),
  chooseReplacement: (missingName: string, startFolder: string) => ipcRenderer.invoke('media:choose-replacement', missingName, startFolder),
  fileFacts: (paths: string[]) => ipcRenderer.invoke('media:facts', paths),
  fingerprint: (path: string) => ipcRenderer.invoke('media:fingerprint', path),
  openMedia: (path: string) => ipcRenderer.invoke('media:open', path),
  readMedia: (handle: number, start: number, end: number) => ipcRenderer.invoke('media:read', handle, start, end),
  closeMedia: (handle: number) => ipcRenderer.invoke('media:close', handle),
  explorerPlaces: () => ipcRenderer.invoke('explorer:places'),
  explorerList: (folder: string, showAll: boolean) => ipcRenderer.invoke('explorer:list', folder, showAll),
  rememberExplorerFolder: (folder: string) => ipcRenderer.send('explorer:remember', folder),
  suggestExport: (projectPath: string | null, name: string, ext?: 'mp4' | 'webm') => ipcRenderer.invoke('export:suggest', projectPath, name, ext),
  retargetExport: (current: string, ext: 'mp4' | 'webm') => ipcRenderer.invoke('export:retarget', current, ext),
  chooseExport: (current: string, ext?: 'mp4' | 'webm') => ipcRenderer.invoke('export:choose', current, ext),
  beginExport: (target: string, mediaPaths: string[], captions?: string) => ipcRenderer.invoke('export:begin', target, mediaPaths, captions),
  writeExport: (job: number, position: number, bytes: Uint8Array) => ipcRenderer.invoke('export:write', job, position, bytes),
  finishExport: (job: number) => ipcRenderer.invoke('export:finish', job),
  cancelExport: (job: number) => ipcRenderer.invoke('export:cancel', job),
  showExport: (path: string) => ipcRenderer.invoke('export:show', path),
  saveCaptions: (projectPath: string | null, base: string, ext: 'srt' | 'vtt', text: string) => ipcRenderer.invoke('captions:save', projectPath, base, ext, text),
  speechModelReady: () => ipcRenderer.invoke('speech:model-ready'),
  cliJob: () => (new URLSearchParams(location.search).has('render') ? ipcRenderer.invoke('cli:job') : Promise.resolve(null)),
  cliReport: (report: CliReport) => ipcRenderer.send('cli:report', report),
  chooseBackupFolder: (folder?: string) => ipcRenderer.invoke('backups:choose-folder', folder),
  oneDriveFolder: () => ipcRenderer.invoke('backups:onedrive'),
  listBackups: (projectPath: string) => ipcRenderer.invoke('backups:list', projectPath),
  openBackup: (projectPath: string, backupPath: string) => ipcRenderer.invoke('backups:open', projectPath, backupPath),
  speechModelFiles: () => ipcRenderer.invoke('speech:model-files'),
  speechModelFile: (name: string) => ipcRenderer.invoke('speech:model-file', name),
  cacheGet: (key: string) => ipcRenderer.invoke('cache:get', key),
  cachePut: (key: string, bytes: Uint8Array) => ipcRenderer.invoke('cache:put', key, bytes),
  cacheUsage: () => ipcRenderer.invoke('cache:usage'),
  cacheClear: () => ipcRenderer.invoke('cache:clear'),
  copyPath: (key: string) => ipcRenderer.invoke('copy:path', key),
  copyBegin: (key: string) => ipcRenderer.invoke('copy:begin', key),
  copyWrite: (job: number, position: number, bytes: Uint8Array) => ipcRenderer.invoke('copy:write', job, position, bytes),
  copyFinish: (job: number) => ipcRenderer.invoke('copy:finish', job),
  copyCancel: (job: number) => ipcRenderer.invoke('copy:cancel', job),
};

contextBridge.exposeInMainWorld('pixelphant', api);
