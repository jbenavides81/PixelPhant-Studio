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
        { label: '&Export…', accelerator: 'CmdOrCtrl+E', click: send('export') },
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
      // Every way to add captions in one place (docs/Plan_PreviewCopyFixes.md).
      label: '&Captions',
      submenu: [
        // The timeline handles Ctrl+Shift+K itself, so in a text box it stays the text box's. Shown here, not registered.
        { label: '&Add a caption', accelerator: 'CmdOrCtrl+Shift+K', registerAccelerator: false, click: send('add-caption') },
        { label: '&Import captions…', accelerator: 'CmdOrCtrl+Shift+I', click: send('import-captions') },
        { label: '&Make captions from speech…', click: send('captions-from-speech') },
        { type: 'separator' },
        { label: '&Export captions…', accelerator: 'CmdOrCtrl+Shift+E', click: send('export-captions') },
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
