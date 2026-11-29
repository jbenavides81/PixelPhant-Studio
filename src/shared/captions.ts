// Captions (stop 3d, docs/Plan_Phase3.md section 3): caption tracks below the sound tracks, up to 4
// (one for each language), each holding caption clips. A caption is a clip with text instead of
// media: it moves, trims and splits like any other clip, but captions on a track never overlap.
// Pure functions, shared by the timeline, the Clip tab and the tests; drawing is in
// src/renderer/src/media/captions.ts.
//
// The colours here are part of the owner's content, not the app's look (build prompt, rule 8),
// as for the title palette.
import type { Cue } from './captionFiles';
import { MAX_CAPTION_TEXT, type Project } from './project';
import { clipEnd, findClip, fps, sorted, type Clip, type Track } from './timeline';
import { addTrack, changeTrack, isLocked, TRACK_NAME_MAX, tracksOf } from './tracks';
import { TITLE_BLACK, TITLE_SIZE_MAX, TITLE_SIZE_MIN, TITLE_WHITE } from './titles';

export type CaptionStyle = NonNullable<Track['captionStyle']>;
export type CaptionPlace = CaptionStyle['place'];

/** A new caption lasts this long, or less if the next one starts sooner. */
export const CAPTION_SECONDS = 2;
/** Reading speed: more letters a second than this is hard to read. */
export const MAX_LETTERS_A_SECOND = 20;
/** A line longer than this is hard to read. */
export const MAX_LINE_LETTERS = 42;
/** Captions have at most this many lines. */
export const MAX_CAPTION_LINES = 2;

/** The usual caption style for a frame `H` pixels high: white Inter Semibold on a dark box, at the bottom. */
export function defaultCaptionStyle(H: number): CaptionStyle {
  return { font: 'inter', weight: 600, size: Math.max(TITLE_SIZE_MIN, Math.round((48 * H) / 1080)), colour: TITLE_WHITE, box: { colour: TITLE_BLACK, opacity: 60 }, place: 'bottom' };
}

/** A caption track's style, or the usual one. */
export const captionStyleOf = (p: Project, t: Track): CaptionStyle => t.captionStyle ?? defaultCaptionStyle(p.settings.height);

/** The languages offered for a caption track, by their short codes. */
export const CAPTION_LANGUAGES: readonly { id: string; label: string }[] = [
  { id: 'en', label: 'English' },
  { id: 'es', label: 'Spanish' },
  { id: 'fr', label: 'French' },
  { id: 'de', label: 'German' },
  { id: 'it', label: 'Italian' },
  { id: 'pt', label: 'Portuguese' },
  { id: 'nl', label: 'Dutch' },
  { id: 'pl', label: 'Polish' },
  { id: 'ru', label: 'Russian' },
  { id: 'uk', label: 'Ukrainian' },
  { id: 'ar', label: 'Arabic' },
  { id: 'hi', label: 'Hindi' },
  { id: 'zh', label: 'Chinese' },
  { id: 'ja', label: 'Japanese' },
  { id: 'ko', label: 'Korean' },
  { id: 'tr', label: 'Turkish' },
  { id: 'sv', label: 'Swedish' },
  { id: 'el', label: 'Greek' },
];

export const languageName = (id: string | undefined) => (id ? (CAPTION_LANGUAGES.find((l) => l.id === id)?.label ?? id) : 'Not set');

/** The caption tracks, in order: number 1 first. */
export const captionTracks = (p: Project) => tracksOf(p, 'caption');

/** A caption's text without its marks: what's read on screen. */
export const plainText = (text: string) => text.replace(/<\/?[bi]>/g, '');

/** A caption's name on the timeline and in messages: its text on one line, or "Empty caption". */
export function captionName(text: string): string {
  const t = plainText(text).replace(/\s*\n\s*/g, ' ').trim();
  return t || 'Empty caption';
}

/** How many letters (and spaces) a caption has, not counting its marks or line breaks. */
export function letterCount(text: string): number {
  return [...plainText(text).replace(/\n/g, '')].length;
}

/** Why a caption may be hard to read (stop 3d's reading speed marks), or nothing. Nothing is changed for you. */
export function readingProblems(p: Project, c: Clip): string[] {
  if (c.caption === undefined) return [];
  const out: string[] = [];
  const seconds = (c.out - c.in) / fps(p);
  const letters = letterCount(c.caption);
  const rate = seconds > 0 ? letters / seconds : Infinity;
  if (letters > 0 && rate > MAX_LETTERS_A_SECOND) out.push(`It's on screen too briefly for its words: ${Math.round(rate)} letters a second, where ${MAX_LETTERS_A_SECOND} is about as fast as most people read. Make it longer, or use fewer words.`);
  const lines = plainText(c.caption).split('\n');
  const long = lines.map((l) => [...l].length).filter((n) => n > MAX_LINE_LETTERS);
  if (long.length) out.push(`A line has ${Math.max(...long)} letters, where ${MAX_LINE_LETTERS} is the most that reads easily. Break it into two lines.`);
  if (lines.length > MAX_CAPTION_LINES) out.push(`It has ${lines.length} lines; captions read best on one or two.`);
  return out;
}

/**
 * The caption track a new caption goes on: the one asked for, or else the track of the selected
 * caption, or else caption track 1 (added if there's none yet). Null when it can't be added.
 */
function targetTrack(p: Project, trackId?: string): { project: Project; track: Track } | null {
  const want = trackId ? p.tracks.find((t) => t.id === trackId && t.kind === 'caption') : captionTracks(p)[0];
  if (want) return { project: p, track: want };
  if (trackId) return null;
  const r = addTrack(p, 'caption');
  if (!r) return null;
  return { project: r.project, track: r.project.tracks.find((t) => t.id === r.id)! };
}

/** The first frame from `frame` on where a caption fits on a track (after the caption it's inside, if it's inside one), and how long it can be there. */
export function captionRoom(p: Project, track: Track, frame: number, want = Math.max(1, Math.round(CAPTION_SECONDS * fps(p)))): { at: number; length: number } {
  const cs = sorted(track.clips);
  let at = Math.max(0, Math.round(frame));
  for (const c of cs) if (c.at <= at && at < clipEnd(c)) at = clipEnd(c);
  // Past any captions that start right there.
  for (;;) {
    const touching = cs.find((c) => c.at === at);
    if (!touching) break;
    at = clipEnd(touching);
  }
  const next = cs.find((c) => c.at > at);
  return { at, length: Math.max(1, Math.min(want, next ? next.at - at : want)) };
}

/** "c1", "c2"… one more than the highest clip id in use. */
function newClipId(p: Project): string {
  let max = 0;
  for (const t of p.tracks)
    for (const c of t.clips) {
      const n = /^c(\d+)$/.exec(c.id);
      if (n) max = Math.max(max, Number(n[1]));
    }
  return `c${max + 1}`;
}

/**
 * Adds an empty caption at the playhead (Ctrl+Shift+K), 2 seconds long or up to the next caption,
 * on a caption track (caption track 1, added if there's none yet). If the playhead is inside a
 * caption, the new one goes straight after it. Nothing else moves, on any track.
 */
export function insertCaption(p: Project, frame: number, trackId?: string, text = ''): { project: Project; clipId: string | null; at: number; reason?: 'locked' | 'full' } {
  const target = targetTrack(p, trackId);
  if (!target) return { project: p, clipId: null, at: frame, reason: trackId ? 'locked' : 'full' };
  const { project, track } = target;
  if (track.lock) return { project: p, clipId: null, at: frame, reason: 'locked' };
  const { at, length } = captionRoom(project, track, frame);
  const clip: Clip = { id: newClipId(project), caption: text.slice(0, MAX_CAPTION_TEXT), in: 0, out: length, at };
  return { project: changeTrack(project, track.id, (t) => ({ ...t, clips: sorted([...t.clips, clip]) })), clipId: clip.id, at };
}

/** Tidies typed caption text: Windows line ends made plain, at most 1000 letters. Spaces at the ends are kept while typing. */
export function cleanTyped(text: string): string {
  return text.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').slice(0, MAX_CAPTION_TEXT);
}

/** Changes a caption's text (not on a locked track). The same project when nothing changes. */
export function setCaptionText(p: Project, id: string, text: string): Project {
  const f = findClip(p, id);
  if (!f || f.clip.caption === undefined || isLocked(p, id)) return p;
  const next = cleanTyped(text);
  if (next === f.clip.caption) return p;
  return changeTrack(p, f.track.id, (t) => ({ ...t, clips: t.clips.map((c) => (c.id === id ? { ...c, caption: next } : c)) }));
}

export type CaptionStyleChange = Partial<Omit<CaptionStyle, 'outline' | 'box'>> & { outline?: CaptionStyle['outline'] | null; box?: CaptionStyle['box'] | null };

const clampInt = (v: number, lo: number, hi: number, fallback: number) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : fallback);
const isColour = (c: unknown): c is string => typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c);

/** Changes a caption track's style (not when it's locked). The same project when nothing changes. */
export function setCaptionStyle(p: Project, trackId: string, change: CaptionStyleChange): Project {
  return changeTrack(p, trackId, (t) => {
    if (t.kind !== 'caption' || t.lock) return t;
    const now = captionStyleOf(p, t);
    const { outline, box, ...rest } = change;
    const next: CaptionStyle = { ...now, ...rest };
    next.size = clampInt(next.size, TITLE_SIZE_MIN, TITLE_SIZE_MAX, now.size);
    next.weight = clampInt(next.weight / 100, 1, 9, now.weight / 100) * 100;
    if (!isColour(next.colour)) next.colour = now.colour;
    if (next.font !== 'inter' && next.font !== 'inter-display') next.font = now.font;
    if (next.place !== 'bottom' && next.place !== 'top') next.place = now.place;
    if (outline === null) delete next.outline;
    else if (outline) next.outline = { colour: isColour(outline.colour) ? outline.colour : (now.outline?.colour ?? TITLE_BLACK), width: clampInt(outline.width, 1, 100, 2) };
    if (box === null) delete next.box;
    else if (box) next.box = { colour: isColour(box.colour) ? box.colour : (now.box?.colour ?? TITLE_BLACK), opacity: clampInt(box.opacity, 0, 100, 60) };
    if (JSON.stringify(next) === JSON.stringify(now)) return t;
    return { ...t, captionStyle: next };
  });
}

/** Sets a caption track's language ("" or undefined: not set). */
export function setCaptionLanguage(p: Project, trackId: string, language: string | undefined): Project {
  return changeTrack(p, trackId, (t) => {
    if (t.kind !== 'caption' || t.lock || (t.language ?? '') === (language ?? '')) return t;
    const { language: _, ...rest } = t;
    return language && /^[a-z]{2,3}(-[A-Za-z0-9]{2,8}){0,2}$/.test(language) ? { ...rest, language } : rest;
  });
}

/** The caption on each shown caption track at a frame: what the preview draws, track 1 first. */
export function captionsAt(p: Project, frame: number): { track: Track; clip: Clip }[] {
  const out: { track: Track; clip: Clip }[] = [];
  for (const t of captionTracks(p)) {
    if (t.hidden) continue;
    const c = t.clips.find((x) => x.at <= frame && frame < clipEnd(x));
    if (c && plainText(c.caption ?? '').trim()) out.push({ track: t, clip: c });
  }
  return out;
}

/** The caption on one caption track at a frame (burned into the export, stop 3e, even when the track is hidden in the preview). */
export function captionOn(p: Project, trackId: string, frame: number): { track: Track; clip: Clip } | null {
  const t = p.tracks.find((x) => x.id === trackId && x.kind === 'caption');
  const c = t?.clips.find((x) => x.at <= frame && frame < clipEnd(x));
  return t && c && plainText(c.caption ?? '').trim() ? { track: t, clip: c } : null;
}

/** Caption tracks with at least one caption that has letters: the ones that can be exported. */
export const exportableCaptionTracks = (p: Project) => captionTracks(p).filter((t) => t.clips.some((c) => plainText(c.caption ?? '').trim()));

/**
 * A caption track's captions for a file (stop 3e): their times in seconds from the start of the
 * timeline, to the nearest thousandth (so reading the file back rounds each to the same frame),
 * in order, with empty ones left out.
 */
export function trackCues(p: Project, trackId: string): Cue[] {
  const t = p.tracks.find((x) => x.id === trackId && x.kind === 'caption');
  if (!t) return [];
  const { num, den } = p.settings.frameRate;
  const seconds = (frame: number) => Math.round((frame * den * 1000) / num) / 1000;
  return sorted(t.clips)
    .filter((c) => plainText(c.caption ?? '').trim())
    .map((c) => ({ start: seconds(c.at), end: seconds(clipEnd(c)), text: c.caption ?? '' }));
}

/** The next (or, with `back`, the previous) caption on the same track, if any. */
export function neighbourCaption(p: Project, id: string, back = false): Clip | undefined {
  const f = findClip(p, id);
  if (!f || f.track.kind !== 'caption') return undefined;
  const cs = sorted(f.track.clips);
  const i = cs.findIndex((c) => c.id === id);
  return cs[i + (back ? -1 : 1)];
}

// ---- importing ----

export interface PlacedCues {
  project: Project;
  trackId: string | null;
  count: number;
  /** Notes on what was changed to fit the timeline. */
  notes: string[];
}

/**
 * Puts a caption file's captions onto a new caption track named `name`, from `offset` (a timeline
 * frame: 0, the start of the timeline, or the playhead). Times are rounded to the nearest frame.
 * Captions that overlap in the file are shortened so each ends where the next starts. Null track
 * when there are already 4 caption tracks.
 */
export function placeCues(p: Project, cues: readonly Cue[], name: string, offset = 0): PlacedCues {
  const added = addTrack(p, 'caption');
  if (!added) return { project: p, trackId: null, count: 0, notes: [] };
  const rate = fps(p);
  const notes = new Set<string>();
  const sortedCues = [...cues].sort((a, b) => a.start - b.start || a.end - b.end);
  if (cues.some((c, i) => i > 0 && c.start < cues[i - 1].start)) notes.add('The captions in the file were out of order, so they were put in order of time.');
  const clips: Clip[] = [];
  let id = Number(newClipId(added.project).slice(1));
  let shortened = 0;
  let joined = 0;
  for (const cue of sortedCues) {
    let at = Math.max(0, Math.round(cue.start * rate)) + offset;
    let end = Math.max(at + 1, Math.round(cue.end * rate) + offset);
    const prev = clips.at(-1);
    if (prev) {
      const prevEnd = clipEnd(prev);
      if (at < prevEnd) {
        if (at > prev.at) {
          // The one before is cut short, to end where this one starts.
          prev.out = at - prev.at;
          shortened++;
        } else {
          // Both start on the same frame: the two become one caption.
          prev.caption = `${prev.caption}\n${cue.text}`.slice(0, MAX_CAPTION_TEXT);
          prev.out = Math.max(prev.out, end - prev.at);
          joined++;
          continue;
        }
      }
    }
    at = Math.max(at, prev ? clipEnd(prev) : 0);
    end = Math.max(end, at + 1);
    clips.push({ id: `c${id++}`, caption: cue.text, in: 0, out: end - at, at });
  }
  if (shortened) notes.add(`${shortened === 1 ? '1 caption overlapped the next one, so it was' : `${shortened} captions overlapped the next ones, so they were`} shortened to end where the next one starts.`);
  if (joined) notes.add(`${joined === 1 ? '2 captions started at the same moment, so they were' : `${joined} pairs of captions started at the same moment, so each pair was`} made into one.`);
  const clean = name.replace(/\s+/g, ' ').trim().slice(0, TRACK_NAME_MAX);
  const project = changeTrack(added.project, added.id, (t) => ({ ...t, ...(clean ? { name: clean } : {}), clips }));
  return { project, trackId: added.id, count: clips.length, notes: [...notes] };
}

/** A track name from a caption file's name: "My film.en.srt" becomes "My film.en". */
export function trackNameFromFile(fileName: string): string {
  return fileName.replace(/\.(srt|vtt)$/i, '').slice(0, TRACK_NAME_MAX);
}

/** A language a caption file's name gives, such as "film.es.srt" or "film_fr.vtt": its code, if it's one offered. */
export function languageFromFile(fileName: string): string | undefined {
  const m = /[._-]([a-z]{2})\.(srt|vtt)$/i.exec(fileName);
  const code = m?.[1].toLowerCase();
  return code && CAPTION_LANGUAGES.some((l) => l.id === code) ? code : undefined;
}

// ---- drawing ----

/** One run of a caption's line: some letters, bold or slanted or neither. */
export interface CaptionRun {
  text: string;
  bold: boolean;
  slant: boolean;
}

/** A caption's lines as runs, read from its <b> and <i> marks (marks left open run to the end of the line). */
export function captionRuns(text: string): CaptionRun[][] {
  return text.split('\n').map((line) => {
    const runs: CaptionRun[] = [];
    let bold = false;
    let slant = false;
    for (const part of line.split(/(<\/?[bi]>)/)) {
      const m = /^<(\/)?([bi])>$/.exec(part);
      if (m) {
        if (m[2] === 'b') bold = !m[1];
        else slant = !m[1];
        continue;
      }
      if (part) runs.push({ text: part, bold, slant });
    }
    return runs;
  });
}

/** Fits a caption's lines into `width`: a line too wide is broken between words. `measure` gives a run's width. */
export function wrapRuns(lines: CaptionRun[][], width: number, measure: (r: CaptionRun) => number): CaptionRun[][] {
  const out: CaptionRun[][] = [];
  for (const line of lines) {
    const words: CaptionRun[] = line.flatMap((r) => r.text.split(/(\s+)/).filter(Boolean).map((t) => ({ ...r, text: t })));
    let cur: CaptionRun[] = [];
    let w = 0;
    for (const word of words) {
      const ww = measure(word);
      const space = /^\s+$/.test(word.text);
      if (!space && cur.length && w + ww > width) {
        while (cur.length && /^\s+$/.test(cur.at(-1)!.text)) cur.pop();
        out.push(cur);
        cur = [];
        w = 0;
      }
      if (space && cur.length === 0) continue;
      cur.push(word);
      w += ww;
    }
    while (cur.length && /^\s+$/.test(cur.at(-1)!.text)) cur.pop();
    out.push(cur);
  }
  return out;
}

/** Captions sit inside the title-safe area: this far in from each edge, as a part of the frame. */
export const CAPTION_SAFE = 0.1;
