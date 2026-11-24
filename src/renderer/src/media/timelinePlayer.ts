import { AudioBufferSink, VideoSampleSink, type VideoSample, type WrappedAudioBuffer } from 'mediabunny';
import { FRAME_BLACK } from '../../../shared/frame';
import { MAX_IMAGE_BYTES } from '../../../shared/media';
import { onlyMixerChanged, pictureFade } from '../../../shared/mix';
import type { Project } from '../../../shared/project';
import { clipAt, clipEnd, fps as projectFps, mediaOf, sourceSeconds, timelineEnd, type Clip } from '../../../shared/timeline';
import { MixGraph } from './mixGraph';
import { audioContext, previewOutput } from './player';
import { openInput, readWhole, type OpenedInput } from './source';

// Plays the timeline (Phase 0 plan, section 10), the same way the one-file player works:
// - pictures are decoded on the graphics card where it can, and drawn straight to the canvas;
// - with sound, the sound's clock leads, and the picture shows whichever frame belongs then;
// - each timeline frame shows the source frame closest to it, so 29.97, 30 and 60 fps clips mix.
// The next clip is opened and its first frame decoded before the current one ends, so there's
// no gap or jump between clips.
// Sound goes through the mixer (mixGraph.ts): each clip's level and fades, its track's fader, and
// the master fader. Picture fades darken the frame towards black as it's drawn.

type Media = Project['media'][number];

export interface TimelineState {
  /** There's something on the timeline, and the frame at the playhead is drawn. */
  ready: boolean;
  /** The playhead, in timeline frames. */
  frame: number;
  /** The frame after the last clip. */
  end: number;
  fps: number;
  /** 0 when paused; 1, 2, 4 forwards; -1, -2, -4 backwards. */
  rate: number;
  /** The media whose picture is showing (null for a gap). */
  media: string | null;
  /** The media whose sound is at the playhead (null for none). */
  audioMedia: string | null;
  shown: number;
  dropped: number;
}

interface Source {
  key: string;
  opened: OpenedInput;
  video: VideoSampleSink | null;
  audio: AudioBufferSink | null;
  first: number;
  /** The source's frame rate, for finding the closest frame. */
  sourceFps: number | null;
  leases: number;
  used: number;
}

/** Media files opened for the timeline, a few at a time: the least recently used close first. */
class SourcePool {
  private sources = new Map<string, Promise<Source | null>>();
  private stills = new Map<string, Promise<ImageBitmap | null>>();
  private closed = false;
  private static readonly KEEP = 8;

  private key = (m: Media) => `${m.id}|${m.path}`;

  /** Opens (or reuses) a file. Call release() when done with it. */
  async acquire(m: Media): Promise<Source | null> {
    const key = this.key(m);
    let p = this.sources.get(key);
    if (!p) {
      p = this.open(m, key);
      this.sources.set(key, p);
    }
    const s = await p;
    if (!s) return null;
    s.leases++;
    s.used = performance.now();
    return s;
  }

  release(s: Source | null) {
    if (!s) return;
    s.leases = Math.max(0, s.leases - 1);
    void this.trim();
  }

  private async open(m: Media, key: string): Promise<Source | null> {
    try {
      const opened = await openInput(m.path);
      if (this.closed) return void (await opened.close()), null;
      const v = await opened.input.getPrimaryVideoTrack();
      let a = await opened.input.getPrimaryAudioTrack();
      if (a && !(await a.canDecode())) a = null;
      const rate = m.video?.frameRate;
      return {
        key,
        opened,
        video: v && m.kind === 'video' ? new VideoSampleSink(v, { hardwareAcceleration: 'prefer-hardware' }) : null,
        audio: a ? new AudioBufferSink(a) : null,
        first: await opened.input.getFirstTimestamp(),
        sourceFps: rate ? rate.num / rate.den : null,
        leases: 0,
        used: performance.now(),
      };
    } catch {
      this.sources.delete(key);
      return null;
    }
  }

  still(m: Media): Promise<ImageBitmap | null> {
    const key = this.key(m);
    let p = this.stills.get(key);
    if (!p) {
      p = readWhole(m.path, MAX_IMAGE_BYTES)
        .then((bytes) => createImageBitmap(new Blob([bytes])))
        .catch(() => {
          this.stills.delete(key);
          return null;
        });
      this.stills.set(key, p);
    }
    return p;
  }

  /** Closes the least recently used files beyond the few kept open. */
  private async trim() {
    const all = (await Promise.all(this.sources.values())).filter((s): s is Source => !!s);
    if (all.length <= SourcePool.KEEP) return;
    const idle = all.filter((s) => s.leases === 0).sort((a, b) => a.used - b.used);
    for (const s of idle.slice(0, all.length - SourcePool.KEEP)) await this.close(s.key);
  }

  private async close(key: string) {
    const p = this.sources.get(key);
    this.sources.delete(key);
    const s = await p;
    await s?.opened.close();
  }

  /** Closes the files no longer in the project (or now at another path). */
  async keepOnly(project: Project) {
    const keys = new Set(project.media.map(this.key));
    for (const key of [...this.sources.keys()]) if (!keys.has(key)) await this.close(key);
    for (const [key, p] of [...this.stills]) {
      if (keys.has(key)) continue;
      this.stills.delete(key);
      (await p)?.close();
    }
  }

  async closeAll() {
    this.closed = true;
    for (const key of [...this.sources.keys()]) await this.close(key);
    for (const p of this.stills.values()) (await p)?.close();
    this.stills.clear();
  }
}

/** One stretch of the video track: a clip, or a gap. */
interface Segment {
  start: number;
  end: number;
  clip: Clip | null;
}

/** A picture to show from a timeline frame on, until the next one. */
interface Entry {
  frame: number;
  sample: VideoSample | null;
  still: ImageBitmap | null;
  media: string | null;
  drawn: boolean;
  /** How bright it was last drawn (fades), so a still is drawn again as it fades. */
  fade?: number;
}

export class TimelinePlayer {
  private project: Project | null = null;
  private ready = new Set<string>();
  private readyKey = '';
  private state: TimelineState = { ready: false, frame: 0, end: 0, fps: 30, rate: 0, media: null, audioMedia: null, shown: 0, dropped: 0 };
  private pool = new SourcePool();
  private readonly g: CanvasRenderingContext2D;
  private generation = 0;
  private raf = 0;
  private audioNodes: AudioBufferSourceNode[] = [];
  private seekBusy = false;
  private wanted: { frame: number; project: Project | null } | null = null;
  /** While an edge is being trimmed: the playhead to go back to afterwards. */
  private previewFrom: number | null = null;
  private disposed = false;
  private mix: MixGraph | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly onState: (s: TimelineState) => void,
  ) {
    this.g = canvas.getContext('2d', { desynchronized: true })!;
  }

  get current(): TimelineState {
    return this.state;
  }

  private mixer(): MixGraph {
    if (!this.mix) {
      this.mix = new MixGraph(audioContext(), previewOutput());
      if (this.project) this.mix.apply(this.project);
    }
    return this.mix;
  }

  /** How loud the sound is right now, for the meters: the loudest recent sample of each track and the master. */
  levels(): { master: number; tracks: Record<string, number> } | null {
    return this.mix?.peaks() ?? null;
  }

  private set(patch: Partial<TimelineState>) {
    this.state = { ...this.state, ...patch };
    this.onState(this.state);
  }

  /**
   * The project to play, and which of its media files can be used now (offline and changed files
   * show as black until they're found). Playback carries on from the same frame after an edit.
   */
  setProject(project: Project, ready: Set<string>): void {
    const before = this.project;
    const key = [...ready].sort().join('|');
    const same = before === project && key === this.readyKey;
    // Moving a fader changes the sound at once, without stopping or starting again.
    const mixOnly = !!before && key === this.readyKey && onlyMixerChanged(before, project);
    this.project = project;
    this.mix?.apply(project);
    this.ready = ready;
    this.readyKey = key;
    const s = project.settings;
    const scale = Math.min(1, 1920 / s.width);
    const w = Math.round(s.width * scale);
    const h = Math.round(s.height * scale);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    void this.pool.keepOnly(project);
    const end = timelineEnd(project);
    const frame = Math.min(this.previewFrom ?? this.state.frame, Math.max(0, end - 1));
    this.previewFrom = null;
    this.set({ end, fps: projectFps(project), ready: end > 0, frame });
    if (same || mixOnly) return;
    if (this.state.rate !== 0) this.play(this.state.rate);
    else this.seekFrame(frame);
  }

  async dispose(): Promise<void> {
    this.disposed = true;
    this.stop();
    this.generation++;
    await this.pool.closeAll();
  }

  // ---- showing one frame ----

  private black() {
    this.g.fillStyle = FRAME_BLACK;
    this.g.fillRect(0, 0, this.canvas.width, this.canvas.height);
  }

  /** Draws a picture as large as fits, in the middle, with black around it if its shape differs. */
  private fit(w: number, h: number): [number, number, number, number] {
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    const scale = Math.min(cw / w, ch / h);
    const dw = Math.round(w * scale);
    const dh = Math.round(h * scale);
    return [Math.round((cw - dw) / 2), Math.round((ch - dh) / 2), dw, dh];
  }

  /** How bright the picture is at a frame (picture fades). */
  private fadeAt(project: Project, frame: number): number {
    const clip = clipAt(project, 'video', frame);
    return clip ? pictureFade(clip, frame) : 1;
  }

  private drawEntry(e: Entry, fade = 1) {
    this.drawPicture(e);
    e.fade = fade;
    if (fade < 1 && (e.sample || e.still)) {
      // Fading towards black: black drawn over the frame, as see-through as the picture is bright.
      this.g.globalAlpha = 1 - fade;
      this.black();
      this.g.globalAlpha = 1;
    }
  }

  private drawPicture(e: Entry) {
    if (e.sample) {
      const [x, y, w, h] = this.fit(e.sample.displayWidth, e.sample.displayHeight);
      if (w !== this.canvas.width || h !== this.canvas.height) this.black();
      e.sample.draw(this.g, x, y, w, h);
    } else if (e.still) {
      const [x, y, w, h] = this.fit(e.still.width, e.still.height);
      this.black();
      this.g.drawImage(e.still, x, y, w, h);
    } else this.black();
  }

  private usable(project: Project, clip: Clip | undefined): Media | null {
    if (!clip || !this.ready.has(clip.media)) return null;
    return mediaOf(project, clip) ?? null;
  }

  /** Which media's picture and sound are at a frame. */
  private mediaAt(project: Project, frame: number): { media: string | null; audioMedia: string | null } {
    return { media: this.usable(project, clipAt(project, 'video', frame))?.id ?? null, audioMedia: clipAt(project, 'audio', frame)?.media ?? null };
  }

  /** The picture at one timeline frame. */
  private async entryAt(project: Project, frame: number): Promise<Entry> {
    const clip = clipAt(project, 'video', frame);
    const m = this.usable(project, clip);
    const entry: Entry = { frame, sample: null, still: null, media: m?.id ?? null, drawn: false };
    if (!m || !clip) return entry;
    if (m.kind === 'image') {
      entry.still = await this.pool.still(m);
      return entry;
    }
    const src = await this.pool.acquire(m);
    try {
      if (src?.video) entry.sample = await src.video.getSample(src.first + sourceSeconds(project, clip, frame, src.sourceFps));
    } catch {
      // A damaged part of a file shows as black.
    } finally {
      this.pool.release(src);
    }
    return entry;
  }

  private async showFrame(frame: number, gen: number, project: Project, preview = false) {
    const e = await this.entryAt(project, frame);
    if (gen !== this.generation || this.disposed) return void e.sample?.close();
    this.drawEntry(e, this.fadeAt(project, frame));
    e.sample?.close();
    // A trim preview shows another frame without moving the playhead, and a newer seek already
    // waiting has moved it on.
    if (!preview && this.wanted === null) this.set({ frame, media: e.media, audioMedia: clipAt(project, 'audio', frame)?.media ?? null });
  }

  /** Moves the playhead to a frame. Fast repeated calls (scrubbing) skip to the latest. */
  /**
   * Moves the playhead. Not limited to the current end: a seek can be made just before an edit
   * that makes the timeline longer (the start of clips just dropped).
   */
  seekFrame(frame: number): void {
    if (!this.project) return;
    const resume = this.state.rate;
    this.halt();
    this.previewFrom = null;
    const target = Math.max(0, Math.round(frame));
    // The playhead moves at once; the picture follows as soon as it's decoded.
    if (target !== this.state.frame) this.set({ frame: target, ...this.mediaAt(this.project, target) });
    this.wanted = { frame: target, project: null };
    this.runSeeks(resume);
  }

  /**
   * Shows a frame of a project that isn't the timeline yet (the edge being trimmed), without
   * moving the playhead. endPreview() goes back to the playhead.
   */
  showPreview(project: Project, frame: number): void {
    this.halt();
    this.previewFrom ??= this.state.frame;
    this.wanted = { frame, project };
    this.runSeeks(0);
  }

  endPreview(): void {
    if (this.previewFrom === null) return;
    const back = this.previewFrom;
    this.previewFrom = null;
    this.seekFrame(back);
  }

  stepFrame(direction: 1 | -1): void {
    const next = this.state.frame + direction;
    if (next < 0 || next > this.state.end - 1) return;
    this.seekFrame(next);
  }

  goToStart(): void {
    this.seekFrame(0);
  }

  goToEnd(): void {
    this.seekFrame(this.state.end - 1);
  }

  private halt() {
    if (this.state.rate === 0) return;
    this.stop();
    this.generation++;
    this.set({ rate: 0 });
  }

  private runSeeks(resume: number) {
    if (this.seekBusy) return;
    this.seekBusy = true;
    void (async () => {
      try {
        while (this.wanted && this.project) {
          const { frame, project } = this.wanted;
          this.wanted = null;
          await this.showFrame(frame, this.generation, project ?? this.project, project !== null);
        }
      } finally {
        this.seekBusy = false;
      }
      if (resume && this.state.rate === 0) this.play(resume);
    })();
  }

  // ---- playing ----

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
    const project = this.project;
    if (!project || !this.state.ready) return;
    this.stop();
    // A seek still waiting is overtaken: playing starts from the playhead, which it already moved.
    this.wanted = null;
    const gen = ++this.generation;
    const end = this.state.end;
    const f = this.state.fps;
    let from = this.state.frame;
    if (rate > 0 && from >= end - 1) from = 0;
    if (rate < 0 && from <= 0) return this.set({ rate: 0 });
    this.set({ rate, shown: 0, dropped: 0 });
    // The clock starts only once the first pictures are decoded (begin), so playback never starts
    // by skipping frames: decoding starts at the keyframe before the playhead, which can take a
    // moment in 4K. Until then the paused frame stays on screen.
    let clock: () => number;
    let begin: (go: boolean) => void;
    if (rate === 1) {
      const ctx = audioContext();
      void ctx.resume();
      let startAt = Number.POSITIVE_INFINITY;
      clock = () => from / f + Math.max(0, ctx.currentTime - startAt);
      let resolve!: (t: number | null) => void;
      const started = new Promise<number | null>((r) => (resolve = r));
      begin = (go) => {
        if (go) startAt = ctx.currentTime + 0.1;
        resolve(go ? startAt : null);
      };
      void this.pumpAudio(gen, project, ctx, from, started);
    } else {
      let started: number | null = null;
      clock = () => from / f + (started === null ? 0 : ((performance.now() - started) / 1000) * rate);
      begin = (go) => {
        if (go) started = performance.now();
      };
    }
    if (rate > 0) void this.playForward(gen, project, from, clock, begin);
    else {
      begin(true);
      this.playBackward(gen, project, clock);
    }
  }

  /** The video track from a frame on, as clips and gaps. */
  private segments(project: Project, from: number): Segment[] {
    const out: Segment[] = [];
    const end = timelineEnd(project);
    let pos = from;
    const clips = (project.tracks.find((t) => t.kind === 'video')?.clips ?? []).filter((c) => clipEnd(c) > from).sort((a, b) => a.at - b.at);
    for (const c of clips) {
      if (c.at > pos) out.push({ start: pos, end: c.at, clip: null });
      out.push({ start: Math.max(pos, c.at), end: clipEnd(c), clip: c });
      pos = clipEnd(c);
    }
    if (pos < end) out.push({ start: pos, end, clip: null });
    return out;
  }

  /**
   * Starts decoding one stretch of the timeline, and returns its pictures one by one. Started
   * for the next clip while the current one plays, so its first frame is ready in time.
   */
  private startSegment(project: Project, seg: Segment): { next: () => Promise<Entry | null>; close: () => void } {
    const m = this.usable(project, seg.clip ?? undefined);
    const clip = seg.clip;
    if (!m || !clip || m.kind === 'image') {
      let given = false;
      const still = m && m.kind === 'image' ? this.pool.still(m) : Promise.resolve(null);
      return {
        next: async () => {
          if (given) return null;
          given = true;
          return { frame: seg.start, sample: null, still: await still, media: m?.id ?? null, drawn: false };
        },
        close: () => {},
      };
    }
    const f = projectFps(project);
    let src: Source | null = null;
    let it: AsyncGenerator<VideoSample, void, unknown> | null = null;
    let pending: Entry | null = null;
    let finished = false;
    let given = 0;
    const ready = (async () => {
      src = await this.pool.acquire(m);
      if (!src?.video) return;
      const half = src.sourceFps ? 0.5 / src.sourceFps : 0;
      const from = src.first + sourceSeconds(project, clip, seg.start, src.sourceFps) - (src.sourceFps ? 1 / src.sourceFps : 0.05);
      const to = src.first + (clip.in + (seg.end - clip.at)) / f + half;
      it = src.video.samples(Math.max(src.first, from), to);
    })();
    // The first timeline frame at which a source sample is the closest one.
    const frameOf = (ts: number, first: number, half: number) => Math.max(seg.start, Math.ceil(clip.at - clip.in + (ts - first - half) * f - 1e-6));
    let firstDecode: Promise<IteratorResult<VideoSample, void>> | null = null;
    const pull = async (): Promise<IteratorResult<VideoSample, void> | null> => {
      await ready;
      if (!it) return null;
      if (firstDecode) {
        const r = firstDecode;
        firstDecode = null;
        return r;
      }
      return it.next();
    };
    // Decode the first frame straight away.
    firstDecode = ready.then(() => (it ? it.next() : { done: true, value: undefined }));
    const next = async (): Promise<Entry | null> => {
      while (!finished) {
        const r = await pull().catch(() => null);
        const s = src as Source | null;
        if (!r || r.done || !s) {
          finished = true;
          break;
        }
        const half = s.sourceFps ? 0.5 / s.sourceFps : 0;
        const at = frameOf(r.value.timestamp, s.first, half);
        if (at >= seg.end) {
          r.value.close();
          finished = true;
          break;
        }
        const entry: Entry = { frame: at, sample: r.value, still: null, media: m.id, drawn: false };
        if (pending && at <= pending.frame) {
          // A faster source: this sample is closer to the frame than the one before it.
          pending.sample?.close();
          pending = entry;
          continue;
        }
        const out = pending;
        pending = entry;
        if (out) {
          given++;
          return out;
        }
      }
      const last = pending;
      pending = null;
      if (last) {
        given++;
        return last;
      }
      // A file that gave no pictures here shows black, once.
      if (given++ === 0) return { frame: seg.start, sample: null, still: null, media: null, drawn: false };
      return null;
    };
    return {
      next,
      close: () => {
        finished = true;
        pending?.sample?.close();
        pending = null;
        void firstDecode?.then((r) => r && !r.done && r.value.close()).catch(() => {});
        void ready.then(() => it?.return(undefined)).catch(() => {});
        void ready.then(() => this.pool.release(src));
      },
    };
  }

  private async playForward(gen: number, project: Project, from: number, clock: () => number, begin: (go: boolean) => void) {
    const f = this.state.fps;
    const end = this.state.end;
    const segs = this.segments(project, from);
    let index = 0;
    let current = segs.length ? this.startSegment(project, segs[0]) : null;
    let upcoming = segs.length > 1 ? this.startSegment(project, segs[1]) : null;
    const queue: Entry[] = [];
    let done = segs.length === 0;
    let shown = 0;
    let dropped = 0;
    const live = () => gen === this.generation && !this.disposed;
    const pump = async () => {
      while (!done && live() && queue.length < 6 && current) {
        const e = await current.next();
        if (!live()) return void e?.sample?.close();
        if (e) {
          queue.push(e);
          continue;
        }
        current.close();
        index++;
        current = upcoming;
        upcoming = index + 1 < segs.length ? this.startSegment(project, segs[index + 1]) : null;
        if (!current) done = true;
      }
    };
    let pumping: Promise<void> | null = pump();
    const cleanup = () => {
      done = true;
      for (const e of queue.splice(0)) e.sample?.close();
      current?.close();
      upcoming?.close();
    };
    let lastFrame = -1;
    const tick = () => {
      if (!live()) return cleanup();
      const now = Math.floor(clock() * f + 1e-6);
      if (now >= end) {
        cleanup();
        return this.finish(gen, end - 1);
      }
      while (queue.length > 1 && queue[1].frame <= now) {
        const old = queue.shift()!;
        if (!old.drawn) dropped++;
        old.sample?.close();
      }
      const head = queue[0];
      const fade = head && head.frame <= now ? this.fadeAt(project, now) : 1;
      if (head && head.frame <= now && (!head.drawn || head.fade !== fade)) {
        this.drawEntry(head, fade);
        if (!head.drawn) shown++;
        head.drawn = true;
      }
      if (now !== lastFrame) {
        lastFrame = now;
        this.set({ frame: Math.max(from, now), media: head?.media ?? null, audioMedia: clipAt(project, 'audio', now)?.media ?? null, shown, dropped });
      }
      if (!pumping) pumping = pump().finally(() => (pumping = null));
      this.raf = requestAnimationFrame(tick);
    };
    await pumping;
    pumping = null;
    begin(live());
    if (live()) this.raf = requestAnimationFrame(tick);
    else cleanup();
  }

  private playBackward(gen: number, project: Project, clock: () => number) {
    const f = this.state.fps;
    let busy = false;
    const tick = () => {
      if (gen !== this.generation) return;
      const now = Math.floor(clock() * f + 1e-6);
      if (now <= 0) {
        void this.showFrame(0, gen, project).then(() => this.finish(gen, 0));
        return;
      }
      if (!busy) {
        busy = true;
        void this.showFrame(now, gen, project).finally(() => (busy = false));
      }
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  /**
   * Schedules the audio track's sound about a second ahead of what's playing, from when the
   * picture is ready to start (`started`: null if playback stopped first).
   */
  private async pumpAudio(gen: number, project: Project, ctx: AudioContext, from: number, started: Promise<number | null>) {
    const f = projectFps(project);
    const fromT = from / f;
    const track = project.tracks.find((t) => t.kind === 'audio');
    if (!track) return;
    const startAt = await started;
    if (startAt === null || gen !== this.generation) return;
    const mix = this.mixer();
    const clips = track.clips.filter((c) => clipEnd(c) > from).sort((a, b) => a.at - b.at);
    for (const c of clips) {
      const m = this.usable(project, c);
      if (!m || gen !== this.generation) continue;
      const src = await this.pool.acquire(m);
      try {
        if (!src?.audio || gen !== this.generation) continue;
        const segStart = Math.max(from, c.at);
        const clipStartT = segStart / f;
        const clipEndT = clipEnd(c) / f;
        const srcStart = src.first + (c.in + segStart - c.at) / f;
        const srcEnd = src.first + c.out / f;
        // Wait until this clip is within a second of playing.
        while (gen === this.generation && clipStartT - fromT - (ctx.currentTime - startAt) > 1) await new Promise((r) => setTimeout(r, 100));
        const buffers: AsyncGenerator<WrappedAudioBuffer, void, unknown> = src.audio.buffers(srcStart, srcEnd);
        for await (const { buffer, timestamp } of buffers) {
          if (gen !== this.generation) break;
          const tl = (c.at - c.in) / f + (timestamp - src.first);
          let offset = Math.max(0, clipStartT - tl);
          let begin = tl + offset;
          const stopAt = Math.min(tl + buffer.duration, clipEndT);
          let when = startAt + (begin - fromT);
          if (when < ctx.currentTime) {
            const late = ctx.currentTime - when;
            offset += late;
            begin += late;
            when = ctx.currentTime;
          }
          if (stopAt - begin > 0.0005) {
            const node = ctx.createBufferSource();
            node.buffer = buffer;
            const level = mix.clipInput(project, track.id, c, when, begin - c.at / f, stopAt - begin);
            node.connect(level);
            node.start(when, offset, stopAt - begin);
            this.audioNodes.push(node);
            node.onended = () => {
              this.audioNodes = this.audioNodes.filter((n) => n !== node);
              level.disconnect();
            };
          }
          while (gen === this.generation && tl - fromT - (ctx.currentTime - startAt) > 1) await new Promise((r) => setTimeout(r, 100));
        }
      } catch {
        // A damaged stretch of sound is skipped.
      } finally {
        this.pool.release(src);
      }
    }
  }

  private finish(gen: number, at: number) {
    if (gen !== this.generation) return;
    this.stop();
    this.generation++;
    this.set({ rate: 0, frame: Math.max(0, at) });
  }
}
