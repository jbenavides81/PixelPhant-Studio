import { Menu, type BrowserWindow, type MenuItemConstructorOptions } from 'electron';
import type { MenuCommand } from '../shared/api';

export function buildMenu(win: BrowserWindow): void {
  const send = (command: MenuCommand) => () => win.webContents.send('menu', command);
  const template: MenuItemConstructorOptions[] = [
    {
      label: '&File',
      submenu: [
        { label: '&New project', accelerator: 'CmdOrCtrl+N', click: send('new-project') },
        { label: '&Open project…', accelerator: 'CmdOrCtrl+O', click: send('open-project') },
        { label: 'Open a &backup…', click: send('open-backup') },
        { label: '&Save project', accelerator: 'CmdOrCtrl+S', click: send('save-project') },
        { label: 'Save project &as…', accelerator: 'CmdOrCtrl+Shift+S', click: send('save-project-as') },
        { label: '&Close project', accelerator: 'CmdOrCtrl+W', click: send('close-project') },
        { type: 'separator' },
        { label: '&Import media…', accelerator: 'CmdOrCtrl+I', click: send('import-media') },
        { label: 'Import ca&ptions…', accelerator: 'CmdOrCtrl+Shift+I', click: send('import-captions') },
        { label: '&Export…', accelerator: 'CmdOrCtrl+E', click: send('export') },
        { label: 'Expo&rt captions…', accelerator: 'CmdOrCtrl+Shift+E', click: send('export-captions') },
        { type: 'separator' },
        { label: 'Se&ttings', click: send('show-settings') },
        { type: 'separator' },
        { label: 'E&xit', role: 'quit' },
      ],
    },
    {
      label: '&Edit',
      submenu: [
        // Undo, redo and select all are handled by the window, so that in a text box they act on
        // the text, and elsewhere on the timeline. The shortcuts are shown here, not registered.
        { label: '&Undo', accelerator: 'CmdOrCtrl+Z', registerAccelerator: false, click: send('undo') },
        { label: '&Redo', accelerator: 'CmdOrCtrl+Y', registerAccelerator: false, click: send('redo') },
        { type: 'separator' },
        { label: 'Cu&t', role: 'cut' },
        { label: '&Copy', role: 'copy' },
        { label: '&Paste', role: 'paste' },
      ],
    },
    {
      label: '&Help',
      submenu: [
        { label: '&Keyboard shortcuts', accelerator: 'F1', click: send('show-shortcuts') },
        { label: '&About PixelPhantΩ Studio', click: send('show-about') },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}
