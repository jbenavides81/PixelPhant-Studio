import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { MenuCommand, PixelPhantApi, SaveProjectRequest, SettingsChange } from '../shared/api';

// The only things the screens can ask the rest of the app to do.
const api: PixelPhantApi = {
  appInfo: () => ipcRenderer.invoke('app:info'),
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
};

contextBridge.exposeInMainWorld('pixelphant', api);
