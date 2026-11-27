// Reads an exported video back with Mediabunny, inside Electron (as scripts/make-fixtures.cjs
// does), and prints what it found as JSON: length, frame count, size, frame rate, codecs, each
// frame's number (the 14 blocks the test media draws) and brightness, and the sound's loudness
// in each hundredth of a second, on the left and on the right. Run by tests/e2e/readBack.ts: electron tests/e2e/read-back.cjs <file>
const { app, BrowserWindow, protocol } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '../..');
const FILE = process.argv[process.argv.length - 1];
const QUICK = process.env.READBACK_QUICK === '1';
// Points to read the colour of in every frame, as fractions of the width and height: "0.25,0.5;0.75,0.5".
const POINTS = (process.env.READBACK_POINTS || '').split(';').filter(Boolean).map((p) => p.split(',').map(Number));
// Find where the bright pixels are in every frame (titles, stop 2e): their bounding box, as fractions.
const BOX = process.env.READBACK_BOX === '1';

protocol.registerSchemesAsPrivileged([{ scheme: 'readback', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

const PAGE = String.raw`
import * as MB from 'readback://x/mediabunny.mjs';
const BITS = 14;
window.readBack = async (quick, points, box) => {
  const input = new MB.Input({ source: new MB.UrlSource('readback://x/file'), formats: MB.ALL_FORMATS });
  const duration = await input.computeDuration();
  const v = await input.getPrimaryVideoTrack();
  const a = await input.getPrimaryAudioTrack();
  const out = { duration, video: null, audio: null };
  if (v) {
    const w = v.displayWidth, h = v.displayHeight;
    const ctx = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
    const s = Math.floor(w / BITS);
    const ids = [], light = [], times = [], colours = [], boxes = [];
    // Quick: only the facts, without decoding every frame (for long files).
    const stats = await v.computePacketStats();
    if (quick) { out.video = { width: w, height: h, codec: await v.getCodecParameterString(), frames: stats.packetCount, rate: stats.averagePacketRate, ids: [], light: [], times: [] }; }
    else for await (const f of new MB.VideoSampleSink(v).samples()) {
      f.draw(ctx, 0, 0, w, h);
      let id = 0;
      for (let b = 0; b < BITS; b++) if (ctx.getImageData(b * s + s / 2, s / 2, 1, 1).data[0] > 128) id |= 1 << b;
      // Brightness: the average of a grid of points below the blocks, 0 to 255.
      let sum = 0, n = 0;
      for (let y = 0.3; y < 0.95; y += 0.1) for (let x = 0.05; x < 1; x += 0.1) { const d = ctx.getImageData(Math.floor(x * w), Math.floor(y * h), 1, 1).data; sum += (d[0] + d[1] + d[2]) / 3; n++; }
      ids.push(id); light.push(Math.round(sum / n)); times.push(+f.timestamp.toFixed(6));
      if (box) {
        // Every other pixel, below the frame-number blocks: the box around those brighter than 128.
        const d = ctx.getImageData(0, 0, w, h).data;
        let x0 = w, y0 = h, x1 = -1, y1 = -1;
        for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) {
          const i = (y * w + x) * 4;
          if ((d[i] + d[i + 1] + d[i + 2]) / 3 > 128) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        }
        boxes.push(x1 < 0 ? null : [x0 / w, y0 / h, (x1 + 1) / w, (y1 + 1) / h].map((v) => +v.toFixed(4)));
      }
      colours.push(points.map(([px, py]) => [...ctx.getImageData(Math.min(w - 1, Math.floor(px * w)), Math.min(h - 1, Math.floor(py * h)), 1, 1).data.slice(0, 3)]));
      f.close();
    }
    if (!quick) out.video = { width: w, height: h, codec: await v.getCodecParameterString(), frames: ids.length, rate: stats.averagePacketRate, ids, light, times, colours, boxes };
  }
  if (a && quick) out.audio = { codec: await a.getCodecParameterString(), sampleRate: a.sampleRate, channels: a.numberOfChannels, duration: await a.computeDuration(), onset: null, peaks: [], peaksRight: [] };
  else if (a) {
    const rate = a.sampleRate;
    let peaks = [];
    let peaksRight = [];
    // Loudness as power: the sum of the squares of the left side's samples, and how many, in each 1/100 s.
    const power = [];
    const counts = [];
    // How often the left side crosses zero going up, in each 1/100 s: its pitch, in hundreds of Hz.
    const crossings = [];
    let prev = 0;
    let onset = null;
    // Loudness (peak) in each 1/100 s, and the first moment it's clearly not silent.
    const step = rate / 100;
    for await (const { buffer, timestamp } of new MB.AudioBufferSink(a).buffers()) {
      const d = buffer.getChannelData(0);
      const r = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : d;
      for (let i = 0; i < d.length; i++) {
        const t = timestamp + i / rate;
        const slot = Math.floor(t * 100 + 1e-9);
        const v = Math.abs(d[i]);
        if (slot >= 0) peaks[slot] = Math.max(peaks[slot] ?? 0, v);
        if (slot >= 0) peaksRight[slot] = Math.max(peaksRight[slot] ?? 0, Math.abs(r[i]));
        if (slot >= 0) { power[slot] = (power[slot] ?? 0) + d[i] * d[i]; counts[slot] = (counts[slot] ?? 0) + 1; }
        if (slot >= 0 && prev < 0 && d[i] >= 0) crossings[slot] = (crossings[slot] ?? 0) + 1;
        prev = d[i];
        if (onset === null && v > 0.02) onset = t;
      }
    }
    peaks = Array.from(peaks, (p) => +(p ?? 0).toFixed(4));
    peaksRight = Array.from(peaksRight, (p) => +(p ?? 0).toFixed(4));
    const rms = Array.from(power, (p, i) => +Math.sqrt((p ?? 0) / Math.max(1, counts[i] ?? 0)).toFixed(5));
    out.audio = { codec: await a.getCodecParameterString(), sampleRate: rate, channels: a.numberOfChannels, duration: await a.computeDuration(), onset, peaks, peaksRight, rms, crossings: Array.from(crossings, (c) => c ?? 0) };
  }
  return out;
};
`;

app.whenReady().then(async () => {
  try {
    protocol.handle('readback', (req) => {
      const p = new URL(req.url).pathname;
      if (p === '/') return new Response('<html><script type="module" src="page.mjs"></script></html>', { headers: { 'content-type': 'text/html' } });
      if (p === '/page.mjs') return new Response(PAGE, { headers: { 'content-type': 'text/javascript' } });
      if (p === '/mediabunny.mjs') return new Response(fs.readFileSync(path.join(ROOT, 'node_modules/mediabunny/dist/bundles/mediabunny.mjs')), { headers: { 'content-type': 'text/javascript' } });
      if (p === '/file') {
        // Only the bytes asked for: exports can be gigabytes.
        const size = fs.statSync(FILE).size;
        const m = /bytes=(\d+)-(\d*)/.exec(req.headers.get('range') ?? '');
        const start = m ? Number(m[1]) : 0;
        const end = Math.min(size - 1, m && m[2] ? Number(m[2]) : Math.min(size - 1, start + 64 * 1024 * 1024 - 1));
        const bytes = Buffer.alloc(end - start + 1);
        const fd = fs.openSync(FILE, 'r');
        try {
          fs.readSync(fd, bytes, 0, bytes.length, start);
        } finally {
          fs.closeSync(fd);
        }
        return new Response(bytes, { status: 206, headers: { 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': String(bytes.length), 'accept-ranges': 'bytes' } });
      }
      return new Response('Not found', { status: 404 });
    });
    const win = new BrowserWindow({ show: false });
    await win.loadURL('readback://x/');
    await win.webContents.executeJavaScript('new Promise(r => { const t = () => window.readBack ? r() : setTimeout(t, 20); t(); })');
    const result = await win.webContents.executeJavaScript(`window.readBack(${QUICK}, ${JSON.stringify(POINTS)}, ${BOX})`);
    process.stdout.write(`READBACK ${JSON.stringify(result)}\n`);
  } catch (error) {
    process.stdout.write(`READBACK-ERROR ${String(error && error.stack ? error.stack : error)}\n`);
    process.exitCode = 1;
  }
  app.quit();
});
