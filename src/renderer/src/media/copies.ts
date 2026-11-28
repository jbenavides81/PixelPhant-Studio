import { Conversion, Mp4OutputFormat, Output, QUALITY_MEDIUM, StreamTarget, type StreamTargetChunk } from 'mediabunny';
import type { Project } from '../../../shared/project';
import { openInput } from './source';

// Preview copies (Digital Ghosts; stop 2g, docs/Plan_Phase2.md section 2.7): smaller copies of a
// video, used only by the preview, so scrubbing big footage is quick. The export always uses the
// owner's own files.
//
// - A copy is at most 1920 × 1080 (half size for 4K), with a keyframe every 10 frames, so any frame
//   is quick to reach. Its timestamps are the original's, so it shows the same frame at the same time.
// - Copies are made one at a time, in the background, and never while you're using the preview:
//   making one pauses, picture by picture, while either preview plays and for a moment after any
//   jump or step, so it never slows what you're doing (Roadmap, "Working well on AMD"). They're
//   written in pieces into the app's cache
//   folder (src/main/cache.ts), where they count towards the cache limit. Clear cache deletes them;
//   they're made again when needed. A project never depends on them.
// - The owner's footage is only read: a copy is a new file in the cache, never next to it.

type Media = Project['media'][number];

const api = window.pixelphant;

export type CopyState = { state: 'none' } | { state: 'waiting' } | { state: 'making'; progress: number } | { state: 'ready'; path: string } | { state: 'failed'; message: string };

/** Footage bigger than this (in either direction) gets a copy by itself, unless that's turned off in Settings. */
export const COPY_WIDTH = 1920;
export const COPY_HEIGHT = 1080;
/** After a jump or step in a preview, making a copy waits this long (ms) before carrying on. */
const QUIET_MS = 750;
/** A keyframe every this many frames: any frame is at most this many decodes away. */
export const COPY_KEYFRAME_FRAMES = 10;

/** Whether a file is big enough to get a copy by itself. */
export const wantsCopy = (m: Media) => m.kind === 'video' && !!m.video && (m.video.width > COPY_WIDTH || m.video.height > COPY_HEIGHT);

const keyOf = (m: Media) => `${m.fingerprint}-copy-v1`;

class Copies {
  private states = new Map<string, CopyState>();
  private listeners = new Set<() => void>();
  private queue: { m: Media; key: string }[] = [];
  private running: { key: string; cancel: () => void } | null = null;
  /** Changes whenever any copy's state does, for the players to notice. */
  generation = 0;
  /** The previews playing now ('timeline', 'file'). */
  private playing = new Set<string>();
  /** When a preview last jumped or stepped. */
  private touched = 0;
  private resume: (() => void)[] = [];

  /** A preview started or stopped playing: copies wait while any plays. */
  setPlaying(who: string, playing: boolean) {
    if (playing) this.playing.add(who);
    else this.playing.delete(who);
    if (this.playing.size === 0) for (const go of this.resume.splice(0)) go();
  }

  /** A preview jumped or stepped: copies wait a moment, so the picture comes first. */
  touch() {
    this.touched = performance.now();
  }

  /** Resolves when no preview is playing, nor has jumped in the last moment. */
  private async idle(): Promise<void> {
    for (;;) {
      if (this.playing.size) await new Promise<void>((r) => this.resume.push(r));
      const wait = this.touched + QUIET_MS - performance.now();
      if (wait <= 0 && this.playing.size === 0) return;
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    }
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private set(key: string, s: CopyState) {
    this.states.set(key, s);
    this.changed();
  }

  private changed() {
    this.generation++;
    for (const fn of this.listeners) fn();
  }

  stateOf(m: Media): CopyState {
    return this.states.get(keyOf(m)) ?? { state: 'none' };
  }

  /** The copy to preview a file from, if it's ready (and the file is still the same: the key is its fingerprint). */
  readyPath(m: Media): string | null {
    const s = this.states.get(keyOf(m));
    return s?.state === 'ready' ? s.path : null;
  }

  /** Finds a copy made before (in an earlier session), or, with `make`, makes one. */
  async ensure(m: Media, make: boolean): Promise<void> {
    if (m.kind !== 'video' || !/^[0-9a-f]{16,64}$/.test(m.fingerprint)) return;
    const key = keyOf(m);
    const now = this.states.get(key)?.state;
    if (now === 'ready' || now === 'making' || now === 'waiting') return;
    if (now === 'failed' && !make) return;
    const found = await api.copyPath(key);
    if (found) return this.set(key, { state: 'ready', path: found });
    if (!make) return;
    this.set(key, { state: 'waiting' });
    this.queue.push({ m, key });
    void this.pump();
  }

  private async pump() {
    if (this.running) return;
    const next = this.queue.shift();
    if (!next) return;
    let cancelled = false;
    let conversion: Conversion | null = null;
    this.running = {
      key: next.key,
      cancel: () => {
        cancelled = true;
        void conversion?.cancel().catch(() => {});
      },
    };
    this.set(next.key, { state: 'making', progress: 0 });
    try {
      await this.idle();
      // On the graphics card where it can; on the processor when the card can't (as the export does).
      let path: string | null = null;
      try {
        path = await this.attempt(next.m, next.key, 'prefer-hardware', () => cancelled, (c) => (conversion = c));
      } catch (error) {
        if (cancelled) throw error;
        path = await this.attempt(next.m, next.key, 'prefer-software', () => cancelled, (c) => (conversion = c));
      }
      this.set(next.key, { state: 'ready', path });
    } catch (error) {
      if (cancelled) {
        this.states.delete(next.key);
        this.changed();
      } else this.set(next.key, { state: 'failed', message: error instanceof Error && error.message ? error.message : "The preview copy couldn't be made." });
    } finally {
      this.running = null;
      void this.pump();
    }
  }

  /** Makes one copy, on the graphics card or the processor. Its path; throws if it can't be made. */
  private async attempt(m: Media, key: string, accel: 'prefer-hardware' | 'prefer-software', cancelled: () => boolean, started: (c: Conversion) => void): Promise<string> {
    let job: number | null = null;
    let input: Awaited<ReturnType<typeof openInput>> | null = null;
    try {
      input = await openInput(m.path);
      job = await api.copyBegin(key);
      if (job === null) throw new Error("The cache folder couldn't be written to.");
      const j = job;
      const writable = new WritableStream<StreamTargetChunk>({ write: (chunk) => api.copyWrite(j, chunk.position, chunk.data).then(() => undefined) });
      const output = new Output({ format: new Mp4OutputFormat(), target: new StreamTarget(writable, { chunked: true }) });
      const v = m.video!;
      const rate = v.frameRate.num / v.frameRate.den;
      // As large as fits 1920 × 1080, never larger than the original; even sizes, as encoders want.
      const k = Math.min(1, COPY_WIDTH / v.width, COPY_HEIGHT / v.height);
      const even = (n: number) => Math.max(2, 2 * Math.round(n / 2));
      const conversion = await Conversion.init({
        input: input.input,
        output,
        tracks: 'primary',
        video: {
          width: even(v.width * k),
          height: even(v.height * k),
          fit: 'fill',
          codec: 'avc',
          bitrate: QUALITY_MEDIUM,
          keyFrameInterval: COPY_KEYFRAME_FRAMES / rate,
          hardwareAcceleration: accel,
          forceTranscode: true,
          // Each picture waits while a preview is in use, so making a copy never slows it.
          process: async (sample) => {
            await this.idle();
            return sample;
          },
        },
        // No sound: the preview plays it from the original, so the copy is smaller and quicker to make.
        audio: { discard: true },
        showWarnings: false,
      });
      started(conversion);
      if (cancelled()) throw new Error('cancelled');
      if (!conversion.isValid) throw new Error("This file's picture can't be copied on this PC.");
      conversion.onProgress = (p) => this.set(key, { state: 'making', progress: Math.round(p * 100) });
      await conversion.execute();
      const path = await api.copyFinish(j);
      job = null;
      if (!path) throw new Error("The copy couldn't be saved in the cache folder.");
      return path;
    } finally {
      if (job !== null) await api.copyCancel(job);
      await input?.close();
    }
  }

  /** The cache was cleared: every copy is gone, and any being made stops. They're made again when needed. */
  reset() {
    this.queue = [];
    this.running?.cancel();
    // A copy waiting for playing to stop is let go of too.
    for (const go of this.resume.splice(0)) go();
    this.states.clear();
    this.changed();
  }
}

export const copies = new Copies();
