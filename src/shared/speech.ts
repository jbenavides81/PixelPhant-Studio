// Captions from speech (stop 3f, docs/Plan_Phase3.md section 4): the plain, tested parts. The
// speech-to-text model (Whisper base, run by src/renderer/src/media/speechWorker.ts) hears words
// with rough times; this file finds where the sound is, cuts the sound into pieces at pauses, and
// groups the words into captions whose starts and ends sit where the speech starts and stops.
import type { Cue } from './captionFiles';
import { MAX_CAPTION_LINES, MAX_LINE_LETTERS } from './captions';

/** The model listens at this many samples a second, in one channel. */
export const SPEECH_RATE = 16000;
/** Loudness is measured in steps this long (seconds). */
export const STEP = 0.01;
/** The model hears at most 30 seconds at a time; pieces are cut a little shorter. */
export const MAX_PIECE_SECONDS = 28;
/** A caption is on screen at most this long. */
export const MAX_CAPTION_SECONDS = 7;
/** A gap between words at least this long (seconds) is a pause, where a caption ends. */
export const PAUSE_SECONDS = 0.5;
/** A caption is on screen at least this long, where there's room before the next. */
export const MIN_CAPTION_SECONDS = 1;

/** A word the model heard, with its times in seconds (from the start of what was listened to). */
export interface Word {
  text: string;
  start: number;
  end: number;
}

/**
 * Where there's sound: one flag per 10 ms step. A step is loud when its level is 10 dB above the
 * quietest tenth of the steps (the background), and above -45 dB (below full scale). Where the
 * sound never goes quiet (speech over music, say), anything within 25 dB of the loudest steps
 * counts as loud, so nothing is taken for silence.
 */
export function loudSteps(samples: Float32Array, rate = SPEECH_RATE): Uint8Array {
  const n = Math.max(1, Math.round(STEP * rate));
  const count = Math.ceil(samples.length / n);
  const db = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    let sum = 0;
    const end = Math.min(samples.length, (i + 1) * n);
    for (let j = i * n; j < end; j++) sum += samples[j] * samples[j];
    const rms = Math.sqrt(sum / Math.max(1, end - i * n));
    db[i] = rms > 0 ? 20 * Math.log10(rms) : -120;
  }
  const order = [...db].sort((a, b) => a - b);
  const floor = count ? order[Math.floor(count / 10)] : -120;
  const peak = count ? order[Math.min(count - 1, Math.floor(count * 0.99))] : -120;
  const threshold = Math.max(-45, Math.min(floor + 10, peak - 25));
  const out = new Uint8Array(count);
  for (let i = 0; i < count; i++) out[i] = db[i] > threshold ? 1 : 0;
  return out;
}

/** A stretch of the sound to listen to, in seconds. */
export interface Piece {
  start: number;
  end: number;
}

/**
 * Cuts the sound into pieces of at most 28 seconds, each cut in the middle of the longest quiet
 * stretch it can find, so no word is cut in two. Pieces with no sound are left out (the model
 * makes up words in silence).
 */
export function speechPieces(loud: Uint8Array, maxSeconds = MAX_PIECE_SECONDS): Piece[] {
  const max = Math.round(maxSeconds / STEP);
  const out: Piece[] = [];
  let at = 0;
  while (at < loud.length) {
    let end = Math.min(loud.length, at + max);
    if (end < loud.length) {
      // The longest quiet stretch in the second half of the piece; its middle is the cut.
      let best = -1;
      let bestLength = 0;
      let i = at + Math.floor(max / 2);
      while (i < end) {
        if (loud[i]) {
          i++;
          continue;
        }
        let j = i;
        while (j < end && !loud[j]) j++;
        if (j - i > bestLength) {
          bestLength = j - i;
          best = i + Math.floor((j - i) / 2);
        }
        i = j;
      }
      if (best > at) end = best;
    }
    let sound = 0;
    for (let i = at; i < end; i++) sound += loud[i];
    // At least a fifth of a second of sound, or it's only a click or a breath.
    if (sound >= 20) out.push({ start: at * STEP, end: end * STEP });
    at = end;
  }
  return out;
}

/** Where the sound begins near `t` (from 0.4 seconds before to 0.3 after), or `t`. */
export function soundStart(loud: Uint8Array, t: number): number {
  const i0 = Math.max(0, Math.floor((t - 0.4) / STEP));
  const i1 = Math.min(loud.length, Math.ceil((t + 0.3) / STEP));
  for (let i = i0; i < i1; i++) if (loud[i]) return i * STEP;
  return t;
}

/** Quiet steps shorter than this (seconds) are only a gap between sounds in a word. */
const GAP_SECONDS = 0.15;

/**
 * Where the sound stops for speech the model says ends at `t` (and began at `from`). If the sound
 * is still going at `t`, it runs on to where it stops (by half a second at most, and never past
 * `limit`); otherwise it goes back to the end of the last loud step after `from`. Or `t`.
 */
export function soundEnd(loud: Uint8Array, from: number, t: number, limit = Infinity): number {
  const gap = Math.round(GAP_SECONDS / STEP);
  const last = Math.min(loud.length, Math.floor(Math.min(limit, t + 0.5) / STEP));
  let i = Math.floor(t / STEP);
  // Still sounding at t (or within a gap of it): on to the end of the sound.
  let runOn = -1;
  for (let j = i; j < Math.min(last, i + gap); j++) if (loud[j]) runOn = j;
  if (runOn >= 0) {
    i = runOn;
    for (;;) {
      let next = -1;
      for (let j = i + 1; j < Math.min(last, i + 1 + gap); j++) if (loud[j]) next = j;
      if (next < 0) break;
      i = next;
    }
    return (i + 1) * STEP;
  }
  const i0 = Math.max(0, Math.floor(from / STEP));
  for (let j = Math.min(loud.length - 1, Math.floor(t / STEP)); j >= i0; j--) if (loud[j]) return Math.min(t, (j + 1) * STEP);
  return t;
}

/** A word as it goes in a caption: spaces tidied. Empty for sounds the model writes in brackets, such as "[Music]". */
export function cleanWord(text: string): string {
  const t = text.replace(/\s+/g, ' ').trim();
  if (/^[[(*♪].*[\])*♪]$/.test(t)) return '';
  return t;
}

const endsSentence = (w: string) => /[.?!…]["'”’)]*$/.test(w);
const letters = (ws: string[]) => [...ws.join(' ')].length;

/** Words on one or two lines of at most 42 letters, broken between words as evenly as it can. Null if they don't fit. */
export function captionLines(words: string[]): string | null {
  const one = words.join(' ');
  if ([...one].length <= MAX_LINE_LETTERS) return one;
  if (MAX_CAPTION_LINES < 2) return null;
  let best: string | null = null;
  let bestLonger = Infinity;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(' ');
    const b = words.slice(i).join(' ');
    const la = [...a].length;
    const lb = [...b].length;
    if (la > MAX_LINE_LETTERS || lb > MAX_LINE_LETTERS) continue;
    // The more even, the better; a break after a comma or full stop is better still.
    const longer = Math.max(la, lb) - (/[,;:.?!]$/.test(a) ? 6 : 0);
    if (longer < bestLonger) {
      bestLonger = longer;
      best = `${a}\n${b}`;
    }
  }
  return best;
}

/**
 * Groups words (times in seconds) into captions: up to two lines of 42 letters and at most 7
 * seconds, ending at pauses and at the end of sentences. With `loud` (the sound's loud steps,
 * from the same start), each caption starts where its first word's sound begins and ends where
 * its last word's sound stops; then a caption shorter than a second is made longer where there's
 * room before the next.
 */
export function groupWords(words: readonly Word[], loud?: Uint8Array): Cue[] {
  const clean = words.map((w) => ({ ...w, text: cleanWord(w.text) })).filter((w) => w.text && Number.isFinite(w.start) && Number.isFinite(w.end));
  clean.sort((a, b) => a.start - b.start);
  const groups: { text: string[]; start: number; end: number }[] = [];
  let cur: { text: string[]; start: number; end: number } | null = null;
  for (const w of clean) {
    const end = Math.max(w.end, w.start);
    if (cur) {
      const pause = w.start - cur.end >= PAUSE_SECONDS;
      const sentence = endsSentence(cur.text.at(-1)!) && (letters(cur.text) >= 16 || w.start - cur.end >= 0.3);
      const tooLong = end - cur.start > MAX_CAPTION_SECONDS;
      const fits = captionLines([...cur.text, w.text]) !== null;
      if (pause || sentence || tooLong || !fits) {
        groups.push(cur);
        cur = null;
      }
    }
    if (!cur) cur = { text: [w.text], start: w.start, end };
    else {
      cur.text.push(w.text);
      cur.end = Math.max(cur.end, end);
    }
  }
  if (cur) groups.push(cur);
  const cues: Cue[] = groups.map((g, i) => {
    let start = g.start;
    let end = g.end;
    if (loud) {
      start = soundStart(loud, start);
      end = soundEnd(loud, start, end, groups[i + 1]?.start ?? Infinity);
    }
    // A word too long to share a line still gets one (cut to 42 letters at most on screen is the drawing's job).
    return { start, end: Math.max(end, start + STEP), text: captionLines(g.text) ?? g.text.join(' ') };
  });
  for (let i = 0; i < cues.length; i++) {
    const next = cues[i + 1]?.start ?? Infinity;
    if (cues[i].end > next) cues[i].end = next;
    if (cues[i].end - cues[i].start < MIN_CAPTION_SECONDS) cues[i].end = Math.min(next, cues[i].start + MIN_CAPTION_SECONDS);
    cues[i].start = Math.round(cues[i].start * 1000) / 1000;
    cues[i].end = Math.round(cues[i].end * 1000) / 1000;
  }
  return cues.filter((c) => c.end > c.start);
}

/** The languages Whisper hears that the caption tracks offer (src/shared/captions.ts), by code. */
export const SPEECH_LANGUAGES = ['en', 'es', 'fr', 'de', 'it', 'pt', 'nl', 'pl', 'ru', 'uk', 'ar', 'hi', 'zh', 'ja', 'ko', 'tr', 'sv', 'el'] as const;

/** "2:05", "1:02:05": a length of time for the progress bar. */
export function clockText(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}
