// Crossfades and transitions (the Boundary; stop 2d, docs/Plan_Phase2.md section 2.4). Pure
// functions, shared by the timeline, the preview, the export and the tests.
//
// Where two clips on a track overlap, the overlap is the crossfade: the later clip takes over from
// the earlier one over those frames. The later clip says how (project.ts `transition`): for
// pictures, Dissolve, Dip to black, Dip to white, Wipe or Push (the last two going left, right, up
// or down); for sound, an equal-power crossfade (the level stays steady) or a straight one.
//
// Picture frame k of a crossfade starting at frame s, n frames long, is drawn at (k - s + 0.5) / n
// of the way through: halfway through its first frame and its last, so the frames are spaced
// evenly and the middle is exactly half and half.
import type { Project } from './project';
import { clipEnd, findClip, fps, inSync, overlapsOk, type Clip, type Track } from './timeline';
import { isLocked } from './tracks';

export type TransitionKind = 'dissolve' | 'dip-black' | 'dip-white' | 'wipe' | 'push';
export type Direction = 'left' | 'right' | 'up' | 'down';
export type SoundCurve = 'equal' | 'straight';

/** The transitions, in the order they're offered. Dissolve is the default. */
export const TRANSITIONS: readonly { id: TransitionKind; label: string; help: string }[] = [
  { id: 'dissolve', label: 'Dissolve', help: 'the next picture shows through, little by little' },
  { id: 'dip-black', label: 'Dip to black', help: 'fades to black, then up into the next picture' },
  { id: 'dip-white', label: 'Dip to white', help: 'fades to white, then into the next picture' },
  { id: 'wipe', label: 'Wipe', help: 'an edge moves across, uncovering the next picture' },
  { id: 'push', label: 'Push', help: 'the next picture slides in and pushes this one out' },
];

/** Which way a Wipe's edge, or a Push's pictures, move. Left is the default. */
export const DIRECTIONS: readonly { id: Direction; label: string }[] = [
  { id: 'left', label: 'Left' },
  { id: 'right', label: 'Right' },
  { id: 'up', label: 'Up' },
  { id: 'down', label: 'Down' },
];

/** The shapes of a sound crossfade. Equal power is the default. */
export const SOUND_CURVES: readonly { id: SoundCurve; label: string; help: string }[] = [
  { id: 'equal', label: 'Equal power', help: 'the level stays steady through the middle' },
  { id: 'straight', label: 'Straight', help: 'the level dips a little in the middle' },
];

/** A transition made from the Transitions tab or Ctrl+T lasts this long, or as long as the clips allow. */
export const TRANSITION_SECONDS = 1;

export const hasDirection = (kind: TransitionKind) => kind === 'wipe' || kind === 'push';
export const transitionLabel = (kind: TransitionKind) => TRANSITIONS.find((t) => t.id === kind)!.label;
export const directionLabel = (dir: Direction) => DIRECTIONS.find((d) => d.id === dir)!.label;

/** How a clip takes over from the one it overlaps, with the defaults filled in. */
export function transitionOf(c: Clip): { kind: TransitionKind; dir: Direction; curve: SoundCurve } {
  return { kind: c.transition?.kind ?? 'dissolve', dir: c.transition?.dir ?? 'left', curve: c.transition?.curve ?? 'equal' };
}

/** "Dissolve", "Wipe left". */
export function transitionName(c: Clip): string {
  const t = transitionOf(c);
  return hasDirection(t.kind) ? `${transitionLabel(t.kind)} ${directionLabel(t.dir).toLowerCase()}` : transitionLabel(t.kind);
}

// ---- finding crossfades ----

/** An overlap of two clips on a track. */
export interface Crossfade {
  trackId: string;
  earlier: Clip;
  later: Clip;
  /** The first frame of the overlap. */
  start: number;
  /** How many frames long it is. */
  frames: number;
}

const byStart = (clips: readonly Clip[]) => [...clips].sort((a, b) => a.at - b.at);

/** The crossfades on a track, earliest first. */
export function crossfadesOn(track: Track): Crossfade[] {
  const cs = byStart(track.clips);
  const out: Crossfade[] = [];
  for (let i = 1; i < cs.length; i++) {
    const a = cs[i - 1];
    const b = cs[i];
    if (b.at < clipEnd(a)) out.push({ trackId: track.id, earlier: a, later: b, start: b.at, frames: clipEnd(a) - b.at });
  }
  return out;
}

export function crossfades(p: Project): Crossfade[] {
  return p.tracks.flatMap(crossfadesOn);
}

/** The crossfade a clip takes over in (the clip is its later clip), if any. */
export function crossfadeOf(p: Project, laterId: string): Crossfade | undefined {
  const f = findClip(p, laterId);
  return f ? crossfadesOn(f.track).find((x) => x.later.id === laterId) : undefined;
}

/** How far through a picture transition a timeline frame is, 0 to 1 (see the top of this file). */
export function transitionProgress(x: { start: number; frames: number }, frame: number): number {
  return Math.min(1, Math.max(0, (frame - x.start + 0.5) / x.frames));
}

// ---- sound ----

/** A sound crossfade's level at x (0: its start, 1: its end) for the clip coming in; the clip going out has it at 1 - x. */
export function crossfadeGain(curve: SoundCurve, x: number): number {
  const t = Math.min(1, Math.max(0, x));
  return curve === 'straight' ? t : Math.sin((t * Math.PI) / 2);
}

/** A clip's crossfades: the one it fades in over (at its start) and the one it fades out over (at its end), in frames. */
export interface ClipCrossfades {
  in?: { frames: number; curve: SoundCurve };
  out?: { frames: number; curve: SoundCurve };
}

export function clipCrossfades(track: Track | undefined, clip: Clip): ClipCrossfades {
  if (!track) return {};
  const out: ClipCrossfades = {};
  for (const x of crossfadesOn(track)) {
    if (x.later.id === clip.id) out.in = { frames: x.frames, curve: transitionOf(x.later).curve };
    if (x.earlier.id === clip.id) out.out = { frames: x.frames, curve: transitionOf(x.later).curve };
  }
  return out;
}

/** The crossfade multiplier for a sound clip, `t` seconds after its start (1 outside its crossfades). */
export function crossfadeAt(xf: ClipCrossfades, clip: Clip, t: number, rate: number): number {
  let v = 1;
  if (xf.in) {
    const d = xf.in.frames / rate;
    if (t < d) v *= crossfadeGain(xf.in.curve, t / d);
  }
  if (xf.out) {
    const d = xf.out.frames / rate;
    const left = (clip.out - clip.in) / rate - t;
    if (left < d) v *= crossfadeGain(xf.out.curve, left / d);
  }
  return v;
}

// ---- edits ----

/** Clips in sync with their partners, none before frame 0, and the overlap rules kept. */
function valid(p: Project): boolean {
  if (!overlapsOk(p)) return false;
  for (const t of p.tracks)
    for (const c of t.clips) {
      if (c.at < 0) return false;
      const o = c.linkedTo ? findClip(p, c.linkedTo)?.clip : undefined;
      if (o && !inSync(c, o)) return false;
    }
  return true;
}

/**
 * The clips that move with a clip when a crossfade before it gets longer or shorter: it and every
 * later clip on its track, their linked partners, and the later clips on the partners' tracks, so
 * nothing on those tracks drifts out of step.
 */
function laterGroup(p: Project, trackId: string, from: number): Set<string> {
  const group = new Set(p.tracks.find((t) => t.id === trackId)!.clips.filter((c) => c.at >= from).map((c) => c.id));
  for (let changed = true; changed; ) {
    changed = false;
    for (const id of [...group]) {
      const partner = findClip(p, id)?.clip.linkedTo;
      if (partner && !group.has(partner) && findClip(p, partner)) {
        group.add(partner);
        changed = true;
      }
    }
    for (const t of p.tracks) {
      const mine = t.clips.filter((c) => group.has(c.id));
      if (!mine.length) continue;
      const first = Math.min(...mine.map((c) => c.at));
      for (const c of t.clips)
        if (c.at >= first && !group.has(c.id)) {
          group.add(c.id);
          changed = true;
        }
    }
  }
  return group;
}

const shift = (p: Project, ids: ReadonlySet<string>, by: number): Project => ({
  ...p,
  tracks: p.tracks.map((t) => (t.clips.some((c) => ids.has(c.id)) ? { ...t, clips: byStart(t.clips.map((c) => (ids.has(c.id) ? { ...c, at: c.at + by } : c))) } : t)),
});

/** The clip just before a clip on its track (the one it overlaps or follows). */
function before(track: Track, c: Clip): Clip | undefined {
  return byStart(track.clips.filter((o) => o.id !== c.id && o.at < c.at)).at(-1);
}

/**
 * Makes the overlap between a clip and the clip before it `frames` long (0 removes it), by moving
 * the clip and everything after it (see laterGroup) back or on. The clips' own frames don't
 * change. When that many frames isn't possible (the clips are too short, or something on another
 * track is in the way), as close as it can. Nothing on a locked track changes. `frames` in the
 * result is the overlap's length afterwards.
 */
export function setCrossfadeLength(p: Project, laterId: string, frames: number): { project: Project; frames: number } {
  const f = findClip(p, laterId);
  const prev = f ? before(f.track, f.clip) : undefined;
  if (!f || !prev) return { project: p, frames: 0 };
  const now = clipEnd(prev) - f.clip.at;
  if (now < 0) return { project: p, frames: 0 };
  if (isLocked(p, laterId) || isLocked(p, prev.id)) return { project: p, frames: now };
  const group = laterGroup(p, f.track.id, f.clip.at);
  if ([...group].some((id) => isLocked(p, id))) return { project: p, frames: now };
  const want = Math.max(0, Math.round(frames));
  const step = want > now ? -1 : 1;
  for (let n = want; n !== now; n += step) {
    const next = shift(p, group, now - n);
    if (valid(next)) return { project: next, frames: n };
  }
  return { project: p, frames: now };
}

/** Sets how clips take over in their crossfades: the transition and its direction (pictures), the curve (sound). Defaults aren't saved. */
export function setTransition(p: Project, ids: Iterable<string>, change: { kind?: TransitionKind; dir?: Direction; curve?: SoundCurve }): Project {
  const set = new Set([...ids].filter((id) => !isLocked(p, id)));
  let changed = false;
  const tracks = p.tracks.map((t) => {
    if (!t.clips.some((c) => set.has(c.id))) return t;
    return {
      ...t,
      clips: t.clips.map((c) => {
        if (!set.has(c.id)) return c;
        const now = transitionOf(c);
        const kind = t.kind === 'video' ? (change.kind ?? now.kind) : 'dissolve';
        const dir = t.kind === 'video' ? (change.dir ?? now.dir) : 'left';
        const curve = t.kind === 'audio' ? (change.curve ?? now.curve) : 'equal';
        const tr: NonNullable<Clip['transition']> = {};
        if (kind !== 'dissolve') tr.kind = kind;
        if (dir !== 'left') tr.dir = dir;
        if (curve !== 'equal') tr.curve = curve;
        const { transition: _, ...rest } = c;
        const next: Clip = Object.keys(tr).length ? { ...rest, transition: tr } : rest;
        if (JSON.stringify(next.transition) === JSON.stringify(c.transition)) return c;
        changed = true;
        return next;
      }),
    };
  });
  return changed ? { ...p, tracks } : p;
}

/** A cut: two clips on a track that touch, with no crossfade yet. */
export interface Cut {
  trackId: string;
  earlier: Clip;
  later: Clip;
  at: number;
}

export function cutsOn(track: Track): Cut[] {
  const cs = byStart(track.clips);
  const out: Cut[] = [];
  for (let i = 1; i < cs.length; i++) if (clipEnd(cs[i - 1]) === cs[i].at) out.push({ trackId: track.id, earlier: cs[i - 1], later: cs[i], at: cs[i].at });
  return out;
}

/**
 * Puts a transition where a clip meets the clip before it: at a cut, the clip and the ones after
 * it move back to make an overlap one second long (or as long as the clips allow); on a crossfade
 * already there, just its type changes. The clip's linked sound crossfades too, over the same frames.
 */
export function addTransition(p: Project, laterId: string, kind: TransitionKind = 'dissolve', dir?: Direction): { project: Project; frames: number } {
  const f = findClip(p, laterId);
  if (!f) return { project: p, frames: 0 };
  const x = crossfadeOf(p, laterId);
  const r = x ? { project: p, frames: x.frames } : setCrossfadeLength(p, laterId, Math.round(TRANSITION_SECONDS * fps(p)));
  if (r.frames === 0) return r;
  return { project: setTransition(r.project, [laterId], { kind, ...(dir ? { dir } : {}) }), frames: r.frames };
}

/**
 * Ctrl+T, or a transition chosen in the Transitions tab: on the crossfade at the playhead (a
 * picture track's first), its type changes; otherwise a new one at the cut nearest the playhead,
 * on a picture track if there's one there. A message says what happened.
 */
export function transitionNearPlayhead(p: Project, frame: number, kind: TransitionKind = 'dissolve', dir?: Direction): { project: Project; message: string; laterId?: string } {
  const open = (t: Track) => !t.lock;
  const order = [...p.tracks.filter((t) => t.kind === 'video'), ...p.tracks.filter((t) => t.kind === 'audio')].filter(open);
  const name = hasDirection(kind) && dir ? `${transitionLabel(kind)} ${directionLabel(dir).toLowerCase()}` : transitionLabel(kind);
  for (const t of order) {
    const x = crossfadesOn(t).find((c) => c.start <= frame && frame < c.start + c.frames);
    if (x) {
      const next = t.kind === 'video' ? setTransition(p, [x.later.id], { kind, ...(dir ? { dir } : {}) }) : p;
      return { project: next, message: t.kind === 'video' ? `The crossfade is now ${name}.` : 'That crossfade is between sound clips: it has no picture transition.', laterId: x.later.id };
    }
  }
  let best: Cut | undefined;
  for (const t of order)
    for (const c of cutsOn(t)) {
      const better = !best || Math.abs(c.at - frame) < Math.abs(best.at - frame);
      if (better) best = c;
    }
  if (!best) return { project: p, message: 'There are no two clips touching to put a transition between. Put two clips side by side first.' };
  const r = addTransition(p, best.later.id, kind, dir);
  if (r.frames === 0) return { project: p, message: "There's no room for a transition at that cut: the clips are too short, or something on another track is in the way." };
  return { project: r.project, message: `Added a ${name} transition, ${r.frames} frames long. The clips after it moved back to make the overlap.`, laterId: best.later.id };
}
