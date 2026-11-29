// Levels and fades (docs/Plan_Mixing.md, step B). Pure functions, shared by playback and, from
// stop 1e, by the export, so what you hear in the preview is what you get in the file.
//
// Levels are in decibels (dB): 0 dB leaves the sound as it is, -60 dB and below is silent, and
// +12 dB is the most. Fades are whole frames long.
//
// - A picture fade-in of n frames shows the clip's first frame black and its frame n at full
//   brightness; a fade-out shows its last frame black.
// - A sound fade-in starts silent at the clip's start and reaches full level n frames later; a
//   fade-out starts n frames before the clip's end and is silent at its end.
import type { Project } from './project';
import { clipLength, findClip, fitFades, withLinked, type Clip, type Track } from './timeline';
import { isLocked } from './tracks';
import { clipEnvelopeValue, envelopeChanges } from './envelopes';
import { crossfadeAt, type ClipCrossfades } from './transitions';

export const SILENT_DB = -60;
export const MAX_DB = 12;

export type FadeShape = NonNullable<Clip['fadeIn']>['shape'];

/** The fade shapes, in the order they're offered. Smooth is the default. */
export const FADE_SHAPES: readonly { id: FadeShape; label: string }[] = [
  { id: 'smooth', label: 'Smooth' },
  { id: 'linear', label: 'Linear' },
  { id: 'fast', label: 'Fast' },
  { id: 'slow', label: 'Slow' },
];

/** A level as a multiplier: 0 dB is 1, -6 dB about 0.5, silent is 0. */
export function dbToGain(db: number): number {
  return db <= SILENT_DB ? 0 : 10 ** (db / 20);
}

/** A multiplier as a level; silent is -Infinity. */
export function gainToDb(gain: number): number {
  return gain > 0 ? 20 * Math.log10(gain) : -Infinity;
}

/** Keeps a level in range, to a tenth of a dB. */
export function clampDb(db: number): number {
  if (!Number.isFinite(db)) return db > 0 ? MAX_DB : SILENT_DB;
  return Math.min(MAX_DB, Math.max(SILENT_DB, Math.round(db * 10) / 10));
}

/** "0.0 dB", "+3.5 dB", "−6.0 dB", "Silent". */
export function dbText(db: number): string {
  if (db <= SILENT_DB) return 'Silent';
  const v = Math.abs(db).toFixed(1);
  return `${db > 0.04 ? '+' : db < -0.04 ? '−' : ''}${v} dB`;
}

/** How far through a fade's shape a point is: x from 0 (start) to 1 (full), giving 0 to 1. */
export function fadeCurve(shape: FadeShape, x: number): number {
  const t = Math.min(1, Math.max(0, x));
  switch (shape) {
    case 'linear':
      return t;
    case 'fast':
      return 1 - (1 - t) * (1 - t);
    case 'slow':
      return t * t;
    default:
      return t * t * (3 - 2 * t);
  }
}

// ---- pictures ----

/** How bright a clip's picture is at a timeline frame: 0 is black, 1 is as it is. */
export function pictureFade(clip: Clip, frame: number): number {
  const k = frame - clip.at;
  const len = clipLength(clip);
  let v = 1;
  if (clip.fadeIn && k < clip.fadeIn.frames) v *= fadeCurve(clip.fadeIn.shape, k / clip.fadeIn.frames);
  if (clip.fadeOut && len - 1 - k < clip.fadeOut.frames) v *= fadeCurve(clip.fadeOut.shape, (len - 1 - k) / clip.fadeOut.frames);
  return v;
}

// ---- sound ----

/** The fade multiplier for a sound clip, `t` seconds after the clip's start. */
export function soundFade(clip: Clip, t: number, rate: number): number {
  const total = clipLength(clip) / rate;
  let v = 1;
  if (clip.fadeIn) {
    const d = clip.fadeIn.frames / rate;
    if (t < d) v *= fadeCurve(clip.fadeIn.shape, t / d);
  }
  if (clip.fadeOut) {
    const d = clip.fadeOut.frames / rate;
    if (total - t < d) v *= fadeCurve(clip.fadeOut.shape, (total - t) / d);
  }
  return v;
}

/**
 * A sound clip's own level, fades, volume envelope and crossfades (`xf`, stop 2d) together, `t`
 * seconds after its start.
 */
export function clipGainAt(clip: Clip, t: number, rate: number, xf: ClipCrossfades = {}): number {
  return dbToGain(clip.gain ?? 0) * soundFade(clip, t, rate) * dbToGain(clipEnvelopeValue(clip, 'volume', t * rate)) * crossfadeAt(xf, clip, t, rate);
}

/**
 * The clip's level from `t0` to `t1` seconds after its start: a single number when it doesn't
 * change there, or evenly spaced values (at least one every 2 ms) to be played as a smooth line.
 */
export function clipEnvelope(clip: Clip, rate: number, t0: number, t1: number, xf: ClipCrossfades = {}): number | Float32Array {
  const total = clipLength(clip) / rate;
  const inEnd = Math.max(clip.fadeIn ? clip.fadeIn.frames / rate : 0, xf.in ? xf.in.frames / rate : 0);
  const outStart = Math.min(clip.fadeOut ? total - clip.fadeOut.frames / rate : total, xf.out ? total - xf.out.frames / rate : total);
  if (t0 >= inEnd && t1 <= outStart && !envelopeChanges(clip.envelopes?.volume, t0 * rate, t1 * rate)) return clipGainAt(clip, t0, rate, xf);
  const n = Math.max(2, Math.ceil((t1 - t0) * 500) + 1);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = clipGainAt(clip, t0 + ((t1 - t0) * i) / (n - 1), rate, xf);
  return out;
}

const audioTracks = (p: Project) => p.tracks.filter((t) => t.kind === 'audio');

/** A sound track's fader as a multiplier, with mute and solo: when any track is solo, only solo tracks play. */
export function trackGain(p: Project, track: Track): number {
  const anySolo = audioTracks(p).some((t) => t.solo);
  if (track.mute || (anySolo && !track.solo)) return 0;
  return dbToGain(track.level ?? 0);
}

/** Keeps a pan in range: -100 (left) to 100 (right), whole steps. */
export function clampPan(pan: number): number {
  if (!Number.isFinite(pan)) return 0;
  return Math.min(100, Math.max(-100, Math.round(pan)));
}

/**
 * A pan as left and right multipliers. The centre leaves the sound as it is, so a project sounds
 * the same as before pan existed. Turning towards one side keeps that side as it is and turns
 * the other side down along a quarter of a cosine: 3 dB down halfway, silent at the end (the
 * −3 dB pan law, docs/Plan_Mixing.md question 6). It never makes anything louder.
 */
export function panGains(pan: number): { left: number; right: number } {
  const p = clampPan(pan) / 100;
  const far = Math.cos((Math.abs(p) * Math.PI) / 2);
  const off = Math.abs(far) < 1e-9 ? 0 : far;
  return p < 0 ? { left: 1, right: off } : { left: p > 0 ? off : 1, right: 1 };
}

/** "Centre", "Left 30", "Right 100". */
export function panText(pan: number): string {
  const p = clampPan(pan);
  return p === 0 ? 'Centre' : p < 0 ? `Left ${-p}` : `Right ${p}`;
}

export function masterGain(p: Project): number {
  return dbToGain(p.master?.level ?? 0);
}

/** The level to give a clip so its loudest point is at `target` dB (normalize). Null for silence. */
export function normalizeLevel(peak: number, target = -1): number | null {
  if (!(peak > 1e-6)) return null;
  return clampDb(target - gainToDb(peak));
}

// ---- edits (each returns a new project) ----

/** Changes some clips; the same project back when none of them changed. */
function mapClipsById(p: Project, ids: ReadonlySet<string>, f: (c: Clip) => Clip): Project {
  let changed = false;
  const tracks = p.tracks.map((t) => {
    if (!t.clips.some((c) => ids.has(c.id))) return t;
    const clips = t.clips.map((c) => {
      const next = ids.has(c.id) ? f(c) : c;
      if (next !== c) changed = true;
      return next;
    });
    return { ...t, clips };
  });
  return changed ? { ...p, tracks } : p;
}

/** The sound clips among these clips and their linked partners. */
export function soundClips(p: Project, ids: Iterable<string>): string[] {
  return [...withLinked(p, ids)].filter((id) => findClip(p, id)?.track.kind === 'audio' && !isLocked(p, id));
}

/** Sets the level of the sound clips among `ids` (a picture clip's own sound counts). */
export function setClipGain(p: Project, ids: Iterable<string>, db: number | ((c: Clip) => number)): Project {
  const set = new Set(soundClips(p, ids));
  if (set.size === 0) return p;
  return mapClipsById(p, set, (c) => {
    const v = clampDb(typeof db === 'function' ? db(c) : db);
    if (v === (c.gain ?? 0)) return c;
    const { gain: _, ...rest } = c;
    return v === 0 ? rest : { ...rest, gain: v };
  });
}

export type FadeEnd = 'in' | 'out';

/** Which clips a fade change applies to. */
export interface FadeOptions {
  /** Their linked partners too (Alt), not just the clips given (docs/Plan_SplitEdits.md). */
  withPartners?: boolean;
}

const fadeTargets = (p: Project, ids: Iterable<string>, options: FadeOptions) =>
  new Set([...(options.withPartners ? withLinked(p, ids) : ids)].filter((id) => findClip(p, id) && !isLocked(p, id)));

/**
 * Sets a fade's length (frames; 0 removes it) on clips (and, with `withPartners`, their linked
 * partners), keeping its shape (smooth for a new fade). It's shortened if it would overlap the
 * fade at the other end.
 */
export function setFade(p: Project, ids: Iterable<string>, end: FadeEnd, frames: number, shape?: FadeShape, options: FadeOptions = {}): Project {
  const set = fadeTargets(p, ids, options);
  if (set.size === 0) return p;
  const key = end === 'in' ? 'fadeIn' : 'fadeOut';
  const other = end === 'in' ? 'fadeOut' : 'fadeIn';
  return mapClipsById(p, set, (c) => {
    const room = clipLength(c) - (c[other]?.frames ?? 0);
    const n = Math.max(0, Math.min(room, Math.round(frames)));
    const { [key]: old, ...rest } = c;
    if (n === 0) return old ? rest : c;
    const next = { frames: n, shape: shape ?? old?.shape ?? 'smooth' };
    return old && old.frames === next.frames && old.shape === next.shape ? c : { ...rest, [key]: next };
  });
}

/** Changes a fade's shape, where there is that fade. */
export function setFadeShape(p: Project, ids: Iterable<string>, end: FadeEnd, shape: FadeShape, options: FadeOptions = {}): Project {
  const key = end === 'in' ? 'fadeIn' : 'fadeOut';
  const set = new Set([...fadeTargets(p, ids, options)].filter((id) => findClip(p, id)?.clip[key]));
  if (set.size === 0) return p;
  return mapClipsById(p, set, (c) => (c[key]!.shape === shape ? c : { ...c, [key]: { ...c[key]!, shape } }));
}

/** Changes a sound track's fader, mute, solo or pan. Default values are left out of the file. */
export function setTrackMix(p: Project, trackId: string, change: { level?: number; mute?: boolean; solo?: boolean; pan?: number }): Project {
  let changed = false;
  const tracks = p.tracks.map((t) => {
    if (t.id !== trackId) return t;
    const next: Track = { ...t };
    if (change.level !== undefined) next.level = clampDb(change.level);
    if (change.mute !== undefined) next.mute = change.mute;
    if (change.solo !== undefined) next.solo = change.solo;
    if (change.pan !== undefined) next.pan = clampPan(change.pan);
    if (next.level === 0) delete next.level;
    if (!next.mute) delete next.mute;
    if (!next.solo) delete next.solo;
    if (!next.pan) delete next.pan;
    changed = next.level !== t.level || next.mute !== t.mute || next.solo !== t.solo || next.pan !== t.pan;
    return changed ? next : t;
  });
  return changed ? { ...p, tracks } : p;
}

export function setMasterLevel(p: Project, db: number): Project {
  const v = clampDb(db);
  if (v === (p.master?.level ?? 0)) return p;
  const { master: _, ...rest } = p;
  return v === 0 ? rest : { ...rest, master: { level: v } };
}

/**
 * Whether two projects differ only in the mixer (faders, mute, solo, pan, master) or in a track's
 * name or lock, so playback can carry on. Anything that changes the picture (hiding a track, its
 * opacity or blend mode) isn't.
 */
export function onlyMixerChanged(a: Project, b: Project): boolean {
  if (a.media !== b.media || a.settings !== b.settings || a.tracks.length !== b.tracks.length) return false;
  return a.tracks.every((t, i) => t.id === b.tracks[i].id && t.clips === b.tracks[i].clips && !!t.hidden === !!b.tracks[i].hidden && t.opacity === b.tracks[i].opacity && t.blend === b.tracks[i].blend && t.colour === b.tracks[i].colour && t.captionStyle === b.tracks[i].captionStyle);
}

/**
 * Match fades on picture and sound: copies a clip's fades onto its linked partner (shortened if
 * the partner is shorter).
 */
export function matchFades(p: Project, id: string): Project {
  const c = findClip(p, id)?.clip;
  const partner = c?.linkedTo ? findClip(p, c.linkedTo)?.clip : undefined;
  if (!c || !partner || isLocked(p, partner.id)) return p;
  const { fadeIn: _, fadeOut: __, ...rest } = partner;
  const next = fitFades({ ...rest, ...(c.fadeIn ? { fadeIn: c.fadeIn } : {}), ...(c.fadeOut ? { fadeOut: c.fadeOut } : {}) });
  if (JSON.stringify([next.fadeIn, next.fadeOut]) === JSON.stringify([partner.fadeIn, partner.fadeOut])) return p;
  return mapClipsById(p, new Set([partner.id]), () => next);
}
