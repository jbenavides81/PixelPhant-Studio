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
        { label: '&Save project', accelerator: 'CmdOrCtrl+S', click: send('save-project') },
        { label: 'Save project &as…', accelerator: 'CmdOrCtrl+Shift+S', click: send('save-project-as') },
        { label: '&Close project', accelerator: 'CmdOrCtrl+W', click: send('close-project') },
        { type: 'separator' },
        { label: '&Import media…', accelerator: 'CmdOrCtrl+I', click: send('import-media') },
        { type: 'separator' },
        { label: 'Se&ttings', click: send('show-settings') },
        { type: 'separator' },
        { label: 'E&xit', role: 'quit' },
      ],
    },
    {
      label: '&Edit',
      submenu: [
        { label: '&Copy', role: 'copy' },
        { label: '&Paste', role: 'paste' },
        { label: 'Select &all', role: 'selectAll' },
      ],
    },
    {
      label: '&Help',
      submenu: [{ label: '&About PixelPhantΩ Studio', click: send('show-about') }],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}
