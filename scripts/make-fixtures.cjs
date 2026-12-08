// Makes the test media in tests/fixtures/out, inside Electron, with WebCodecs and Mediabunny
// (no FFmpeg, and no real footage: the repo is public). Run with: npm run fixtures
//
// Every video frame shows its own number as 14 black and white blocks across the top, so tests
// can read back exactly which frame they got. After writing, the script reads every video back
// and checks every frame's number, so a broken fixture never reaches the tests.
const { app, BrowserWindow, protocol } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'tests/fixtures/out');

/** A .cube LUT's text, made by a function of red, green and blue (0 to 1); red changes fastest. */
function cube(dimension, size, f, title) {
  const lines = [`TITLE "${title}"`, dimension === '3d' ? `LUT_3D_SIZE ${size}` : `LUT_1D_SIZE ${size}`];
  const num = (v) => v.toFixed(6);
  const s = size - 1;
  if (dimension === '3d') {
    for (let b = 0; b < size; b++) for (let g = 0; g < size; g++) for (let r = 0; r < size; r++) lines.push(f(r / s, g / s, b / s).map(num).join(' '));
  } else for (let i = 0; i < size; i++) lines.push(f(i / s, i / s, i / s).map(num).join(' '));
  return `${lines.join('\n')}\n`;
}
/** The LUTs' functions: the tests use the same ones. */
const WARM = (r, g, b) => [0.03 + 0.9 * r + 0.05 * Math.sin(3 * r), 0.98 * g, 0.85 * b + 0.05 * g];
const CURVE = (r, g, b) => [r ** 0.7, g ** 1.3, 1 - 0.5 * b];

protocol.registerSchemesAsPrivileged([{ scheme: 'fixtures', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

// Each video: name, container, size, frame rate (num/den), frames, first frame number, audio,
// and for the variable-rate file, its frame durations in seconds (repeating).
const VIDEOS = [
  { name: 'a-1080p30.mp4', container: 'mp4', w: 1920, h: 1080, num: 30, den: 1, frames: 300, first: 0, audio: 440 },
  { name: 'b-1080p60.mp4', container: 'mp4', w: 1920, h: 1080, num: 60, den: 1, frames: 120, first: 1000, audio: 550 },
  { name: 'c-1080p2997.mp4', container: 'mp4', w: 1920, h: 1080, num: 30000, den: 1001, frames: 90, first: 2000, audio: 660 },
  { name: 'd-4k30.mp4', container: 'mp4', w: 3840, h: 2160, num: 30, den: 1, frames: 90, first: 3000, audio: 330 },
  { name: 'e-vfr.mp4', container: 'mp4', w: 1280, h: 720, num: 30, den: 1, frames: 90, first: 4000, audio: 880, vfr: [1 / 30, 1 / 20, 1 / 60, 1 / 30, 1 / 24] },
  // Speed changes (stop 2f): silence with a 1 kHz beep, 50 ms long, at the start of every second (every 30th frame).
  { name: 'n-beeps.mp4', container: 'mp4', w: 1920, h: 1080, num: 30, den: 1, frames: 300, first: 6000, audio: 1000, beeps: true },
  // Preview copies (docs/Plan_PreviewCopyFixes.md): 4K long enough that its copy takes a while, to stop it and drop it meanwhile.
  { name: 'x-4k30-long.mp4', container: 'mp4', w: 3840, h: 2160, num: 30, den: 1, frames: 1200, first: 7000, audio: 300 },
  { name: 'f-1080p30-vp9.webm', container: 'webm', w: 1920, h: 1080, num: 30, den: 1, frames: 60, first: 5000, audio: 220 },
];

// ---- runs inside the page ----
const PAGE = String.raw`
import * as MB from 'fixtures://x/mediabunny.mjs';
const BITS = 14;
function paint(ctx, w, h, id, f) {
  ctx.fillStyle = 'hsl(' + ((f * 7) % 360) + ' 55% 35%)';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#e0e0e0';
  ctx.fillRect((f * 17) % w, h * 0.55, w / 10, h / 5);
  ctx.font = Math.round(h / 8) + 'px sans-serif';
  ctx.fillText(String(id), w * 0.05, h * 0.45);
  const s = Math.floor(w / BITS);
  for (let b = 0; b < BITS; b++) { ctx.fillStyle = (id >> b) & 1 ? '#fff' : '#000'; ctx.fillRect(b * s, 0, s, s); }
}
function readId(ctx, w) {
  const s = Math.floor(w / BITS);
  let id = 0;
  for (let b = 0; b < BITS; b++) if (ctx.getImageData(b * s + s / 2, s / 2, 1, 1).data[0] > 128) id |= 1 << b;
  return id;
}
function tone(seconds, freq, sr = 48000) {
  const n = Math.round(seconds * sr);
  const buf = new AudioBuffer({ length: n, numberOfChannels: 2, sampleRate: sr });
  for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c); for (let i = 0; i < n; i++) d[i] = 0.2 * Math.sin(2 * Math.PI * freq * i / sr); }
  return buf;
}
function beeps(seconds, freq, sr = 48000) {
  const n = Math.round(seconds * sr);
  const buf = new AudioBuffer({ length: n, numberOfChannels: 2, sampleRate: sr });
  for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (i % sr) < sr * 0.05 ? 0.5 * Math.sin(2 * Math.PI * freq * i / sr) : 0; }
  return buf;
}
window.makeVideo = async (v) => {
  const target = new MB.BufferTarget();
  const format = v.container === 'webm' ? new MB.WebMOutputFormat() : new MB.Mp4OutputFormat({ fastStart: 'in-memory' });
  const output = new MB.Output({ format, target });
  const canvas = new OffscreenCanvas(v.w, v.h);
  const ctx = canvas.getContext('2d');
  const codec = v.container === 'webm' ? 'vp9' : 'avc';
  const video = new MB.CanvasSource(canvas, { codec, bitrate: MB.QUALITY_MEDIUM, latencyMode: 'quality' });
  const audio = new MB.AudioBufferSource({ codec: v.container === 'webm' ? 'opus' : 'aac', bitrate: 128000 });
  output.addVideoTrack(video, { frameRate: v.vfr ? undefined : v.num / v.den });
  output.addAudioTrack(audio);
  await output.start();
  let t = 0;
  const times = [];
  for (let f = 0; f < v.frames; f++) {
    const d = v.vfr ? v.vfr[f % v.vfr.length] : v.den / v.num;
    paint(ctx, v.w, v.h, v.first + f, f);
    await video.add(t, d);
    times.push(t);
    t += d;
  }
  await audio.add(v.beeps ? beeps(t, v.audio) : tone(t, v.audio));
  await output.finalize();
  return { bytes: new Uint8Array(target.buffer), seconds: t, times };
};
window.makeAudioOnly = async (seconds, freq) => {
  const target = new MB.BufferTarget();
  const output = new MB.Output({ format: new MB.Mp4OutputFormat({ fastStart: 'in-memory' }), target });
  const audio = new MB.AudioBufferSource({ codec: 'aac', bitrate: 128000 });
  output.addAudioTrack(audio);
  await output.start();
  await audio.add(tone(seconds, freq));
  await output.finalize();
  return new Uint8Array(target.buffer);
};
window.makePng = async (w, h) => {
  const c = new OffscreenCanvas(w, h);
  paint(c.getContext('2d'), w, h, 9999, 0);
  return new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer());
};
// One flat colour, for checking transitions pixel by pixel (stop 2d).
window.makeColourPng = async (w, h, r, g, b) => {
  const c = new OffscreenCanvas(w, h);
  const x = c.getContext('2d');
  x.fillStyle = 'rgb(' + r + ',' + g + ',' + b + ')';
  x.fillRect(0, 0, w, h);
  return new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer());
};
// Colour bars at 75% (white, yellow, cyan, green, magenta, red, blue), and a grey ramp from black on the left to white on the right, for the scopes (stop 3c).
window.makeBarsPng = async (w, h) => {
  const c = new OffscreenCanvas(w, h);
  const x = c.getContext('2d');
  const bars = [[191, 191, 191], [191, 191, 0], [0, 191, 191], [0, 191, 0], [191, 0, 191], [191, 0, 0], [0, 0, 191]];
  bars.forEach(([r, g, b], i) => {
    x.fillStyle = 'rgb(' + r + ',' + g + ',' + b + ')';
    const a = Math.round((i * w) / 7);
    x.fillRect(a, 0, Math.round(((i + 1) * w) / 7) - a, h);
  });
  return new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer());
};
window.makeRampPng = async (w, h) => {
  const c = new OffscreenCanvas(w, h);
  const x = c.getContext('2d');
  for (let i = 0; i < w; i++) {
    const v = Math.round((i * 255) / (w - 1));
    x.fillStyle = 'rgb(' + v + ',' + v + ',' + v + ')';
    x.fillRect(i, 0, 1, h);
  }
  return new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer());
};
window.check = async (name, first, frames, times) => {
  const input = new MB.Input({ source: new MB.UrlSource('fixtures://x/out/' + name), formats: MB.ALL_FORMATS });
  const v = await input.getPrimaryVideoTrack();
  const sink = new MB.VideoSampleSink(v);
  const ctx = new OffscreenCanvas(v.displayWidth, v.displayHeight).getContext('2d', { willReadFrequently: true });
  let n = 0, wrong = 0, wrongTimes = 0;
  for await (const s of sink.samples()) {
    s.draw(ctx, 0, 0);
    if (readId(ctx, v.displayWidth) !== first + n) wrong++;
    if (times && Math.abs(s.timestamp - times[n]) > 0.0015) wrongTimes++;
    n++; s.close();
  }
  const a = await input.getPrimaryAudioTrack();
  return { frames: n, wrong, ok: n === frames && wrong === 0 && wrongTimes === 0, wrongTimes, codec: await v.getCodecParameterString(), audio: a ? a.codec : null };
};
`;

function wav(seconds, freq, sr = 48000, level = 0.2) {
  const n = Math.round(seconds * sr);
  const data = Buffer.alloc(n * 4);
  for (let i = 0; i < n; i++) {
    const v = Math.round(level * 32767 * Math.sin((2 * Math.PI * freq * i) / sr));
    data.writeInt16LE(v, i * 4);
    data.writeInt16LE(v, i * 4 + 2);
  }
  const h = Buffer.alloc(44);
  h.write('RIFF', 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write('WAVEfmt ', 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(2, 22);
  h.writeUInt32LE(sr, 24);
  h.writeUInt32LE(sr * 4, 28);
  h.writeUInt16LE(4, 32);
  h.writeUInt16LE(16, 34);
  h.write('data', 36);
  h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

// Spoken test sentences (stop 3f): made with Windows' own text-to-speech (System.Speech, built
// into Windows), never recorded. Each sentence is spoken on its own, its silence trimmed, and they
// are joined with known pauses, so the time each starts and ends is known to the sample.
const SENTENCES = [
  'The morning light came slowly over the hills behind the old farm.',
  'She opened the window and listened to the birds in the garden.',
  'A small boat was moving across the lake toward the wooden pier.',
  'We need to finish the report before the meeting on Thursday afternoon.',
  'He poured a cup of coffee and sat down to read the newspaper.',
  'Please remember to turn off the lights when you leave the room.',
  'The children were building a castle out of sand near the water.',
  'At night you can see thousands of stars from the desert.',
];
const SPEECH_SCRIPT = `param([string]$List, [string]$Dir)
Add-Type -AssemblyName System.Speech
$voices = @('Microsoft David Desktop', 'Microsoft Zira Desktop')
$fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
$lines = Get-Content -Encoding UTF8 $List
for ($i = 0; $i -lt $lines.Count; $i++) {
  $s = New-Object System.Speech.Synthesis.SpeechSynthesizer
  $s.SelectVoice($voices[$i % 2])
  $s.SetOutputToWaveFile((Join-Path $Dir ('{0}.wav' -f $i)), $fmt)
  $s.Speak($lines[$i])
  $s.Dispose()
}
`;

/** The sentences spoken, joined with pauses, as a 48 kHz stereo WAV, and when each is said. */
function speech() {
  const { execFileSync } = require('node:child_process');
  const dir = fs.mkdtempSync(path.join(OUT, 'speech-'));
  const list = path.join(dir, 'sentences.txt');
  const script = path.join(dir, 'speak.ps1');
  fs.writeFileSync(list, SENTENCES.join('\r\n'), 'utf8');
  fs.writeFileSync(script, SPEECH_SCRIPT, 'utf8');
  execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, list, dir], { stdio: 'ignore' });
  const IN = 16000;
  const OUT_RATE = 48000;
  const pauses = [0.8, 1.3, 0.6, 2.0, 0.9, 1.1, 0.7];
  const parts = [];
  const sentences = [];
  let at = 1.0;
  parts.push(new Int16Array(Math.round(at * IN)));
  SENTENCES.forEach((text, i) => {
    const b = fs.readFileSync(path.join(dir, `${i}.wav`));
    const pcm = new Int16Array(b.buffer, b.byteOffset + 44, (b.length - 44) >> 1);
    let s = 0;
    while (s < pcm.length && Math.abs(pcm[s]) <= 300) s++;
    let e = pcm.length;
    while (e > s && Math.abs(pcm[e - 1]) <= 300) e--;
    const said = pcm.slice(s, e);
    sentences.push({ text, start: Math.round(at * 1000) / 1000, end: Math.round((at + said.length / IN) * 1000) / 1000 });
    parts.push(said);
    at += said.length / IN;
    const gap = i < pauses.length ? pauses[i] : 1.5;
    parts.push(new Int16Array(Math.round(gap * IN)));
    at += Math.round(gap * IN) / IN;
  });
  fs.rmSync(dir, { recursive: true, force: true });
  const all = new Int16Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    all.set(p, o);
    o += p.length;
  }
  // Three times the samples (straight lines between them), on both sides.
  const n = all.length * 3;
  const data = Buffer.alloc(n * 4);
  for (let i = 0; i < n; i++) {
    const x = i / 3;
    const j = Math.floor(x);
    const v = Math.round(all[j] + ((all[Math.min(all.length - 1, j + 1)] - all[j]) * (x - j)));
    data.writeInt16LE(v, i * 4);
    data.writeInt16LE(v, i * 4 + 2);
  }
  const h = Buffer.alloc(44);
  h.write('RIFF', 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write('WAVEfmt ', 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(2, 22);
  h.writeUInt32LE(OUT_RATE, 24);
  h.writeUInt32LE(OUT_RATE * 4, 28);
  h.writeUInt16LE(4, 32);
  h.writeUInt16LE(16, 34);
  h.write('data', 36);
  h.writeUInt32LE(data.length, 40);
  return { bytes: Buffer.concat([h, data]), sentences, seconds: n / OUT_RATE };
}

app.whenReady().then(async () => {
  try {
    fs.rmSync(OUT, { recursive: true, force: true });
    fs.mkdirSync(OUT, { recursive: true });
    protocol.handle('fixtures', (req) => {
      const p = decodeURIComponent(new URL(req.url).pathname);
      const type = { '.mjs': 'text/javascript', '.html': 'text/html' }[path.extname(p)] ?? 'application/octet-stream';
      let file;
      if (p === '/') return new Response('<html><script type="module" src="page.mjs"></script></html>', { headers: { 'content-type': 'text/html' } });
      if (p === '/page.mjs') return new Response(PAGE, { headers: { 'content-type': 'text/javascript' } });
      if (p === '/mediabunny.mjs') file = path.join(ROOT, 'node_modules/mediabunny/dist/bundles/mediabunny.mjs');
      else if (p.startsWith('/out/')) file = path.join(OUT, path.basename(p));
      else return new Response('Not found', { status: 404 });
      return new Response(fs.readFileSync(file), { headers: { 'content-type': type } });
    });
    const win = new BrowserWindow({ show: false });
    await win.loadURL('fixtures://x/');
    await win.webContents.executeJavaScript('new Promise(r => { const t = () => window.check ? r() : setTimeout(t, 20); t(); })');
    const call = (expr) => win.webContents.executeJavaScript(expr);

    const manifest = { made: 'by scripts/make-fixtures.cjs', videos: {}, other: {} };
    for (const v of VIDEOS) {
      const r = await call(`window.makeVideo(${JSON.stringify(v)})`);
      fs.writeFileSync(path.join(OUT, v.name), Buffer.from(r.bytes));
      manifest.videos[v.name] = { width: v.w, height: v.h, frameRate: { num: v.num, den: v.den }, frames: v.frames, firstFrameNumber: v.first, seconds: +r.seconds.toFixed(6), variable: !!v.vfr, frameTimes: v.vfr ? r.times.map((t) => +t.toFixed(6)) : undefined };
    }
    fs.writeFileSync(path.join(OUT, 'g-tone.wav'), wav(3, 440));
    // Louder, with its loudest samples at exactly half of full scale (-6.02 dB), for Normalize.
    fs.writeFileSync(path.join(OUT, 'j-tone-loud.wav'), wav(3, 440, 48000, 0.5));
    fs.writeFileSync(path.join(OUT, 'm-tone-1k.wav'), wav(3, 1000));
    fs.writeFileSync(path.join(OUT, 'h-tone.m4a'), Buffer.from(await call('window.makeAudioOnly(3, 523.25)')));
    fs.writeFileSync(path.join(OUT, 'i-still.png'), Buffer.from(await call('window.makePng(1920, 1080)')));
    fs.writeFileSync(path.join(OUT, 'k-red.png'), Buffer.from(await call('window.makeColourPng(1920, 1080, 200, 40, 40)')));
    fs.writeFileSync(path.join(OUT, 'l-blue.png'), Buffer.from(await call('window.makeColourPng(1920, 1080, 40, 60, 200)')));
    fs.writeFileSync(path.join(OUT, 't-bars.png'), Buffer.from(await call('window.makeBarsPng(1920, 1080)')));
    fs.writeFileSync(path.join(OUT, 'u-ramp.png'), Buffer.from(await call('window.makeRampPng(1920, 1080)')));
    // LUTs (stop 3b).
    const warm = cube('3d', 33, WARM, 'Warm test look');
    fs.writeFileSync(path.join(OUT, 'n-warm.cube'), warm);
    fs.writeFileSync(path.join(OUT, 'o-curve-1d.cube'), cube('1d', 1024, CURVE, 'Curve test'));
    fs.writeFileSync(path.join(OUT, 'p-identity.cube'), cube('3d', 17, (r, g, b) => [r, g, b], 'Identity'));
    fs.writeFileSync(path.join(OUT, 'q-cut-short.cube'), warm.slice(0, Math.floor(warm.length * 0.6)));
    fs.writeFileSync(path.join(OUT, 'r-utf16.cube'), Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(warm.slice(0, 2000), 'utf16le')]));
    fs.writeFileSync(path.join(OUT, 's-huge.cube'), 'LUT_3D_SIZE 4096\n0 0 0\n');
    // Caption files (stop 3d): ordinary and awkward ones.
    const srt = [
      '1\n00:00:00,500 --> 00:00:02,500\nPixelPhantΩ Studio 🎬\n<i>caption test</i>\n',
      '2\n00:00:02,200 --> 00:00:04,000\nThis one overlaps the first\n',
      '3\n00:00:04,500 --> 00:00:06,500\nThe blank line after this is missing\n4\n00:00:06,500 --> 00:00:07,000\nThis one is on screen far too briefly to read\n',
      '5\n00:00:08,000 --> 00:00:09,500\n<font color="#ff0000">Colour</font> and {\\an8}position left out\n',
    ].join('\n');
    fs.writeFileSync(path.join(OUT, 'v-captions.en.srt'), srt);
    fs.writeFileSync(path.join(OUT, 'v-captions-utf16.srt'), Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(srt.replace(/\n/g, '\r\n'), 'utf16le')]));
    fs.writeFileSync(
      path.join(OUT, 'v-captions.fr.vtt'),
      Buffer.from('WEBVTT\n\nNOTE Western European (Windows) text, not UTF-8\n\nun\n00:01.000 --> 00:03.000 line:10%\nÀ bientôt, café crème\n\n00:04.000 --> 00:06.000\n<b>Très</b> bien, déjà vu\n', 'latin1'),
    );
    fs.writeFileSync(path.join(OUT, 'v-captions-damaged.srt'), '1\n00:00:01,000 --> 00:00:02,000\nFine\n\n2\n00:00:03,0O0 --> 00:00:04,000\nThe time above has a letter O in it\n');
    // Damaged and misleading files.
    const a = fs.readFileSync(path.join(OUT, 'a-1080p30.mp4'));
    fs.writeFileSync(path.join(OUT, 'x-truncated.mp4'), a.subarray(0, Math.floor(a.length * 0.6)));
    fs.writeFileSync(path.join(OUT, 'y-not-video.mp4'), 'This is a text file with a video file name. It is not a video.\n');
    fs.writeFileSync(path.join(OUT, 'z-empty.mp4'), Buffer.alloc(0));
    const spoken = speech();
    fs.writeFileSync(path.join(OUT, 'w-speech.wav'), spoken.bytes);
    manifest.speech = { 'w-speech.wav': { seconds: spoken.seconds, sentences: spoken.sentences } };
    console.log(`ok   w-speech.wav: ${spoken.sentences.length} spoken sentences, ${spoken.seconds.toFixed(1)} s`);
    manifest.other = {
      'g-tone.wav': 'WAV, 3 s, 440 Hz, 48 kHz stereo',
      'j-tone-loud.wav': 'WAV, 3 s, 440 Hz, loudest point at half of full scale (-6.02 dB)',
      'm-tone-1k.wav': 'WAV, 3 s, 1000 Hz, 48 kHz stereo',
      'h-tone.m4a': 'AAC in MP4, audio only, 3 s',
      'i-still.png': 'PNG, 1920 x 1080, shows frame number 9999',
      'k-red.png': 'PNG, 1920 x 1080, one colour: 200, 40, 40',
      't-bars.png': 'PNG, 1920 x 1080, colour bars at 75%: white, yellow, cyan, green, magenta, red, blue',
      'u-ramp.png': 'PNG, 1920 x 1080, a grey ramp from black on the left to white on the right',
      'l-blue.png': 'PNG, 1920 x 1080, one colour: 40, 60, 200',
      'n-warm.cube': '3D LUT, 33 points each way: red 0.03 + 0.9r + 0.05 sin 3r, green 0.98g, blue 0.85b + 0.05g',
      'o-curve-1d.cube': '1D LUT, 1024 points: red r^0.7, green g^1.3, blue 1 - 0.5b',
      'p-identity.cube': '3D LUT, 17 points each way, changing nothing',
      'q-cut-short.cube': 'the first 60% of n-warm.cube (damaged)',
      'r-utf16.cube': 'the start of n-warm.cube saved as UTF-16',
      's-huge.cube': 'a LUT that says it has 4096 points each way',
      'v-captions.en.srt': 'SRT captions, UTF-8: emoji and Ω, slanted text, an overlap, a missing blank line, one too brief to read, a colour and a position code',
      'v-captions-utf16.srt': 'the same captions, UTF-16 with Windows line ends',
      'v-captions.fr.vtt': "WebVTT captions in Windows' Western European encoding, with a note, a cue name and a position",
      'v-captions-damaged.srt': 'SRT captions with a damaged time on line 6',
      'x-truncated.mp4': 'the first 60% of a-1080p30.mp4 (damaged)',
      'y-not-video.mp4': 'a text file with a video name',
      'z-empty.mp4': 'zero bytes',
      'w-speech.wav': "WAV, 48 kHz stereo: 8 sentences spoken by Windows' text-to-speech, with pauses; manifest.speech says when each is said",
    };

    // Read every video back and check every frame's number.
    let bad = 0;
    for (const v of VIDEOS) {
      const times = manifest.videos[v.name].frameTimes ?? null;
      const c = await call(`window.check(${JSON.stringify(v.name)}, ${v.first}, ${v.frames}, ${JSON.stringify(times)})`);
      Object.assign(manifest.videos[v.name], { codec: c.codec, audioCodec: c.audio });
      console.log(`${c.ok ? 'ok  ' : 'BAD '} ${v.name}: ${c.frames}/${v.frames} frames, ${c.wrong} wrong${times ? `, ${c.wrongTimes} at the wrong time` : ''}, ${c.codec} + ${c.audio}`);
      if (!c.ok) bad++;
    }
    fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2));
    if (bad) throw new Error(`${bad} fixture videos failed their check`);
    console.log(`Test media written to ${path.relative(ROOT, OUT)}`);
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  }
  app.quit();
});
