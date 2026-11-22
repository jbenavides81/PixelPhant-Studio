// Draws PixelPhantΩ Studio's app icon and its contact sheet, using Electron itself (no extra
// packages). Run with: npm run icons
//
// - build/icon.png: 512 px, for the window and electron-builder.
// - build/icon.ico: every size Windows uses. From 32 px up it's the full mask; at 16-24 px the
//   small version with one thicker slit (Phase 0 plan, section 9).
// - docs/icon-sheet.png: the app icon at every size, and the in-app logo in each theme's accent
//   and text colours, on each theme's background and on Windows' light and dark taskbars.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ROOT = path.resolve(__dirname, '..');
// The app icon's own colours: Megalopolis' black and cyan (not a theme; it's the program file's picture).
const ICON_BG = '#05090B';
const ICON_FG = '#1FC8D8';

app.whenReady().then(async () => {
  try {
    const { PATHS } = await import(pathToFileURL(path.join(ROOT, 'src/renderer/src/components/iconPaths.ts')).href);
    const { PRESETS } = await import(pathToFileURL(path.join(ROOT, 'src/shared/themes.ts')).href);
    const win = new BrowserWindow({ show: false, webPreferences: { offscreen: true } });
    await win.loadURL('data:text/html,<html><body></body></html>');
    const run = (fn, ...args) => win.webContents.executeJavaScript(`(${fn.toString()})(...${JSON.stringify(args)})`);

    // Runs in the page: draws one icon onto a canvas and returns a PNG data URL.
    const drawIcon = (paths, small, size, bg, fg) => {
      const c = document.createElement('canvas');
      c.width = c.height = size;
      const g = c.getContext('2d');
      if (bg) {
        g.fillStyle = bg;
        g.beginPath();
        g.roundRect(0, 0, size, size, size * (small ? 0.12 : 0.18));
        g.fill();
      }
      g.save();
      g.scale(size / 64, size / 64);
      if (bg) {
        g.translate(32, 32);
        g.scale(small ? 0.98 : 0.86, small ? 0.98 : 0.86);
        g.translate(-32, -32);
      }
      g.strokeStyle = fg;
      g.fillStyle = fg;
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.lineWidth = small ? 5 : 3.5;
      for (const s of paths) {
        const p = new Path2D(s.d);
        if (s.fill) g.fill(p);
        else g.stroke(p);
      }
      g.restore();
      return c.toDataURL('image/png');
    };
    const icon = async (size, bg = ICON_BG, fg = ICON_FG) => {
      const small = size < 32;
      const url = await run(drawIcon, small ? PATHS.logoSmall : PATHS.logo, small, size, bg, fg);
      return Buffer.from(url.split(',')[1], 'base64');
    };

    fs.mkdirSync(path.join(ROOT, 'build'), { recursive: true });
    fs.writeFileSync(path.join(ROOT, 'build/icon.png'), await icon(512));

    // A Windows .ico holding PNG images (supported since Windows Vista).
    const sizes = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256];
    const images = [];
    for (const size of sizes) images.push({ size, png: await icon(size) });
    const header = Buffer.alloc(6 + 16 * images.length);
    header.writeUInt16LE(0, 0);
    header.writeUInt16LE(1, 2);
    header.writeUInt16LE(images.length, 4);
    let offset = header.length;
    images.forEach(({ size, png }, i) => {
      const at = 6 + 16 * i;
      header.writeUInt8(size >= 256 ? 0 : size, at);
      header.writeUInt8(size >= 256 ? 0 : size, at + 1);
      header.writeUInt16LE(1, at + 4);
      header.writeUInt16LE(32, at + 6);
      header.writeUInt32LE(png.length, at + 8);
      header.writeUInt32LE(offset, at + 12);
      offset += png.length;
    });
    fs.writeFileSync(path.join(ROOT, 'build/icon.ico'), Buffer.concat([header, ...images.map((i) => i.png)]));

    // The contact sheet: drawn in the page from the PNGs above plus the in-app logo per theme.
    const rows = [
      ...PRESETS.map((p) => ({ name: p.name, bg: p.tokens.bg, text: p.tokens.text, accent: p.tokens.accent })),
      { name: 'Windows taskbar, dark', bg: '#202020', text: '#FFFFFF', accent: ICON_FG },
      { name: 'Windows taskbar, light', bg: '#F3F3F3', text: '#1B1B1B', accent: ICON_FG },
    ];
    const appIcons = {};
    for (const s of [16, 24, 32, 48, 64, 128]) appIcons[s] = 'data:image/png;base64,' + (await icon(s)).toString('base64');
    const sheet = await run(
      async (rows, appIcons, logo, logoSmall) => {
        const ROW = 150;
        const c = document.createElement('canvas');
        c.width = 1180;
        c.height = ROW * rows.length;
        const g = c.getContext('2d');
        const load = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = src; });
        const line = (paths, size, colour, x, y) => {
          g.save();
          g.translate(x, y);
          g.scale(size / 64, size / 64);
          g.strokeStyle = g.fillStyle = colour;
          g.lineWidth = size < 32 ? 5 : 3.5;
          g.lineCap = g.lineJoin = 'round';
          for (const s of paths) { const p = new Path2D(s.d); if (s.fill) g.fill(p); else g.stroke(p); }
          g.restore();
        };
        for (const [r, row] of rows.entries()) {
          const top = r * ROW;
          g.fillStyle = row.bg;
          g.fillRect(0, top, c.width, ROW);
          g.fillStyle = row.text;
          g.font = '15px Segoe UI';
          g.fillText(row.name, 16, top + ROW / 2 + 5);
          let x = 200;
          for (const s of [16, 24, 32, 48, 64, 128]) {
            g.drawImage(await load(appIcons[s]), x, top + (ROW - s) / 2, s, s);
            x += s + 20;
          }
          x += 30;
          for (const [size, colour] of [[16, row.text], [24, row.text], [48, row.accent], [48, row.text]]) {
            line(size < 32 ? logoSmall : logo, size, colour, x, top + (ROW - size) / 2);
            x += size + 24;
          }
        }
        return c.toDataURL('image/png');
      },
      rows,
      appIcons,
      PATHS.logo,
      PATHS.logoSmall,
    );
    fs.mkdirSync(path.join(ROOT, 'docs'), { recursive: true });
    fs.writeFileSync(path.join(ROOT, 'docs/icon-sheet.png'), Buffer.from(sheet.split(',')[1], 'base64'));
    console.log('Wrote build/icon.png, build/icon.ico and docs/icon-sheet.png');
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  }
  app.quit();
});
