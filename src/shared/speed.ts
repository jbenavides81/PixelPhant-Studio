// Speed changes (stop 2f, docs/Plan_Phase2.md section 2.6): a clip's speed, 25% to 400%, set in the
// Clip tab or by stretching its end with Ctrl+Alt. Pure functions, shared by the timeline, the
// Clip tab and the tests.
//
// A clip's times stay in whole timeline frames (project.ts `speed`): at another speed, frame k of
// the clip shows its file at (in + k) × speed frames. Changing the speed keeps the clip showing the
// same part of its file, starting at the same place on the timeline: at half speed it gets twice
// as long, and later clips move along to make room (as for a drop); faster, it gets shorter and
// leaves a gap. A video's own sound changes speed with it, so they stay in sync. Fades and
// envelope points stretch with the clip.
import type { Project } from './project';
import { allClips, clipEnd, findClip, mediaFrames, mediaOf, overlapsOk, speedOf, withLinked, type Clip } from './timeline';
import { isLocked } from './tracks';

export const SPEED_MIN = 25;
export const SPEED_MAX = 400;

/** Keeps a speed in range, to a tenth of a percent. */
export function clampSpeed(v: number): number {
  if (!Number.isFinite(v)) return 100;
  return Math.min(SPEED_MAX, Math.max(SPEED_MIN, Math.round(v * 10) / 10));
}

/** "100%", "50%", "33.3%". */
export function speedText(c: Clip): string {
  return `${Number((c.speed ?? 100).toFixed(1))}%`;
}

/** Whether a clip can change speed: video and sound can; still pictures and titles have no time of their own. */
export function canChangeSpeed(p: Project, c: Clip): boolean {
  const m = mediaOf(p, c);
  return !!m && m.kind !== 'image';
}

/** Whether a clip's sound keeps its pitch at another speed (the default). */
export const keepsPitch = (c: Clip) => c.keepPitch !== false;

const scale = (n: number, r: number) => Math.round(n * r);

/** A clip at a new speed `next` (a multiplier), its in point and length worked out by the caller. */
function withSpeed(c: Clip, next: number, inPoint: number, length: number): Clip {
  const ratio = length / (c.out - c.in);
  const { speed: _, fadeIn, fadeOut, envelopes, ...rest } = c;
  const out: Clip = { ...rest, in: inPoint, out: inPoint + length };
  const pct = Math.round(next * 1000) / 10;
  if (pct !== 100) out.speed = pct;
  // Fades and envelope points stretch with the clip, as the picture and sound do.
  const fit = (f: NonNullable<Clip['fadeIn']> | undefined) => (f ? { ...f, frames: Math.max(1, Math.min(length, scale(f.frames, ratio))) } : undefined);
  const fi = fit(fadeIn);
  let fo = fit(fadeOut);
  if (fi && fo && fi.frames + fo.frames > length) fo = length - fi.frames > 0 ? { ...fo, frames: length - fi.frames } : undefined;
  if (fi) out.fadeIn = fi;
  if (fo) out.fadeOut = fo;
  if (envelopes) {
    const env: NonNullable<Clip['envelopes']> = {};
    for (const [kind, pts] of Object.entries(envelopes) as [keyof typeof envelopes, NonNullable<(typeof envelopes)['volume']>][]) {
      if (!pts) continue;
      const moved: typeof pts = [];
      for (const pt of pts) {
        const f = Math.min(length, scale(pt.f, ratio));
        if (moved.length && moved[moved.length - 1].f >= f) moved[moved.length - 1] = { ...pt, f: moved[moved.length - 1].f };
        else moved.push({ ...pt, f });
      }
      const last = moved[moved.length - 1];
      if (last?.s) moved[moved.length - 1] = { f: last.f, v: last.v };
      env[kind] = moved;
    }
    out.envelopes = env;
  }
  return out;
}

/**
 * Sets the speed (percent) of clips and their linked partners. Each keeps showing the same part of
 * its file from the same place on the timeline; a video and its sound keep in step. Where a clip
 * would now run past its file's end, it's shortened. Longer clips push later ones along on every
 * track, as a drop does. Nothing on a locked track changes; still pictures and titles have no speed.
 */
export function setSpeed(p: Project, ids: Iterable<string>, percent: number): Project {
  const pct = clampSpeed(percent);
  const next = pct / 100;
  const group = [...withLinked(p, ids)].map((id) => findClip(p, id)!).filter((f) => f && canChangeSpeed(p, f.clip) && !isLocked(p, f.clip.id) && !(f.clip.linkedTo && isLocked(p, f.clip.linkedTo)));
  if (group.length === 0 || group.every((f) => speedOf(f.clip) === next)) return p;
  // Each video with its sound: the one that starts first keeps its place in its file; its partner
  // keeps the same distance from it on the timeline, so they stay in step.
  const changed = new Map<string, Clip>();
  for (const f of group) {
    if (changed.has(f.clip.id)) continue;
    const partner = f.clip.linkedTo ? group.find((g) => g.clip.id === f.clip.linkedTo) : undefined;
    const pair = partner ? [f.clip, partner.clip].sort((a, b) => a.at - b.at) : [f.clip];
    const s = speedOf(pair[0]);
    const anchorIn = Math.round((pair[0].in * s) / next);
    let ins = pair.map((c) => anchorIn + (c.at - pair[0].at));
    const lift = Math.max(0, -Math.min(...ins));
    ins = ins.map((v) => v + lift);
    pair.forEach((c, i) => {
      const m = mediaOf(p, c)!;
      const room = Math.floor(mediaFrames(p, m) / next + 1e-6) - ins[i];
      const length = Math.max(1, Math.min(room, Math.round(((c.out - c.in) * speedOf(c)) / next)));
      changed.set(c.id, withSpeed(c, next, ins[i], length));
    });
  }
  // Later clips move along by as much as the changed ones grew, so nothing is covered.
  const grew = Math.max(0, ...[...changed.entries()].map(([id, c]) => clipEnd(c) - clipEnd(findClip(p, id)!.clip)));
  const from = Math.min(...[...changed.keys()].map((id) => clipEnd(findClip(p, id)!.clip)));
  const tracks = p.tracks.map((t) => ({
    ...t,
    clips: t.clips.map((c) => changed.get(c.id) ?? (grew > 0 && c.at >= from ? { ...c, at: c.at + grew } : c)).sort((a, b) => a.at - b.at),
  }));
  const result = { ...p, tracks };
  return overlapsOk(result) ? result : p;
}

/**
 * Ctrl+Alt-dragging a clip's end: the speed that makes the clip end at `frame`, showing the same
 * part of its file (within 25% to 400%). Undefined where the clip can't change speed.
 */
export function stretchSpeed(p: Project, id: string, frame: number): number | undefined {
  const c = findClip(p, id)?.clip;
  if (!c || !canChangeSpeed(p, c)) return undefined;
  const length = Math.max(1, Math.round(frame) - c.at);
  return clampSpeed(((c.out - c.in) * speedOf(c) * 100) / length);
}

/** Whether these clips' sound keeps its pitch at another speed (a video's sound counts). */
export function setKeepPitch(p: Project, ids: Iterable<string>, keep: boolean): Project {
  const set = new Set([...withLinked(p, ids)].filter((id) => !isLocked(p, id)));
  let changed = false;
  const tracks = p.tracks.map((t) => ({
    ...t,
    clips: t.clips.map((c) => {
      if (!set.has(c.id) || t.kind !== 'audio' || keepsPitch(c) === keep) return c;
      changed = true;
      const { keepPitch: _, ...rest } = c;
      return keep ? rest : { ...rest, keepPitch: false as const };
    }),
  }));
  return changed ? { ...p, tracks } : p;
}

/** The clips whose speed isn't 100% (for the tests and messages). */
export const speededClips = (p: Project) => allClips(p).filter((c) => speedOf(c) !== 1);
