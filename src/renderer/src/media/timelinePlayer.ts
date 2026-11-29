import { AudioBufferSink, VideoSampleSink, type VideoSample } from 'mediabunny';
import { MAX_IMAGE_BYTES } from '../../../shared/media';
import { onlyMixerChanged } from '../../../shared/mix';
import { layerAlpha } from '../../../shared/layers';
import type { Project } from '../../../shared/project';
import { speedOf, clipEnd, clipOn, clipsOn, fps as projectFps, laneClips, layersAt, mediaOf, sourceSeconds, timelineEnd, type Clip, type Track } from '../../../shared/timeline';
import { tracksOf } from '../../../shared/tracks';
import { captionLayers, drawLayers, trackLayer, type Layer, type TrackPicture } from './draw';
import { captionFontsReady, hasCaptions } from './captions';
import { captionsAt } from '../../../shared/captions';
import { setColourBypass } from './colour';
import { hasTitles, titleFontsReady } from './titles';
import { clipSound } from './clipSound';
import { copies } from './copies';
import { isRolling } from '../../../shared/titles';
import { MixGraph } from './mixGraph';
import { audioContext, previewOutput } from './player';
import { openInput, readWhole, type OpenedInput } from './source';
import { luts } from './luts';
import { sampleSize } from '../../../shared/scopes';

// Plays the timeline (Phase 0 plan, section 10), the same way the one-file player works:
// - pictures are decoded on the graphics card where it can, and drawn straight to the canvas;
// - with sound, the sound's clock leads, and the picture shows whichever frame belongs then;
// - each timeline frame shows the source frame closest to it, so 29.97, 30 and 60 fps clips mix.
// The next clip is opened and its first frame decoded before the current one ends, so there's
// no gap or jump between clips.
// Sound goes through the mixer (mixGraph.ts): each clip's level and fades, its track's fader and
// pan, and the master fader. Every sound track plays at once.
// Every picture track that isn't hidden is decoded at once, and drawn from the bottom layer up
// (draw.ts, shared with the export). A picture fade makes its layer see-through: on the bottom
// layer it fades to black, on a higher one to the layers below.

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
  /** The preview copy the picture comes from, when there's one (stop 2g); the sound is always the original's. */
  copy: OpenedInput | null;
  video: VideoSampleSink | null;
  audio: AudioBufferSink | null;
  /** The file's first timestamp: timeline times are counted from it (for the sound, and the original's picture). */
  first: number;
  /** The same moment in the picture's file: in a copy, the time the original's frames have there. */
  vfirst: number;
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

  // A copy that's become ready opens afresh: the picture comes from it from then on.
  private key = (m: Media) => `${m.id}|${m.path}|${copies.readyPath(m) ?? ''}`;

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
      // The picture from the preview copy, if there's one (never for the export: exporter.ts).
      const copyPath = m.kind === 'video' ? copies.readyPath(m) : null;
      const copy = copyPath ? await openInput(copyPath).catch(() => null) : null;
      const ov = await opened.input.getPrimaryVideoTrack();
      const cv = copy ? await copy.input.getPrimaryVideoTrack() : null;
      const v = cv ?? ov;
      let a = await opened.input.getPrimaryAudioTrack();
      if (a && !(await a.canDecode())) a = null;
      const rate = m.video?.frameRate;
      const first = await opened.input.getFirstTimestamp();
      // A copy's frames have the original's times, counted from wherever its first frame is.
      const vfirst = cv && ov ? first - (await ov.getFirstTimestamp()) + (await cv.getFirstTimestamp()) : first;
      return {
        key,
        opened,
        copy: cv ? copy : (await copy?.close(), null),
        video: v && m.kind === 'video' ? new VideoSampleSink(v, { hardwareAcceleration: 'prefer-hardware' }) : null,
        audio: a ? new AudioBufferSink(a) : null,
        first,
        vfirst,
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

  /** The files the project uses now (keepOnly): one no longer wanted closes as soon as nothing plays from it. */
  private wanted: Set<string> | null = null;

  /** Closes files no longer wanted once let go of, and the least recently used beyond the few kept open. */
  private async trim() {
    if (this.wanted) for (const s of (await Promise.all(this.sources.values())).filter((x): x is Source => !!x)) if (s.leases === 0 && !this.wanted.has(s.key)) await this.close(s.key);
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
    await s?.copy?.close();
  }

  /** Closes the files no longer in the project (or now at another path). */
  async keepOnly(project: Project) {
    const keys = new Set(project.media.map(this.key));
    this.wanted = keys;
    for (const key of [...this.sources.keys()]) {
      if (keys.has(key)) continue;
      // A file being played from stays open until it's let go of (a preview copy that's just become
      // ready takes over at the next play or jump, never in the middle): trim() closes it then.
      const s = await this.sources.get(key);
      if (s && s.leases > 0) continue;
      await this.close(key);
    }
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
  /** The clip it's from (null for a gap). */
  clip: Clip | null;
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
  /** The preview's quality (stop 2g): how big the picture is drawn, as part of its usual size. Never the export. */
  private quality = 1;
  /** Before and after (stop 3a): where the line is, 0 to 1 across, with no colour to its left. Null: off. */
  private compare: number | null = null;
  /** Which media have a preview copy ready, so a new one shows straight away. */
  private copyKey = '';
  private unsubscribe: () => void;
  private unsubscribeLuts: () => void;
  /** The scopes (stop 3c): a small copy of each frame drawn, made on the graphics card, while the Scopes tab is open. */
  private scope: { canvas: HTMLCanvasElement; g: CanvasRenderingContext2D; n: number; want: boolean } | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly onState: (s: TimelineState) => void,
  ) {
    this.g = canvas.getContext('2d', { desynchronized: true })!;
    this.unsubscribe = copies.subscribe(() => this.copiesChanged());
    // A LUT that has been read (stop 3b): the paused picture is drawn again with it.
    this.unsubscribeLuts = luts.subscribe(() => {
      if (this.project && this.state.rate === 0 && this.state.ready) this.seekFrame(this.state.frame);
    });
  }

  /** A preview copy became ready (or went, with Clear cache): the paused picture is drawn again from it. */
  private copiesChanged() {
    if (!this.project) return;
    const key = this.project.media.map((m) => copies.readyPath(m) ?? '').join('|');
    if (key === this.copyKey) return;
    this.copyKey = key;
    void this.pool.keepOnly(this.project);
    if (this.state.rate === 0 && this.state.ready) this.seekFrame(this.state.frame);
  }

  /** Before and after: the picture without colour settings left of `split` (0 to 1 across), with them to its right. Null turns it off. Never the export. */
  setCompare(split: number | null): void {
    const v = split === null ? null : Math.min(1, Math.max(0, split));
    if (v === this.compare) return;
    this.compare = v;
    if (this.project && this.state.rate === 0) this.seekFrame(this.state.frame);
  }

  /** Full (1), Half (0.5) or Quarter (0.25): smaller is smoother on a slower PC. */
  setQuality(scale: number): void {
    if (scale === this.quality) return;
    this.quality = scale;
    if (this.project) {
      this.resize(this.project);
      if (this.state.rate === 0) this.seekFrame(this.state.frame);
    }
  }

  private resize(project: Project) {
    const s = project.settings;
    const scale = Math.min(1, 1920 / s.width) * this.quality;
    const w = Math.max(2, Math.round(s.width * scale));
    const h = Math.max(2, Math.round(s.height * scale));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  get current(): TimelineState {
    return this.state;
  }

  /** The Scopes tab opened or closed: while it's open, each frame drawn is copied, small, for it to read. */
  watchScopes(on: boolean): void {
    if (!on) {
      this.scope = null;
      return;
    }
    if (this.scope) return;
    const canvas = document.createElement('canvas');
    // Not willReadFrequently: the copy is made on the graphics card, and only the small copy is read back.
    this.scope = { canvas, g: canvas.getContext('2d')!, n: 0, want: true };
    // The frame showing now, drawn again so it's copied.
    if (this.project && this.state.ready && this.state.rate === 0) this.seekFrame(this.state.frame);
  }

  /**
   * The small copy of the last frame drawn, as a picture kept on the graphics card (read back by
   * the scopes' worker, never here), and how many frames have been copied; null if none is newer
   * than copy `since`.
   */
  /** While playing, the scopes ask for the next frame drawn when they're ready for it; only that one is copied. */
  wantScopeFrame(): void {
    if (this.scope) this.scope.want = true;
  }

  scopeFrame(since = 0): { n: number; bitmap: Promise<ImageBitmap> } | null {
    const s = this.scope;
    if (!s || s.n === 0 || s.n === since) return null;
    return { n: s.n, bitmap: createImageBitmap(s.canvas) };
  }

  /**
   * The frame's small copy for the scopes. Usually the preview's picture, made smaller; with Before
   * and after on, the layers are drawn again, small, so the copy never has the "before" half in it
   * (the preview's picture is only copied when the graphics card gets to it, after that half is drawn).
   */
  private copyForScopes(layers: readonly Layer[], project: Project) {
    const s = this.scope;
    // While playing, only the frames the scopes have asked for; when paused, every frame drawn.
    if (!s || (this.state.rate !== 0 && !s.want)) return;
    s.want = false;
    const size = sampleSize(this.canvas.width, this.canvas.height);
    if (s.canvas.width !== size.width || s.canvas.height !== size.height) {
      s.canvas.width = size.width;
      s.canvas.height = size.height;
    }
    drawLayers(s.g, size.width, size.height, layers, project.settings.width, project.settings.height);
    s.n++;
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
    // Preview copies wait while the timeline plays (copies.ts).
    if (patch.rate !== undefined) copies.setPlaying('timeline', patch.rate !== 0);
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
    luts.sync(project, ready);
    this.copyKey = project.media.map((m) => copies.readyPath(m) ?? '').join('|');
    this.resize(project);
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
    this.unsubscribe();
    this.unsubscribeLuts();
    // Closed while playing: preview copies carry on being made.
    copies.setPlaying('timeline', false);
    this.stop();
    this.generation++;
    await this.pool.closeAll();
  }

  // ---- showing one frame ----

  /**
   * How one track's picture looks at a frame, as a number that changes whenever it should be drawn
   * again: its fades, opacity and track opacity, and how far through a transition it is.
   */
  private lookAt(track: Track, frame: number): number {
    const here = clipsOn(track, frame);
    if (here.length === 0) return 1;
    // Rolling credits move every frame.
    const rolling = here.some((c) => c.title && isRolling(c.title)) ? frame * 100_000 : 0;
    if (here.length === 1) return layerAlpha(track, here[0], frame) + rolling;
    return layerAlpha(track, here[0], frame) * 7 + layerAlpha(track, here[1], frame) * 13 + (frame - here[1].at) * 1000;
  }

  /** Draws the layers, bottom first (draw.ts, shared with the export): each track from the pictures of its clips there. */
  private drawLayers(entries: readonly (readonly (Entry | null)[])[], tracks: readonly Track[], frame: number, project: Project) {
    const { width, height } = this.canvas;
    const layers: Layer[] = [];
    tracks.forEach((t, i) => {
      const pics: TrackPicture[] = entries[i].filter((e): e is Entry => !!e?.clip).map((e) => ({ clip: e.clip!, sample: e.sample, still: e.still }));
      const layer = trackLayer(t, frame, pics);
      if (layer) layers.push(layer);
    });
    // Captions go over everything (stop 3d). The scopes leave them out: they're for judging the picture's colour.
    const withCaptions = [...layers, ...captionLayers(project, frame)];
    drawLayers(this.g, width, height, withCaptions, project.settings.width, project.settings.height);
    this.copyForScopes(layers, project);
    if (this.compare !== null && this.compare > 0) {
      // The "before" half: the same layers drawn again over the left part, without colour.
      const g = this.g;
      g.save();
      g.beginPath();
      g.rect(0, 0, Math.round(width * this.compare), height);
      g.clip();
      setColourBypass(true);
      try {
        drawLayers(g, width, height, withCaptions, project.settings.width, project.settings.height);
      } finally {
        setColourBypass(false);
        g.restore();
      }
    }
  }

  /** The picture tracks that are shown, bottom first. */
  private shownTracks(project: Project): Track[] {
    return tracksOf(project, 'video').filter((t) => !t.hidden);
  }

  private usable(project: Project, clip: Clip | undefined): Media | null {
    if (!clip?.media || !this.ready.has(clip.media)) return null;
    return mediaOf(project, clip) ?? null;
  }

  /** Which media's picture (the top layer) and sound (the first sound track with a clip there) are at a frame. */
  private mediaAt(project: Project, frame: number): { media: string | null; audioMedia: string | null } {
    const top = layersAt(project, frame)
      .map((l) => this.usable(project, l.clip))
      .filter((m) => !!m)
      .at(-1);
    return { media: top?.id ?? null, audioMedia: this.soundAt(project, frame) };
  }

  private soundAt(project: Project, frame: number): string | null {
    for (const t of tracksOf(project, 'audio')) {
      const c = clipOn(t, frame);
      if (c?.media) return c.media;
    }
    return null;
  }

  /** One track's pictures at one timeline frame: one for each clip there (two during a crossfade). */
  private entriesAt(project: Project, track: Track, frame: number): Promise<Entry[]> {
    return Promise.all(clipsOn(track, frame).map((c) => this.entryAt(project, c, frame)));
  }

  /** One clip's picture at one timeline frame. */
  private async entryAt(project: Project, clip: Clip, frame: number): Promise<Entry> {
    const m = this.usable(project, clip);
    const entry: Entry = { frame, sample: null, still: null, media: m?.id ?? null, drawn: false, clip };
    if (!m) return entry;
    if (m.kind === 'image') {
      entry.still = await this.pool.still(m);
      return entry;
    }
    const src = await this.pool.acquire(m);
    try {
      if (src?.video) entry.sample = await src.video.getSample(src.vfirst + sourceSeconds(project, clip, frame, src.sourceFps));
    } catch {
      // A damaged part of a file shows as black.
    } finally {
      this.pool.release(src);
    }
    return entry;
  }

  private async showFrame(frame: number, gen: number, project: Project, preview = false) {
    // Titles need their fonts (loaded once, from the app's own files).
    await this.fontsFor(project);
    const tracks = this.shownTracks(project);
    const entries = await Promise.all(tracks.map((t) => this.entriesAt(project, t, frame)));
    const close = () => entries.flat().forEach((e) => e.sample?.close());
    if (gen !== this.generation || this.disposed) return close();
    this.drawLayers(entries, tracks, frame, project);
    close();
    // A trim preview shows another frame without moving the playhead, and a newer seek already
    // waiting has moved it on.
    const media = entries.flatMap((list) => list.filter((e) => e.media).slice(-1)).at(-1)?.media ?? null;
    if (!preview && this.wanted === null) this.set({ frame, media, audioMedia: this.soundAt(project, frame) });
  }

  /** Moves the playhead to a frame. Fast repeated calls (scrubbing) skip to the latest. */
  /**
   * Moves the playhead. Not limited to the current end: a seek can be made just before an edit
   * that makes the timeline longer (the start of clips just dropped).
   */
  seekFrame(frame: number): void {
    if (!this.project) return;
    copies.touch();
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

  /** One lane of a picture track (timeline.ts laneClips) from a frame on, as clips and gaps. */
  private segments(project: Project, track: Track, lane: 0 | 1, from: number): Segment[] {
    const out: Segment[] = [];
    const end = timelineEnd(project);
    let pos = from;
    const clips = laneClips(track, lane).filter((c) => clipEnd(c) > from);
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
          return { frame: seg.start, sample: null, still: await still, media: m?.id ?? null, drawn: false, clip: seg.clip };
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
      const from = src.vfirst + sourceSeconds(project, clip, seg.start, src.sourceFps) - (src.sourceFps ? 1 / src.sourceFps : 0.05);
      // At another speed (stop 2f), the clip's frames are that much further through its file.
      const to = src.vfirst + ((clip.in + (seg.end - clip.at)) * speedOf(clip)) / f + half;
      it = src.video.samples(Math.max(src.vfirst, from), to);
    })();
    // The first timeline frame at which a source sample is the closest one.
    const frameOf = (ts: number, first: number, half: number) => Math.max(seg.start, Math.ceil(clip.at - clip.in + ((ts - first - half) * f) / speedOf(clip) - 1e-6));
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
        const at = frameOf(r.value.timestamp, s.vfirst, half);
        if (at >= seg.end) {
          r.value.close();
          finished = true;
          break;
        }
        const entry: Entry = { frame: at, sample: r.value, still: null, media: m.id, drawn: false, clip };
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
      if (given++ === 0) return { frame: seg.start, sample: null, still: null, media: null, drawn: false, clip };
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

  /** Titles and captions need their fonts (loaded once, from the app's own files). */
  private async fontsFor(project: Project) {
    if (hasTitles(project.tracks.flatMap((t) => t.clips))) await titleFontsReady();
    if (hasCaptions(project.tracks)) await captionFontsReady();
  }

  private async playForward(gen: number, project: Project, from: number, clock: () => number, begin: (go: boolean) => void) {
    await this.fontsFor(project);
    const f = this.state.fps;
    const end = this.state.end;
    const live = () => gen === this.generation && !this.disposed;
    /** One picture track as it plays: its stretches, the one decoding now and the next, and the pictures ready. */
    interface Lane {
      track: Track;
      segs: Segment[];
      index: number;
      current: ReturnType<TimelinePlayer['startSegment']> | null;
      upcoming: ReturnType<TimelinePlayer['startSegment']> | null;
      queue: Entry[];
      done: boolean;
    }
    // Two lanes a track (every other clip each), so both clips of a crossfade decode at once.
    const tracks = this.shownTracks(project);
    const lanes: Lane[] = tracks.flatMap((track) => ([0, 1] as const).map((lane) => ({ track, lane }))).map(({ track, lane }) => {
      const segs = this.segments(project, track, lane, from);
      return {
        track,
        segs,
        index: 0,
        current: segs.length ? this.startSegment(project, segs[0]) : null,
        upcoming: segs.length > 1 ? this.startSegment(project, segs[1]) : null,
        queue: [],
        done: segs.length === 0,
      };
    });
    let shown = 0;
    let dropped = 0;
    const pumpLane = async (l: Lane) => {
      while (!l.done && live() && l.queue.length < 6 && l.current) {
        const e = await l.current.next();
        if (!live()) return void e?.sample?.close();
        if (e) {
          l.queue.push(e);
          continue;
        }
        l.current.close();
        l.index++;
        l.current = l.upcoming;
        l.upcoming = l.index + 1 < l.segs.length ? this.startSegment(project, l.segs[l.index + 1]) : null;
        if (!l.current) l.done = true;
      }
    };
    // Every lane decodes at the same time.
    const pump = async () => {
      await Promise.all(lanes.map(pumpLane));
    };
    let pumping: Promise<void> | null = pump();
    const cleanup = () => {
      for (const l of lanes) {
        l.done = true;
        for (const e of l.queue.splice(0)) e.sample?.close();
        l.current?.close();
        l.upcoming?.close();
      }
    };
    let lastFrame = -1;
    let drawnHeads: (Entry | null)[] = [];
    let drawnFades: number[] = [];
    // The captions showing (stop 3d): a new one is drawn as soon as its time comes.
    let drawnCaptions = '';
    const tick = () => {
      if (!live()) return cleanup();
      const now = Math.floor(clock() * f + 1e-6);
      if (now >= end) {
        cleanup();
        return this.finish(gen, end - 1);
      }
      const heads: (Entry | null)[] = [];
      const fades: number[] = [];
      for (const l of lanes) {
        while (l.queue.length > 1 && l.queue[1].frame <= now) {
          const old = l.queue.shift()!;
          if (!old.drawn) dropped++;
          old.sample?.close();
        }
        const head = l.queue[0];
        heads.push(head && head.frame <= now ? head : null);
        fades.push(head && head.frame <= now ? this.lookAt(l.track, now) : 1);
      }
      // Drawn again when any layer has a new picture, or a fade has changed.
      const captions = captionsAt(project, now)
        .map((c) => c.clip.id)
        .join(' ');
      const changed = heads.some((h, i) => h !== drawnHeads[i] || fades[i] !== drawnFades[i]) || heads.length !== drawnHeads.length || captions !== drawnCaptions;
      const ready = heads.some((h) => h) || lanes.length === 0;
      if (changed && ready) {
        // A lane that hasn't its first picture yet keeps what it showed before.
        const show = heads.map((h, i) => h ?? (drawnHeads[i] && lanes[i].queue.includes(drawnHeads[i]) ? drawnHeads[i] : null));
        this.drawLayers(
          tracks.map((_, i) => [show[2 * i], show[2 * i + 1]]),
          tracks,
          now,
          project,
        );
        heads.forEach((h, i) => {
          if (!h || h.drawn) return;
          h.drawn = true;
          // A lane's empty stretch counts as a picture shown only where the track really has
          // nothing (and only once, from its first lane): elsewhere the other lane shows the clip.
          if (h.clip || (i % 2 === 0 && clipsOn(lanes[i].track, h.frame).length === 0)) shown++;
        });
        drawnHeads = show;
        drawnFades = fades;
        drawnCaptions = captions;
      }
      if (now !== lastFrame) {
        lastFrame = now;
        const media = heads.filter((h) => h?.media).at(-1)?.media ?? null;
        this.set({ frame: Math.max(from, now), media, audioMedia: this.soundAt(project, now), shown, dropped });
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

  /** Schedules every sound track's sound, all at once. */
  private async pumpAudio(gen: number, project: Project, ctx: AudioContext, from: number, started: Promise<number | null>) {
    // Two lanes a track, as for pictures, so a crossfade's two clips are scheduled side by side.
    await Promise.all(tracksOf(project, 'audio').flatMap((t) => ([0, 1] as const).map((lane) => this.pumpTrack(gen, project, t, lane, ctx, from, started))));
  }

  /**
   * Schedules one sound track's sound about a second ahead of what's playing, from when the
   * picture is ready to start (`started`: null if playback stopped first).
   */
  private async pumpTrack(gen: number, project: Project, track: Track, lane: 0 | 1, ctx: AudioContext, from: number, started: Promise<number | null>) {
    const f = projectFps(project);
    const fromT = from / f;
    const startAt = await started;
    if (startAt === null || gen !== this.generation) return;
    const mix = this.mixer();
    const clips = laneClips(track, lane).filter((c) => clipEnd(c) > from);
    for (const c of clips) {
      const m = this.usable(project, c);
      if (!m || gen !== this.generation) continue;
      const src = await this.pool.acquire(m);
      try {
        if (!src?.audio || gen !== this.generation) continue;
        const segStart = Math.max(from, c.at);
        const clipStartT = segStart / f;
        const clipEndT = clipEnd(c) / f;
        // Wait until this clip is within a second of playing.
        while (gen === this.generation && clipStartT - fromT - (ctx.currentTime - startAt) > 1) await new Promise((r) => setTimeout(r, 100));
        // The clip's sound placed on the timeline: stretched at another speed (clipSound.ts, as the export).
        for await (const { buffer, tl } of clipSound(src.audio, src.first, c, f, clipStartT)) {
          if (gen !== this.generation) break;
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
              mix.release(level);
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
