import {
  AudioBufferSink,
  AudioBufferSource,
  canEncodeAudio,
  canEncodeVideo,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  WebMOutputFormat,
  StreamTarget,
  VideoSampleSink,
  type StreamTargetChunk,
  type VideoSample,
} from 'mediabunny';
import { frameTime, KEYFRAME_SECONDS, outputFrames, outputSamples, timelineFrameFor, type ExportSettings } from '../../../shared/exportPlan';
import { MAX_IMAGE_BYTES } from '../../../shared/media';
import type { Project } from '../../../shared/project';
import { clipEnd, fps as projectFps, laneClips, speedOf, mediaOf, sourceSeconds, type Clip, type Track } from '../../../shared/timeline';
import { tracksOf } from '../../../shared/tracks';
import { burnedCaptionLayers, drawLayers, trackLayer, type Layer, type TrackPicture } from './draw';
import { captionFontsReady } from './captions';
import { hasTitles, titleFontsReady } from './titles';
import { clipSound, type PlacedSound } from './clipSound';
import { MixGraph } from './mixGraph';
import { openInput, readWhole, type OpenedInput } from './source';
import { luts } from './luts';
import { lutsUsed } from '../../../shared/projectMedia';

// The export (Resonance; Phase 0 plan, section 11). Every output frame shows the source frames
// the preview shows there (the closest ones), every picture track laid over the ones below by the
// same code (draw.ts), and the sound is the same mix of every sound track (mixGraph.ts), rendered
// offline. WebCodecs encodes H.264 (or HEVC) and AAC, or VP9 or AV1 and Opus for WebM (stop 2h),
// on the graphics card where it can, and Mediabunny writes the file in pieces, which the main
// process saves to "<name>.mp4.partial" (or .webm) until the export succeeds.

const api = window.pixelphant;
type Media = Project['media'][number];

/** Sound is mixed this many seconds at a time, so a long project never needs it all in memory. */
const AUDIO_CHUNK_SECONDS = 10;
/** The sound stays this far ahead of the pictures, so the two are written interleaved. */
const AUDIO_LEAD_SECONDS = 1;

export interface ExportProgress {
  frame: number;
  total: number;
  elapsedMs: number;
}

export type ExportOutcome =
  | { ok: true; path: string; bytes: number; ms: number; frames: number; hardware: boolean; captions?: { ok: true; path: string } | { ok: false; message: string } }
  | { ok: false; cancelled: true }
  | { ok: false; cancelled: false; message: string };

export class ExportCancelled extends Error {}

/** Can this PC make this video? 'hardware' or 'software', or null. */
export async function encoderFor(s: ExportSettings, forceSoftware: boolean): Promise<'hardware' | 'software' | null> {
  const opts = { width: s.width, height: s.height, bitrate: s.videoBitrate, frameRate: s.frameRate.num / s.frameRate.den };
  if (!forceSoftware && (await canEncodeVideo(s.codec, { ...opts, hardwareAcceleration: 'prefer-hardware' }))) return 'hardware';
  // HEVC only on the graphics card (Phase 0 plan, E2). VP9 and AV1 on the processor where the card
  // doesn't offer them, as on the build PC (docs/Plan_Phase2.md section 3).
  if (s.codec !== 'hevc' && (await canEncodeVideo(s.codec, { ...opts, hardwareAcceleration: 'prefer-software' }))) return 'software';
  return null;
}

interface Source {
  opened: OpenedInput;
  video: VideoSampleSink | null;
  audio: AudioBufferSink | null;
  first: number;
  sourceFps: number | null;
}

/** The media files the timeline uses, opened read-only for the export (and for listening to speech, stop 3f). */
export class Sources {
  private open = new Map<string, Promise<Source | null>>();
  private stills = new Map<string, Promise<ImageBitmap | null>>();

  constructor(private readonly ready: Set<string>) {}

  usable(project: Project, clip: Clip | undefined): Media | null {
    if (!clip?.media || !this.ready.has(clip.media)) return null;
    return mediaOf(project, clip) ?? null;
  }

  get(m: Media): Promise<Source | null> {
    let p = this.open.get(m.id);
    if (!p) {
      p = (async () => {
        try {
          const opened = await openInput(m.path);
          const v = await opened.input.getPrimaryVideoTrack();
          let a = await opened.input.getPrimaryAudioTrack();
          if (a && !(await a.canDecode())) a = null;
          const rate = m.video?.frameRate;
          return {
            opened,
            video: v && m.kind === 'video' ? new VideoSampleSink(v, { hardwareAcceleration: 'prefer-hardware' }) : null,
            audio: a ? new AudioBufferSink(a) : null,
            first: await opened.input.getFirstTimestamp(),
            sourceFps: rate ? rate.num / rate.den : null,
          };
        } catch {
          return null;
        }
      })();
      this.open.set(m.id, p);
    }
    return p;
  }

  still(m: Media): Promise<ImageBitmap | null> {
    let p = this.stills.get(m.id);
    if (!p) {
      p = readWhole(m.path, MAX_IMAGE_BYTES)
        .then((bytes) => createImageBitmap(new Blob([bytes])))
        .catch(() => null);
      this.stills.set(m.id, p);
    }
    return p;
  }

  async closeAll(): Promise<void> {
    for (const p of this.open.values()) await (await p)?.opened.close();
    for (const p of this.stills.values()) (await p)?.close();
    this.open.clear();
    this.stills.clear();
  }
}

/**
 * One picture track's picture at each timeline frame, asked for in order. Each clip is decoded once, from its
 * start: for frame k, the last source frame at or before the time the preview asks for (the
 * closest one, as timeline.ts sourceSeconds says).
 */
class Pictures {
  private clip: Clip | null = null;
  private it: AsyncGenerator<VideoSample, void, unknown> | null = null;
  private cur: VideoSample | null = null;
  private nxt: VideoSample | null = null;
  private src: Source | null = null;
  private still: ImageBitmap | null = null;

  private readonly clips: Clip[];

  /** One lane of a track (timeline.ts laneClips): every other clip, so a crossfade's two clips are decoded at once. */
  constructor(
    private readonly project: Project,
    private readonly sources: Sources,
    readonly track: Track,
    lane: 0 | 1,
  ) {
    this.clips = laneClips(track, lane);
  }

  private async pull(): Promise<VideoSample | null> {
    if (!this.it) return null;
    try {
      const r = await this.it.next();
      return r.done ? null : r.value;
    } catch {
      // A damaged stretch shows the last good frame, or black.
      return null;
    }
  }

  private async startClip(clip: Clip | null, k: number) {
    this.close();
    this.clip = clip;
    const m = this.sources.usable(this.project, clip ?? undefined);
    if (!m || !clip) return;
    if (m.kind === 'image') {
      this.still = await this.sources.still(m);
      return;
    }
    const src = await this.sources.get(m);
    if (!src?.video) return;
    this.src = src;
    const step = src.sourceFps ? 1 / src.sourceFps : 0.05;
    const from = src.first + sourceSeconds(this.project, clip, k, src.sourceFps) - step;
    const to = src.first + (clip.out * speedOf(clip)) / projectFps(this.project) + step;
    this.it = src.video.samples(Math.max(src.first, from), to);
    this.cur = await this.pull();
    this.nxt = this.cur ? await this.pull() : null;
  }

  /** This lane's picture at timeline frame k, null where it has no clip (not closed: it may show again on the next output frame). */
  async at(k: number): Promise<TrackPicture | null> {
    const clip = this.clips.find((c) => c.at <= k && k < clipEnd(c)) ?? null;
    if (clip !== this.clip) await this.startClip(clip, k);
    if (!clip) return null;
    if (!this.src) return { clip, sample: null, still: this.still };
    const t = this.src.first + sourceSeconds(this.project, clip, k, this.src.sourceFps);
    while (this.nxt && this.nxt.timestamp <= t) {
      this.cur?.close();
      this.cur = this.nxt;
      this.nxt = await this.pull();
    }
    return { clip, sample: this.cur, still: null };
  }

  close() {
    this.cur?.close();
    this.nxt?.close();
    this.cur = this.nxt = null;
    void this.it?.return(undefined).catch(() => {});
    this.it = null;
    this.src = null;
    this.still = null;
    this.clip = null;
  }
}

/** One clip's sound, read once from start to end, a piece of the mix at a time. */
interface ClipSound {
  it: AsyncGenerator<PlacedSound, void, unknown>;
  pending: PlacedSound[];
  done: boolean;
}

/** The sound track, mixed offline a piece at a time with the preview's mixer (mixGraph.ts). */
export class Sound {
  private streams = new Map<string, ClipSound | null>();

  constructor(
    private readonly project: Project,
    private readonly sources: Sources,
    private readonly sampleRate: number,
  ) {}

  /** Samples s0 to s0 + length of the mix, as a stereo AudioBuffer. */
  async render(s0: number, length: number): Promise<AudioBuffer> {
    const p = this.project;
    const f = projectFps(p);
    const c0 = s0 / this.sampleRate;
    const c1 = (s0 + length) / this.sampleRate;
    const ctx = new OfflineAudioContext({ numberOfChannels: 2, length, sampleRate: this.sampleRate });
    const mix = new MixGraph(ctx, ctx.destination);
    mix.apply(p);
    for (const track of p.tracks) {
      if (track.kind !== 'audio') continue;
      for (const c of track.clips) {
        const clipStart = c.at / f;
        const clipStop = clipEnd(c) / f;
        if (clipStop <= c0 || clipStart >= c1) continue;
        const stream = await this.stream(c, c0);
        if (!stream) continue;
        // Read until a piece reaches past this one (or the clip's sound ends).
        while (!stream.done && (stream.pending.length === 0 || stream.pending.at(-1)!.tl + stream.pending.at(-1)!.buffer.duration < c1)) {
          try {
            const r = await stream.it.next();
            if (r.done) stream.done = true;
            else stream.pending.push(r.value);
          } catch {
            // A damaged stretch of sound is left silent.
            stream.done = true;
          }
        }
        const segStart = Math.max(c0, clipStart);
        const segEnd = Math.min(c1, clipStop);
        for (const b of stream.pending) {
          const tl = b.tl;
          const begin = Math.max(tl, segStart);
          const stop = Math.min(tl + b.buffer.duration, segEnd);
          if (stop - begin <= 1e-6) continue;
          const node = ctx.createBufferSource();
          node.buffer = b.buffer;
          node.connect(mix.clipInput(p, track.id, c, begin - c0, begin - clipStart, stop - begin));
          node.start(begin - c0, begin - tl, stop - begin);
        }
        // Keep only what reaches into the next piece.
        stream.pending = stream.pending.filter((b) => b.tl + b.buffer.duration > c1);
        if (clipStop <= c1) this.streams.set(c.id, null);
      }
    }
    return ctx.startRendering();
  }

  private async stream(c: Clip, c0: number): Promise<ClipSound | null> {
    if (this.streams.has(c.id)) return this.streams.get(c.id) ?? null;
    const m = this.sources.usable(this.project, c);
    const src = m ? await this.sources.get(m) : null;
    if (!src?.audio) {
      this.streams.set(c.id, null);
      return null;
    }
    // The clip's sound placed on the timeline: stretched at another speed (clipSound.ts, as the preview).
    const s: ClipSound = { it: clipSound(src.audio, src.first, c, projectFps(this.project), c0), pending: [], done: false };
    this.streams.set(c.id, s);
    return s;
  }

  close() {
    for (const s of this.streams.values()) void s?.it.return(undefined).catch(() => {});
    this.streams.clear();
  }
}

export interface ExportRequest {
  project: Project;
  /** The media files that can be used now (the dialog doesn't start while any on the timeline is missing). */
  ready: Set<string>;
  settings: ExportSettings;
  /** From beginExport: the partial file being written. */
  job: number;
  encoder: 'hardware' | 'software';
  /** The caption track burned into the picture (stop 3e), drawn over everything as in the preview; none when null. */
  burnCaptions?: string | null;
  signal: AbortSignal;
  onProgress: (p: ExportProgress) => void;
}

/** Makes the file. Always ends by finishing or cancelling the job, so no partial file is left. */
export async function runExport(r: ExportRequest): Promise<ExportOutcome> {
  const { project, settings: s, job, signal } = r;
  const started = performance.now();
  const total = outputFrames(project, s.frameRate);
  const totalSamples = outputSamples(total, s.frameRate, s.sampleRate);
  const sources = new Sources(r.ready);
  // Hidden picture tracks aren't in the file, as they aren't in the preview.
  const pictures = tracksOf(project, 'video')
    .filter((t) => !t.hidden)
    .map((t) => [new Pictures(project, sources, t, 0), new Pictures(project, sources, t, 1)] as const);
  const sound = new Sound(project, sources, s.sampleRate);
  let output: Output | null = null;
  try {
    // Titles need their fonts (loaded once, from the app's own files).
    if (hasTitles(project.tracks.flatMap((t) => t.clips))) await titleFontsReady();
    // Burned-in captions (stop 3e) need theirs, slanted faces too.
    if (r.burnCaptions) await captionFontsReady();
    // LUTs (stop 3b): every one used is read before the first frame, so none is left out.
    const lutProblem = await luts.whenRead(project, lutsUsed(project, { shownOnly: true }));
    if (lutProblem) throw new Error(lutProblem);
    if (!(await canEncodeAudio(s.audioCodec, { numberOfChannels: 2, sampleRate: s.sampleRate, bitrate: s.audioBitrate }))) {
      throw new Error(`This PC can't make ${s.audioCodec === 'opus' ? 'Opus' : 'AAC'} sound.`);
    }
    const writable = new WritableStream<StreamTargetChunk>({ write: (chunk) => api.writeExport(job, chunk.position, chunk.data) });
    // MP4, or WebM (stop 2h): Mediabunny writes both.
    output = new Output({ format: s.container === 'webm' ? new WebMOutputFormat() : new Mp4OutputFormat(), target: new StreamTarget(writable, { chunked: true }) });
    const canvas = new OffscreenCanvas(s.width, s.height);
    const g = canvas.getContext('2d', { alpha: false })!;
    const video = new CanvasSource(canvas, {
      codec: s.codec,
      bitrate: s.videoBitrate,
      keyFrameInterval: KEYFRAME_SECONDS,
      latencyMode: 'quality',
      hardwareAcceleration: r.encoder === 'hardware' ? 'prefer-hardware' : 'prefer-software',
    });
    const audio = new AudioBufferSource({ codec: s.audioCodec, bitrate: s.audioBitrate });
    output.addVideoTrack(video, { frameRate: s.frameRate.num / s.frameRate.den });
    output.addAudioTrack(audio);
    await output.start();

    let samplesDone = 0;
    const soundUpTo = async (seconds: number) => {
      while (samplesDone < totalSamples && samplesDone / s.sampleRate < seconds) {
        const length = Math.min(AUDIO_CHUNK_SECONDS * s.sampleRate, totalSamples - samplesDone);
        await audio.add(await sound.render(samplesDone, length));
        samplesDone += length;
      }
    };

    let lastReport = 0;
    for (let n = 0; n < total; n++) {
      if (signal.aborted) throw new ExportCancelled();
      await soundUpTo(frameTime(n, s.frameRate) + AUDIO_LEAD_SECONDS);
      const k = timelineFrameFor(n, project, s.frameRate);
      const layers: Layer[] = [];
      for (const lanes of pictures) {
        const here = (await Promise.all(lanes.map((l) => l.at(k)))).filter((x): x is TrackPicture => !!x);
        const layer = trackLayer(lanes[0].track, k, here);
        if (layer) layers.push(layer);
      }
      // Burned-in captions go over everything, as in the preview (stop 3e).
      if (r.burnCaptions) layers.push(...burnedCaptionLayers(project, r.burnCaptions, k));
      drawLayers(g, s.width, s.height, layers, project.settings.width, project.settings.height);
      const t = frameTime(n, s.frameRate);
      await video.add(t, frameTime(n + 1, s.frameRate) - t);
      const now = performance.now();
      if (now - lastReport > 150 || n === total - 1) {
        lastReport = now;
        r.onProgress({ frame: n + 1, total, elapsedMs: now - started });
      }
    }
    await soundUpTo(Infinity);
    if (signal.aborted) throw new ExportCancelled();
    await output.finalize();
    const done = await api.finishExport(job);
    if (!done.ok) return { ok: false, cancelled: false, message: done.message };
    return { ok: true, path: done.path, bytes: done.bytes, ms: performance.now() - started, frames: total, hardware: r.encoder === 'hardware', captions: done.captions };
  } catch (error) {
    await output?.cancel().catch(() => {});
    await api.cancelExport(job);
    if (error instanceof ExportCancelled || signal.aborted) return { ok: false, cancelled: true };
    const why = error instanceof Error && error.message ? error.message : 'Something went wrong while encoding.';
    return { ok: false, cancelled: false, message: `The export stopped, and nothing was saved. ${why}` };
  } finally {
    for (const lanes of pictures) for (const p of lanes) p.close();
    sound.close();
    await sources.closeAll();
  }
}
