import { AudioBufferSink, VideoSampleSink, type InputAudioTrack, type InputVideoTrack, type VideoSample } from 'mediabunny';
import { copies } from './copies';
import { MAX_IMAGE_BYTES, type MediaKind } from '../../../shared/media';
import { frameTiming } from './probe';
import { openInput, readWhole, type OpenedInput } from './source';

// The preview player (Phase 0 plan, section 10).
// - Frames are decoded on the graphics card where it can, and on the processor where it can't (a
//   PC with no graphics card, or one that can't decode that format), and drawn straight to the
//   canvas, never read back to the processor. Windows chooses (no-preference); asking for the
//   graphics card only (prefer-hardware) left the preview blank on a PC without one.
// - When sound plays, its clock leads: the picture shows whichever frame belongs at the sound's
//   time, dropping frames if it falls behind rather than letting the sound drift.
// - J/K/L: L plays forwards (press again for 2× and 4×), K pauses, J plays backwards (1×, 2×, 4×).
//   Only normal-speed forward playback has sound.

export interface PlayerState {
  /** The file loaded (or loading). */
  path: string | null;
  ready: boolean;
  kind: MediaKind | null;
  /** Where the playhead is, in seconds from the start of the file. */
  time: number;
  duration: number;
  /** 0 when paused; 1, 2, 4 forwards; -1, -2, -4 backwards. */
  rate: number;
  fps: number;
  /** The frame shown, counted from 0 at the file's first frame. */
  frame: number;
  /** Frames skipped to keep up during the last playback (for the smoothness check). */
  dropped: number;
  /** Frames shown during the last playback. */
  shown: number;
  hardware: boolean;
  error: string | null;
}

const EMPTY: PlayerState = { path: null, ready: false, kind: null, time: 0, duration: 0, rate: 0, fps: 30, frame: 0, dropped: 0, shown: 0, hardware: false, error: null };

let sharedAudio: AudioContext | null = null;
/** The one sound device connection, shared by both players. */
export const audioContext = () => (sharedAudio ??= new AudioContext({ latencyHint: 'playback' }));

let output: GainNode | null = null;
/** Where both players send their sound: the preview volume, then the speakers. Never used by the export. */
export function previewOutput(): GainNode {
  if (!output) {
    const ctx = audioContext();
    output = ctx.createGain();
    output.connect(ctx.destination);
  }
  return output;
}

/** Sets the preview volume: smoothly while sound plays, so it doesn't click; at once otherwise. */
export function setPreviewGain(gain: number) {
  const out = previewOutput();
  if (out.context.state === 'running') {
    out.gain.setTargetAtTime(gain, out.context.currentTime, 0.015);
  } else {
    out.gain.cancelScheduledValues(0);
    out.gain.value = gain;
  }
}

export class Player {
  private state: PlayerState = { ...EMPTY };
  private opened: OpenedInput | null = null;
  private video: InputVideoTrack | null = null;
  private audio: InputAudioTrack | null = null;
  private videoSink: VideoSampleSink | null = null;
  private audioSink: AudioBufferSink | null = null;
  private image: ImageBitmap | null = null;
  private wave: Uint8Array | null = null;
  private first = 0;
  private end = 0;
  private shownTs = 0;
  private shownDur = 1 / 30;
  /** Bumped on every load, seek, play and pause: stale async work checks it and stops. */
  private generation = 0;
  private raf = 0;
  private audioNodes: AudioBufferSourceNode[] = [];
  private seekBusy = false;
  private seekWanted: number | null = null;
  private readonly g: CanvasRenderingContext2D;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly onState: (s: PlayerState) => void,
    private readonly colours: () => { wave: string; playhead: string },
  ) {
    this.g = canvas.getContext('2d', { desynchronized: true })!;
    // Start the sound device early: its first start can take most of a second.
    void audioContext().resume();
  }

  private set(patch: Partial<PlayerState>) {
    // Preview copies wait while this plays (copies.ts).
    if (patch.rate !== undefined) copies.setPlaying('file', patch.rate !== 0);
    this.state = { ...this.state, ...patch };
    this.onState(this.state);
  }

  get current(): PlayerState {
    return this.state;
  }

  async load(path: string, kind: MediaKind, wave: Uint8Array | null = null): Promise<void> {
    await this.unload();
    const gen = ++this.generation;
    this.set({ ...EMPTY, kind, path });
    try {
      if (kind === 'image') {
        const bitmap = await createImageBitmap(new Blob([await readWhole(path, MAX_IMAGE_BYTES)]));
        if (gen !== this.generation) return void bitmap.close();
        this.image = bitmap;
        this.size(bitmap.width, bitmap.height);
        this.g.drawImage(bitmap, 0, 0, this.canvas.width, this.canvas.height);
        this.set({ ready: true });
        return;
      }
      const opened = await openInput(path);
      if (gen !== this.generation) return void (await opened.close());
      this.opened = opened;
      this.video = await opened.input.getPrimaryVideoTrack();
      this.audio = await opened.input.getPrimaryAudioTrack();
      if (this.audio && !(await this.audio.canDecode())) this.audio = null;
      if (!this.video && !this.audio) throw new Error('nothing to play');
      this.first = await opened.input.getFirstTimestamp();
      this.end = await opened.input.computeDuration();
      let fps = 30;
      let hardware = false;
      if (this.video) {
        fps = (await frameTiming(this.video)).fps ?? ((await this.video.computePacketStats(120)).averagePacketRate || 30);
        hardware = await this.decodesOnCard(this.video);
        this.videoSink = new VideoSampleSink(this.video, { hardwareAcceleration: 'no-preference' });
        this.size(this.video.displayWidth, this.video.displayHeight);
      } else {
        this.wave = wave;
        this.size(1280, 360);
      }
      if (this.audio) {
        this.audioSink = new AudioBufferSink(this.audio);
        // Start the sound device now: the first start can take most of a second.
        void audioContext().resume();
      }
      this.shownTs = this.first;
      this.shownDur = 1 / fps;
      this.state = { ...this.state, duration: this.end - this.first, fps, hardware };
      await this.showAt(this.first, gen);
      if (gen === this.generation) this.set({ ready: true });
    } catch {
      if (gen === this.generation) this.set({ ready: false, error: "This file couldn't be played. It may be damaged. The file hasn't been changed." });
    }
  }

  private async decodesOnCard(track: InputVideoTrack): Promise<boolean> {
    try {
      const config = await track.getDecoderConfig();
      if (!config) return false;
      return (await VideoDecoder.isConfigSupported({ ...config, hardwareAcceleration: 'prefer-hardware' })).supported === true;
    } catch {
      return false;
    }
  }

  /** The canvas matches the picture's shape, at most 1920 wide; the page scales it to fit. */
  private size(w: number, h: number) {
    const scale = Math.min(1, 1920 / w);
    this.canvas.width = Math.max(2, Math.round(w * scale));
    this.canvas.height = Math.max(2, Math.round(h * scale));
  }

  async unload(): Promise<void> {
    this.stop();
    copies.setPlaying('file', false);
    this.generation++;
    this.steps = 0;
    this.seekWanted = null;
    this.shownTs = 0;
    this.image?.close();
    this.image = null;
    this.wave = null;
    this.videoSink = null;
    this.audioSink = null;
    this.video = null;
    this.audio = null;
    const opened = this.opened;
    this.opened = null;
    await opened?.close();
    this.g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.set({ ...EMPTY });
  }

  // ---- showing one frame ----

  private draw(sample: VideoSample) {
    sample.draw(this.g, 0, 0, this.canvas.width, this.canvas.height);
    this.shownTs = sample.timestamp;
    this.shownDur = sample.duration > 0 ? sample.duration : 1 / this.state.fps;
  }

  private drawWave(time: number) {
    const { wave, playhead } = this.colours();
    const { width: w, height: h } = this.canvas;
    this.g.clearRect(0, 0, w, h);
    if (this.wave) {
      this.g.fillStyle = wave;
      const n = this.wave.length;
      for (let x = 0; x < w; x++) {
        const v = this.wave[Math.min(n - 1, Math.floor((x / w) * n))] / 255;
        const bar = Math.max(2, v * h * 0.9);
        this.g.fillRect(x, (h - bar) / 2, 1, bar);
      }
    }
    const d = this.end - this.first;
    this.g.fillStyle = playhead;
    this.g.fillRect(Math.round(d > 0 ? ((time - this.first) / d) * w : 0), 0, 3, h);
  }

  private frameOf(ts: number): number {
    return Math.max(0, Math.round((ts - this.first) * this.state.fps));
  }

  /** Shows the frame at `time` (seconds from the file's start, clamped). */
  private async showAt(time: number, gen: number): Promise<void> {
    const t = Math.min(Math.max(time, this.first), Math.max(this.first, this.end - 1e-6));
    if (this.videoSink) {
      const sample = await this.videoSink.getSample(t);
      if (gen !== this.generation) return void sample?.close();
      if (sample) {
        this.draw(sample);
        sample.close();
      }
      this.set({ time: this.shownTs - this.first, frame: this.frameOf(this.shownTs) });
    } else if (this.audio) {
      if (gen !== this.generation) return;
      this.shownTs = t;
      this.drawWave(t);
      this.set({ time: t - this.first, frame: this.frameOf(t) });
    }
  }

  /** Frame steps asked for and not done yet (+ forwards, - backwards). */
  private steps = 0;

  /** Jumps to a time in seconds from the start. Fast repeated calls (scrubbing) skip to the latest. */
  seek(seconds: number): void {
    if (!this.state.ready || this.state.kind === 'image') return;
    // Preview copies being made wait a moment (copies.ts).
    copies.touch();
    const wasPlaying = this.state.rate;
    this.halt();
    this.steps = 0;
    this.seekWanted = this.first + seconds;
    this.runSeeks(wasPlaying);
  }

  /**
   * One frame forwards or backwards. Each press counts, and each step starts from the frame
   * actually on screen, so variable-rate video steps through every frame in order.
   */
  stepFrame(direction: 1 | -1): void {
    if (!this.state.ready || this.state.kind === 'image') return;
    copies.touch();
    this.halt();
    this.steps += direction;
    this.runSeeks(0);
  }

  /** Stops playback for a seek or step. */
  private halt() {
    if (this.state.rate === 0) return;
    this.stop();
    this.generation++;
    this.set({ rate: 0 });
  }

  /** Works through seeks and steps one at a time, always with the newest request. */
  private runSeeks(resume: number) {
    if (this.seekBusy) return;
    this.seekBusy = true;
    void (async () => {
      try {
        while (this.seekWanted !== null || this.steps !== 0) {
          const gen = this.generation;
          if (this.seekWanted !== null) {
            const target = this.seekWanted;
            this.seekWanted = null;
            await this.showAt(target, gen);
            continue;
          }
          const direction = Math.sign(this.steps);
          this.steps -= direction;
          const target = direction > 0 ? this.shownTs + this.shownDur + 1e-6 : this.shownTs - 1e-6;
          if (target < this.first || target >= this.end) {
            this.steps = 0;
            continue;
          }
          await this.showAt(target, gen);
        }
      } finally {
        this.seekBusy = false;
      }
      if (resume && this.state.rate === 0) this.play(resume);
    })();
  }

  goToStart(): void {
    this.seek(0);
  }

  goToEnd(): void {
    this.seek(Math.max(0, this.end - this.first - 1e-4));
  }

  // ---- playing ----

  /** J/K/L shuttle. */
  shuttle(key: 'j' | 'k' | 'l'): void {
    const r = this.state.rate;
    if (key === 'k') return this.pause();
    if (key === 'l') return this.play(r > 0 ? Math.min(4, r * 2) : 1);
    return this.play(r < 0 ? Math.max(-4, r * 2) : -1);
  }

  toggle(): void {
    if (this.state.rate !== 0) this.pause();
    else this.play(1);
  }

  pause(): void {
    if (this.state.rate === 0) return;
    this.stop();
    this.generation++;
    this.set({ rate: 0 });
  }

  private stop() {
    cancelAnimationFrame(this.raf);
    for (const n of this.audioNodes) {
      try {
        n.stop();
      } catch {
        // Already stopped.
      }
    }
    this.audioNodes = [];
  }

  play(rate = 1): void {
    if (!this.state.ready || this.state.kind === 'image') return;
    this.stop();
    const gen = ++this.generation;
    let from = this.shownTs;
    // At the end, playing forwards starts again from the beginning.
    if (rate > 0 && from + this.shownDur >= this.end - 1e-4) from = this.first;
    if (rate < 0 && from <= this.first + 1e-6) return this.set({ rate: 0 });
    this.set({ rate, dropped: 0, shown: 0 });

    const withSound = rate === 1 && this.audioSink !== null;
    // The clock starts once the first pictures are decoded (begin), so playing never starts by
    // skipping frames.
    let clock: () => number;
    let begin: (go: boolean) => void;
    if (withSound) {
      const ctx = audioContext();
      void ctx.resume();
      let startAt = Number.POSITIVE_INFINITY;
      clock = () => from + Math.max(0, ctx.currentTime - startAt);
      let resolve!: (t: number | null) => void;
      const started = new Promise<number | null>((r) => (resolve = r));
      begin = (go) => {
        if (go) startAt = ctx.currentTime + 0.08;
        resolve(go ? startAt : null);
      };
      void this.pumpAudio(gen, ctx, from, started);
    } else {
      let started: number | null = null;
      clock = () => from + (started === null ? 0 : ((performance.now() - started) / 1000) * rate);
      begin = (go) => {
        if (go) started = performance.now();
      };
    }
    if (rate > 0) void this.playForward(gen, from, clock, begin);
    else {
      begin(true);
      this.playBackward(gen, clock);
    }
  }

  private async pumpAudio(gen: number, ctx: AudioContext, from: number, started: Promise<number | null>) {
    const startAt = await started;
    if (startAt === null || gen !== this.generation) return;
    for await (const { buffer, timestamp } of this.audioSink!.buffers(from)) {
      if (gen !== this.generation) break;
      const node = ctx.createBufferSource();
      node.buffer = buffer;
      node.connect(previewOutput());
      const when = startAt + (timestamp - from);
      if (when >= ctx.currentTime) node.start(when);
      else if (when + buffer.duration > ctx.currentTime) node.start(ctx.currentTime, ctx.currentTime - when);
      this.audioNodes.push(node);
      node.onended = () => {
        this.audioNodes = this.audioNodes.filter((n) => n !== node);
      };
      // Stay about a second ahead of what's playing.
      while (gen === this.generation && timestamp - from - (ctx.currentTime - startAt) > 1) await new Promise((r) => setTimeout(r, 100));
    }
  }

  private async playForward(gen: number, from: number, clock: () => number, begin: (go: boolean) => void) {
    if (!this.videoSink) {
      begin(true);
      // Sound only: move the playhead along the waveform.
      const tick = () => {
        if (gen !== this.generation) return;
        const t = clock();
        if (t >= this.end) return this.finish(gen, this.end);
        this.shownTs = t;
        this.drawWave(t);
        this.set({ time: t - this.first, frame: this.frameOf(t) });
        this.raf = requestAnimationFrame(tick);
      };
      this.raf = requestAnimationFrame(tick);
      return;
    }
    const frames = this.videoSink.samples(from);
    const queue: VideoSample[] = [];
    let done = false;
    let shown = 0;
    let dropped = 0;
    const pump = async () => {
      while (!done && gen === this.generation && queue.length < 4) {
        const next = await frames.next();
        if (next.done || gen !== this.generation) {
          done = true;
          next.value?.close();
          break;
        }
        queue.push(next.value);
      }
    };
    let pumping: Promise<void> | null = pump();
    const tick = () => {
      if (gen !== this.generation) return cleanup();
      const t = clock();
      let latest: VideoSample | null = null;
      while (queue.length > 0 && queue[0].timestamp <= t + 0.004) {
        if (latest) {
          latest.close();
          dropped++;
        }
        latest = queue.shift()!;
      }
      if (latest) {
        this.draw(latest);
        latest.close();
        shown++;
        this.set({ time: this.shownTs - this.first, frame: this.frameOf(this.shownTs), shown, dropped });
      }
      if (!pumping) pumping = pump().finally(() => (pumping = null));
      if (done && queue.length === 0) return this.finish(gen, this.shownTs);
      this.raf = requestAnimationFrame(tick);
    };
    const cleanup = () => {
      done = true;
      for (const s of queue.splice(0)) s.close();
      void frames.return(undefined);
    };
    await pumping;
    pumping = null;
    begin(gen === this.generation);
    if (gen === this.generation) this.raf = requestAnimationFrame(tick);
    else cleanup();
  }

  private playBackward(gen: number, clock: () => number) {
    let busy = false;
    const tick = () => {
      if (gen !== this.generation) return;
      const t = clock();
      if (t <= this.first) {
        void this.showAt(this.first, gen).then(() => this.finish(gen, this.first));
        return;
      }
      if (!busy) {
        busy = true;
        void this.showAt(t, gen).finally(() => (busy = false));
      }
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  private finish(gen: number, at: number) {
    if (gen !== this.generation) return;
    this.stop();
    this.generation++;
    this.shownTs = Math.min(at, this.end);
    this.set({ rate: 0, time: this.shownTs - this.first });
  }
}
