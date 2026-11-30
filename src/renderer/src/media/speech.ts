import ortMjs from 'ort-runtime/ort-wasm-simd-threaded.mjs?url';
import ortWasm from 'ort-runtime/ort-wasm-simd-threaded.wasm?url';
import type { Cue } from '../../../shared/captionFiles';
import type { Project } from '../../../shared/project';
import { groupWords, loudSteps, speechPieces, SPEECH_RATE, type Word } from '../../../shared/speech';
import { clipEnd, findClip, fps, type Clip } from '../../../shared/timeline';
import { Sound, Sources } from './exporter';
import SpeechWorker from './speechWorker?worker';
import type { SpeechReply, SpeechRequest } from './speechWorker';

// Captions from speech (stop 3f, docs/Plan_Phase3.md section 4): the sound to listen to is mixed
// offline by the export's own mixer (exporter.ts), at 16,000 samples a second in one channel, then
// the worker (speechWorker.ts) turns it into words, and src/shared/speech.ts groups them into
// captions. Everything happens on this PC.

const api = window.pixelphant;

/** What to listen to: the timeline's mix (what you hear), or one sound clip on its own. */
export type SpeechSource = { kind: 'mix' } | { kind: 'clip'; clipId: string };

/** The longest sound listened to at once: 3 hours (about 700 MB of samples). */
export const MAX_SPEECH_SECONDS = 3 * 3600;

/** Mixed this many seconds at a time. */
const MIX_SECONDS = 10;

export interface SpeechProgress {
  /** 'mixing': gathering the sound; 'loading': starting the model; 'listening': turning speech into text. */
  stage: 'mixing' | 'loading' | 'listening';
  /** Seconds of sound done, and in all. */
  done: number;
  total: number;
}

export type SpeechOutcome =
  | { ok: true; cues: Cue[]; language: string; seconds: number }
  | { ok: false; cancelled: true }
  | { ok: false; cancelled: false; message: string };

/** The project with only `clip`'s sound in it, heard as the clip is (its track not muted). */
function onlyClip(p: Project, clip: Clip): Project {
  return {
    ...p,
    tracks: p.tracks.map((t) => {
      if (t.kind !== 'audio') return { ...t, clips: [] };
      const has = t.clips.some((c) => c.id === clip.id);
      const { mute: _m, solo: _s, ...rest } = t;
      return { ...rest, clips: has ? t.clips.filter((c) => c.id === clip.id) : [] };
    }),
  };
}

/** The stretch of the timeline listened to, in seconds: the sound clips' span, or the clip's. */
export function speechSpan(p: Project, source: SpeechSource): { start: number; end: number } | null {
  const f = fps(p);
  if (source.kind === 'clip') {
    const c = findClip(p, source.clipId);
    if (!c || c.track.kind !== 'audio') return null;
    return { start: c.clip.at / f, end: clipEnd(c.clip) / f };
  }
  let start = Infinity;
  let end = 0;
  for (const t of p.tracks) {
    if (t.kind !== 'audio') continue;
    for (const c of t.clips) {
      start = Math.min(start, c.at / f);
      end = Math.max(end, clipEnd(c) / f);
    }
  }
  return end > start ? { start, end } : null;
}

/** The sound to listen to, as one channel at 16,000 samples a second, from `span.start`. */
async function gatherSound(p: Project, ready: Set<string>, source: SpeechSource, span: { start: number; end: number }, signal: AbortSignal, onProgress: (done: number) => void): Promise<Float32Array> {
  const project = source.kind === 'clip' ? onlyClip(p, findClip(p, source.clipId)!.clip) : p;
  const sources = new Sources(ready);
  const sound = new Sound(project, sources, SPEECH_RATE);
  const s0 = Math.round(span.start * SPEECH_RATE);
  const total = Math.round((span.end - span.start) * SPEECH_RATE);
  const out = new Float32Array(total);
  try {
    for (let done = 0; done < total; ) {
      if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
      const length = Math.min(MIX_SECONDS * SPEECH_RATE, total - done);
      const b = await sound.render(s0 + done, length);
      const l = b.getChannelData(0);
      const r = b.numberOfChannels > 1 ? b.getChannelData(1) : l;
      for (let i = 0; i < length; i++) out[done + i] = (l[i] + r[i]) / 2;
      done += length;
      onProgress(done / SPEECH_RATE);
    }
  } finally {
    sound.close();
    await sources.closeAll();
  }
  return out;
}

/** How many threads the model uses: half the processor's, at most 8 (more isn't faster), so the preview keeps some. */
export function speechThreads(): number {
  if (!self.crossOriginIsolated) return 1;
  return Math.max(1, Math.min(8, Math.floor((navigator.hardwareConcurrency || 2) / 2)));
}

/**
 * Listens to the speech and makes captions, with their times from the start of the timeline (in
 * seconds). `language` is a Whisper language code, or null to find it. Cancelling (the signal)
 * stops the worker straight away.
 */
export async function captionsFromSpeech(r: {
  project: Project;
  ready: Set<string>;
  source: SpeechSource;
  language: string | null;
  signal: AbortSignal;
  onProgress: (p: SpeechProgress) => void;
}): Promise<SpeechOutcome> {
  const { project, ready, source, signal, onProgress } = r;
  const span = speechSpan(project, source);
  if (!span) return { ok: false, cancelled: false, message: 'There is no sound on the timeline to listen to.' };
  if (span.end - span.start > MAX_SPEECH_SECONDS) return { ok: false, cancelled: false, message: 'That is more than 3 hours of sound. Make captions from one clip at a time instead.' };
  const seconds = span.end - span.start;
  let worker: Worker | null = null;
  try {
    if (!(await api.speechModelReady())) return { ok: false, cancelled: false, message: "The speech model isn't with the app, so captions can't be made from speech. Reinstalling PixelPhantΩ Studio puts it back." };
    onProgress({ stage: 'mixing', done: 0, total: seconds });
    const audio = await gatherSound(project, ready, source, span, signal, (done) => onProgress({ stage: 'mixing', done, total: seconds }));
    const loud = loudSteps(audio);
    const pieces = speechPieces(loud);
    if (!pieces.length) return { ok: true, cues: [], language: r.language ?? '', seconds };
    if (signal.aborted) return { ok: false, cancelled: true };
    onProgress({ stage: 'loading', done: 0, total: seconds });
    const files: Record<string, ArrayBuffer> = {};
    for (const name of await api.speechModelFiles()) {
      const bytes = await api.speechModelFile(name);
      if (!bytes) return { ok: false, cancelled: false, message: `The speech model's file ${name} couldn't be read. Reinstalling PixelPhantΩ Studio puts it back.` };
      files[name] = bytes;
      if (signal.aborted) return { ok: false, cancelled: true };
    }
    const w = new SpeechWorker();
    worker = w;
    const words: Word[] = [];
    const result = await new Promise<{ language: string } | 'cancelled'>((resolve, reject) => {
      const stop = () => resolve('cancelled');
      signal.addEventListener('abort', stop, { once: true });
      w.onerror = (e) => reject(new Error(e.message || 'Speech to text stopped unexpectedly.'));
      w.onmessage = (e: MessageEvent<SpeechReply>) => {
        const m = e.data;
        if (m.type === 'ready') onProgress({ stage: 'listening', done: 0, total: seconds });
        else if (m.type === 'progress') {
          words.push(...m.words);
          onProgress({ stage: 'listening', done: Math.min(seconds, (m.done / m.total) * seconds), total: seconds });
        } else if (m.type === 'done') resolve({ language: m.language });
        else if (m.type === 'error') reject(new Error(m.message));
      };
      const request: SpeechRequest = { type: 'start', files, runtime: { mjs: new URL(ortMjs, location.href).href, wasm: new URL(ortWasm, location.href).href }, audio, pieces, language: r.language, threads: speechThreads() };
      w.postMessage(request, [audio.buffer, ...Object.values(files)]);
    });
    if (result === 'cancelled') return { ok: false, cancelled: true };
    const cues = groupWords(words, loud).map((c) => ({ ...c, start: c.start + span.start, end: c.end + span.start }));
    return { ok: true, cues, language: result.language, seconds };
  } catch (e) {
    if (signal.aborted) return { ok: false, cancelled: true };
    return { ok: false, cancelled: false, message: `Speech to text stopped: ${e instanceof Error ? e.message : String(e)}` };
  } finally {
    // Ends the model straight away, even halfway through a piece.
    worker?.terminate();
  }
}
