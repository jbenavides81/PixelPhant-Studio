import { AudioBufferSink, VideoSampleSink } from 'mediabunny';
import { MAX_IMAGE_BYTES, type MediaKind } from '../../../shared/media';
import { BACKGROUND_JOBS, limiter, openInput, readWhole } from './source';

// Thumbnails and waveforms. Each is made once, in the background, then kept in the cache under
// the file's fingerprint. Clearing the cache only means they're made again.

const api = window.pixelphant;
const run = limiter(BACKGROUND_JOBS);

export const THUMB_WIDTH = 256;
export const THUMB_HEIGHT = 144;
/** Peaks in a waveform, whatever the file's length. */
export const WAVE_POINTS = 1000;

const thumbUrls = new Map<string, string>();
const waves = new Map<string, Uint8Array>();
const pending = new Map<string, Promise<unknown>>();

/** A thumbnail's address (blob:), made or read from the cache. Null if one can't be made. */
export function thumbnail(path: string, fp: string, kind: MediaKind, duration: number | null): Promise<string | null> {
  const key = `${fp}-thumb-v1`;
  const known = thumbUrls.get(key);
  if (known) return Promise.resolve(known);
  return once(key, async () => {
    let bytes = await api.cacheGet(key);
    if (!bytes) {
      bytes = await run(() => (kind === 'image' ? imageThumb(path) : kind === 'video' ? videoThumb(path, duration) : Promise.resolve(null)));
      if (!bytes) return null;
      await api.cachePut(key, bytes);
    }
    const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'image/webp' }));
    thumbUrls.set(key, url);
    return url;
  });
}

/** A waveform: WAVE_POINTS peaks from 0 to 255. Null if the file has no sound. */
export function waveform(path: string, fp: string): Promise<Uint8Array | null> {
  const key = `${fp}-wave-v1`;
  const known = waves.get(key);
  if (known) return Promise.resolve(known);
  return once(key, async () => {
    let bytes = await api.cacheGet(key);
    if (!bytes) {
      bytes = await run(() => makeWaveform(path));
      if (!bytes) return null;
      await api.cachePut(key, bytes);
    }
    waves.set(key, bytes);
    return bytes;
  });
}

/** Forgets what's held in memory, after the cache is cleared. */
export function forgetAll(): void {
  for (const url of thumbUrls.values()) URL.revokeObjectURL(url);
  thumbUrls.clear();
  waves.clear();
  pending.clear();
}

function once<T>(key: string, make: () => Promise<T>): Promise<T> {
  const p = pending.get(key) as Promise<T> | undefined;
  if (p) return p;
  const started = make().catch(() => null as T);
  pending.set(key, started);
  void started.finally(() => pending.delete(key));
  return started;
}

async function toWebp(draw: (g: OffscreenCanvasRenderingContext2D, w: number, h: number) => void): Promise<Uint8Array> {
  const canvas = new OffscreenCanvas(THUMB_WIDTH, THUMB_HEIGHT);
  const g = canvas.getContext('2d')!;
  draw(g, THUMB_WIDTH, THUMB_HEIGHT);
  return new Uint8Array(await (await canvas.convertToBlob({ type: 'image/webp', quality: 0.8 })).arrayBuffer());
}

/** Fits a w × h picture inside the thumbnail, centred (the edges stay see-through). */
function fit(w: number, h: number) {
  const scale = Math.min(THUMB_WIDTH / w, THUMB_HEIGHT / h);
  const dw = w * scale;
  const dh = h * scale;
  return { x: (THUMB_WIDTH - dw) / 2, y: (THUMB_HEIGHT - dh) / 2, w: dw, h: dh };
}

async function videoThumb(path: string, duration: number | null): Promise<Uint8Array | null> {
  const opened = await openInput(path);
  try {
    const track = await opened.input.getPrimaryVideoTrack();
    if (!track) return null;
    const sink = new VideoSampleSink(track, { hardwareAcceleration: 'prefer-hardware' });
    const first = await track.getFirstTimestamp();
    const at = first + Math.min(3, (duration ?? 0) * 0.1);
    const sample = (await sink.getSample(at)) ?? (await sink.getSample(first));
    if (!sample) return null;
    try {
      return await toWebp((g) => {
        const r = fit(sample.displayWidth, sample.displayHeight);
        sample.draw(g, r.x, r.y, r.w, r.h);
      });
    } finally {
      sample.close();
    }
  } finally {
    await opened.close();
  }
}

async function imageThumb(path: string): Promise<Uint8Array | null> {
  const bitmap = await createImageBitmap(new Blob([await readWhole(path, MAX_IMAGE_BYTES)]));
  try {
    return await toWebp((g) => {
      const r = fit(bitmap.width, bitmap.height);
      g.drawImage(bitmap, r.x, r.y, r.w, r.h);
    });
  } finally {
    bitmap.close();
  }
}

async function makeWaveform(path: string): Promise<Uint8Array | null> {
  const opened = await openInput(path);
  try {
    const track = await opened.input.getPrimaryAudioTrack();
    if (!track || !(await track.canDecode())) return null;
    const duration = await track.computeDuration();
    if (!(duration > 0)) return null;
    const first = await track.getFirstTimestamp();
    const peaks = new Float32Array(WAVE_POINTS);
    for await (const { buffer, timestamp } of new AudioBufferSink(track).buffers()) {
      const channel = buffer.getChannelData(0);
      const rate = buffer.sampleRate;
      for (let i = 0; i < channel.length; i += 4) {
        const bucket = Math.min(WAVE_POINTS - 1, Math.floor(((timestamp - first + i / rate) / duration) * WAVE_POINTS));
        const v = Math.abs(channel[i]);
        if (v > peaks[bucket]) peaks[bucket] = v;
      }
    }
    return Uint8Array.from(peaks, (v) => Math.min(255, Math.round(v * 255)));
  } finally {
    await opened.close();
  }
}
