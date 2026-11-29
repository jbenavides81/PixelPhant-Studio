// Envelopes (stop 2c; docs/Plan_Mixing.md step C, docs/Plan_Phase2.md section 2.3): lines across a
// clip with points, so a value changes over time. Sound clips have volume (dB, on top of the clip's
// level and fades) and pan (left to right); picture clips have opacity (percent, on top of the
// clip's opacity and fades). Pure functions, shared by the preview, the export and the tests.
//
// A point is (f, v): `f` frames after the clip's start on the timeline (0 to its length), and its
// value. Between points the value follows the section's shape (a straight line unless the point
// at its start says otherwise, see docs/Plan_EnvelopeCurves.md); before the first point and after
// the last it stays level. With no points there's no envelope, and the value is its default.
import type { Project } from './project';

export type EnvelopeKind = 'volume' | 'pan' | 'opacity';

/** The shape of the section from a point to the next one. Straight is the default and isn't saved. */
export type SectionShape = 'straight' | 'smooth' | 'fast' | 'slow' | 'hold';

/** The shapes, in the order they're offered (and C goes through them). */
export const SECTION_SHAPES: readonly { id: SectionShape; label: string; help: string }[] = [
  { id: 'straight', label: 'Straight', help: 'an even change' },
  { id: 'smooth', label: 'Smooth', help: 'gentle at both ends' },
  { id: 'fast', label: 'Fast', help: 'quick at first, then settles' },
  { id: 'slow', label: 'Slow', help: 'slow at first, then speeds up' },
  { id: 'hold', label: 'Hold', help: 'stays level, then jumps at the next point' },
];

export interface EnvelopePoint {
  f: number;
  v: number;
  /** The shape of the section that starts here; none is straight. */
  s?: Exclude<SectionShape, 'straight'>;
}

export type Envelopes = Partial<Record<EnvelopeKind, EnvelopePoint[]>>;

type Clip = Project['tracks'][number]['clips'][number];

/** Most points on one envelope. */
export const MAX_POINTS = 1000;

/** Each kind's range, default, the step the arrow keys take, and its name. */
export const ENVELOPES: Record<EnvelopeKind, { min: number; max: number; def: number; step: number; label: string; on: 'audio' | 'video' }> = {
  volume: { min: -60, max: 12, def: 0, step: 0.5, label: 'Volume', on: 'audio' },
  pan: { min: -100, max: 100, def: 0, step: 5, label: 'Pan', on: 'audio' },
  opacity: { min: 0, max: 100, def: 100, step: 1, label: 'Opacity', on: 'video' },
};

/** The envelopes a kind of track's clips have. */
export function envelopeKinds(track: 'audio' | 'video' | 'caption'): EnvelopeKind[] {
  return (Object.keys(ENVELOPES) as EnvelopeKind[]).filter((k) => ENVELOPES[k].on === track);
}

/** Keeps a value in its kind's range, to a tenth (volume) or a whole number. */
export function clampEnvelope(kind: EnvelopeKind, v: number): number {
  const e = ENVELOPES[kind];
  if (!Number.isFinite(v)) return e.def;
  const r = kind === 'volume' ? Math.round(v * 10) / 10 : Math.round(v);
  return Math.min(e.max, Math.max(e.min, r));
}

/** The value at `f` frames into the clip (it may be between frames): straight lines between points, level beyond them. */
export function envelopeValue(points: readonly EnvelopePoint[] | undefined, f: number, def: number): number {
  if (!points || points.length === 0) return def;
  if (f <= points[0].f) return points[0].v;
  const last = points[points.length - 1];
  if (f >= last.f) return last.v;
  let i = 1;
  while (points[i].f < f) i++;
  const a = points[i - 1];
  const b = points[i];
  return b.f === a.f ? b.v : a.v + (b.v - a.v) * sectionCurve(a.s ?? 'straight', (f - a.f) / (b.f - a.f));
}

/** How far through a section's change a place is: x from 0 (its start) to 1 (the next point), giving 0 to 1. */
export function sectionCurve(shape: SectionShape, x: number): number {
  const t = Math.min(1, Math.max(0, x));
  switch (shape) {
    case 'smooth':
      return t * t * (3 - 2 * t);
    case 'fast':
      return 1 - (1 - t) * (1 - t);
    case 'slow':
      return t * t;
    case 'hold':
      return t < 1 ? 0 : 1;
    default:
      return t;
  }
}

/** A point as it's kept: with its shape only when it isn't straight. */
function withShape(f: number, v: number, s: SectionShape | undefined): EnvelopePoint {
  return s && s !== 'straight' ? { f, v, s } : { f, v };
}

/** The shape of the section `f` frames into the clip is in (straight before the first point). */
function shapeAt(points: readonly EnvelopePoint[], f: number): SectionShape {
  let s: SectionShape = 'straight';
  for (const p of points) {
    if (p.f > f) break;
    s = p.s ?? 'straight';
  }
  return s;
}

/** A clip's envelope value at `f` frames into it. */
export function clipEnvelopeValue(clip: Clip, kind: EnvelopeKind, f: number): number {
  return envelopeValue(clip.envelopes?.[kind], f, ENVELOPES[kind].def);
}

/** Whether an envelope changes anywhere between `f0` and `f1` frames into the clip. */
export function envelopeChanges(points: readonly EnvelopePoint[] | undefined, f0: number, f1: number): boolean {
  if (!points || points.length < 2) return false;
  const a = envelopeValue(points, f0, 0);
  for (const p of points) if (p.f > f0 && p.f < f1 && p.v !== a) return true;
  return envelopeValue(points, f1, 0) !== a;
}

/**
 * The part of an envelope between `from` and `to` frames, counted from `from`. Where it's cut in
 * the middle of a slope, a point is added at the cut with the value there, so the line keeps its
 * shape. Null when nothing is left that isn't the default.
 */
export function sliceEnvelope(points: readonly EnvelopePoint[], from: number, to: number): EnvelopePoint[] {
  if (points.length === 0) return [];
  const inside = points.filter((p) => p.f >= from && p.f <= to).map((p) => withShape(p.f - from, p.v, p.s));
  const out: EnvelopePoint[] = [];
  if (!inside.length || inside[0].f > 0) {
    // A cut in a curved section: the new point keeps the section's shape (its bend changes a little).
    if (points[0].f < from) out.push(withShape(0, round(envelopeValue(points, from, 0)), shapeAt(points, from)));
  }
  out.push(...inside);
  const end = to - from;
  if (points[points.length - 1].f > to && (!out.length || out[out.length - 1].f < end)) out.push({ f: end, v: round(envelopeValue(points, to, 0)) });
  return lastPlain(out);
}

const round = (v: number) => Math.round(v * 1000) / 1000;

/** The last point starts no section, so it keeps no shape. */
function lastPlain(pts: EnvelopePoint[]): EnvelopePoint[] {
  const last = pts[pts.length - 1];
  if (!last?.s) return pts;
  return [...pts.slice(0, -1), { f: last.f, v: last.v }];
}

/**
 * A clip's envelopes after its start moved by `shift` frames (later is +) and its length became
 * `length`: the points keep their places on the timeline, cut to the clip's new span.
 */
export function refitEnvelopes(env: Envelopes | undefined, shift: number, length: number): Envelopes | undefined {
  if (!env) return undefined;
  const out: Envelopes = {};
  for (const k of Object.keys(env) as EnvelopeKind[]) {
    const pts = env[k];
    if (!pts?.length) continue;
    // Counted from the new start: a later start makes the points earlier in the clip.
    const sliced = sliceEnvelope(
      pts.map((p) => withShape(p.f - shift, p.v, p.s)),
      0,
      length,
    );
    if (sliced.length) out[k] = sliced;
  }
  return Object.keys(out).length ? out : undefined;
}

/** A clip with its envelopes refitted (see refitEnvelopes); the clip itself when it has none. */
export function withRefit(c: Clip, shift: number, length: number): Clip {
  if (!c.envelopes) return c;
  const { envelopes, ...rest } = c;
  const next = refitEnvelopes(envelopes, shift, length);
  return next ? { ...rest, envelopes: next } : rest;
}

/** The two halves of a clip's envelopes when it's split `cut` frames in. */
export function splitEnvelopes(env: Envelopes | undefined, cut: number, length: number): [Envelopes | undefined, Envelopes | undefined] {
  if (!env) return [undefined, undefined];
  const left: Envelopes = {};
  const right: Envelopes = {};
  for (const k of Object.keys(env) as EnvelopeKind[]) {
    const pts = env[k];
    if (!pts?.length) continue;
    const a = sliceEnvelope(pts, 0, cut);
    const b = sliceEnvelope(pts, cut, length);
    // A piece with no point of its own still has the value the line had there.
    left[k] = a.length ? a : [{ f: 0, v: round(envelopeValue(pts, 0, 0)) }];
    right[k] = b.length ? b : [{ f: 0, v: round(envelopeValue(pts, cut, 0)) }];
  }
  return [Object.keys(left).length ? left : undefined, Object.keys(right).length ? right : undefined];
}

// ---- edits (each returns a new project, or the same one when nothing changed) ----

function changeClip(p: Project, clipId: string, f: (c: Clip) => Clip): Project {
  let changed = false;
  const tracks = p.tracks.map((t) => {
    if (t.lock || !t.clips.some((c) => c.id === clipId)) return t;
    return {
      ...t,
      clips: t.clips.map((c) => {
        if (c.id !== clipId) return c;
        const next = f(c);
        if (next !== c) changed = true;
        return next;
      }),
    };
  });
  return changed ? { ...p, tracks } : p;
}

const lengthOf = (c: Clip) => c.out - c.in;

function setPoints(c: Clip, kind: EnvelopeKind, points: EnvelopePoint[]): Clip {
  const env: Envelopes = { ...(c.envelopes ?? {}) };
  if (points.length) env[kind] = lastPlain(points);
  else delete env[kind];
  const { envelopes: _, ...rest } = c;
  return Object.keys(env).length ? { ...rest, envelopes: env } : rest;
}

function kindFits(p: Project, clipId: string, kind: EnvelopeKind): boolean {
  const t = p.tracks.find((x) => x.clips.some((c) => c.id === clipId));
  return !!t && ENVELOPES[kind].on === t.kind && !t.lock;
}

/**
 * Adds a point at `f` frames into a clip, with value `v` (or, if not given, the value the line
 * already has there, so it doesn't change the sound or picture). A point already at `f` is moved
 * to the new value instead. Returns the project and the new point's place in the list.
 */
export function addPoint(p: Project, clipId: string, kind: EnvelopeKind, f: number, v?: number): { project: Project; index: number } {
  if (!kindFits(p, clipId, kind)) return { project: p, index: -1 };
  let index = -1;
  const project = changeClip(p, clipId, (c) => {
    const pts = c.envelopes?.[kind] ?? [];
    if (pts.length >= MAX_POINTS) return c;
    const at = Math.min(lengthOf(c), Math.max(0, Math.round(f)));
    const value = clampEnvelope(kind, v ?? envelopeValue(pts, at, ENVELOPES[kind].def));
    const same = pts.find((q) => q.f === at);
    // A point in the middle of a curved section splits it into two of the same shape.
    const shape = same ? same.s : pts.length && at > pts[0].f && at < pts[pts.length - 1].f ? shapeAt(pts, at) : undefined;
    const next = pts
      .filter((q) => q.f !== at)
      .concat(withShape(at, value, shape))
      .sort((a, b) => a.f - b.f);
    index = next.findIndex((q) => q.f === at);
    return setPoints(c, kind, next);
  });
  return { project, index };
}

/**
 * Moves a point to `f` frames into the clip and value `v`. It stays between its neighbours (it
 * can't pass them, or sit on the same frame) and inside the clip.
 */
export function movePoint(p: Project, clipId: string, kind: EnvelopeKind, index: number, f: number, v: number): Project {
  if (!kindFits(p, clipId, kind)) return p;
  return changeClip(p, clipId, (c) => {
    const pts = c.envelopes?.[kind];
    if (!pts || !pts[index]) return c;
    const lo = index > 0 ? pts[index - 1].f + 1 : 0;
    const hi = index < pts.length - 1 ? pts[index + 1].f - 1 : lengthOf(c);
    if (lo > hi) return c;
    const at = Math.min(hi, Math.max(lo, Math.round(f)));
    const value = clampEnvelope(kind, v);
    if (pts[index].f === at && pts[index].v === value) return c;
    const next = pts.map((q, i) => (i === index ? withShape(at, value, q.s) : q));
    return setPoints(c, kind, next);
  });
}

/** Removes one point. */
export function removePoint(p: Project, clipId: string, kind: EnvelopeKind, index: number): Project {
  if (!kindFits(p, clipId, kind)) return p;
  return changeClip(p, clipId, (c) => {
    const pts = c.envelopes?.[kind];
    if (!pts || !pts[index]) return c;
    return setPoints(
      c,
      kind,
      pts.filter((_, i) => i !== index),
    );
  });
}

/** The shape of the section that starts at point `index`; straight when it's the last point. */
export function pointShape(points: readonly EnvelopePoint[] | undefined, index: number): SectionShape {
  return points?.[index]?.s ?? 'straight';
}

/** Sets the shape of the section that starts at point `index` (the last point starts none). */
export function setSectionShape(p: Project, clipId: string, kind: EnvelopeKind, index: number, shape: SectionShape): Project {
  if (!kindFits(p, clipId, kind)) return p;
  return changeClip(p, clipId, (c) => {
    const pts = c.envelopes?.[kind];
    if (!pts || index < 0 || index >= pts.length - 1 || pointShape(pts, index) === shape) return c;
    return setPoints(
      c,
      kind,
      pts.map((q, i) => (i === index ? withShape(q.f, q.v, shape) : q)),
    );
  });
}

/** The shape after `shape`, for the C key. */
export function nextShape(shape: SectionShape): SectionShape {
  const i = SECTION_SHAPES.findIndex((x) => x.id === shape);
  return SECTION_SHAPES[(i + 1) % SECTION_SHAPES.length].id;
}

/** Which section `f` frames into the clip falls in: the index of the point it starts at, or -1 when it's in none. */
export function sectionAt(points: readonly EnvelopePoint[] | undefined, f: number): number {
  if (!points || points.length < 2 || f < points[0].f || f >= points[points.length - 1].f) return -1;
  let i = 0;
  while (points[i + 1].f <= f) i++;
  return i;
}

/** Removes a clip's whole envelope of one kind. */
export function clearEnvelope(p: Project, clipId: string, kind: EnvelopeKind): Project {
  if (!kindFits(p, clipId, kind)) return p;
  return changeClip(p, clipId, (c) => (c.envelopes?.[kind] ? setPoints(c, kind, []) : c));
}

/** "−6.0 dB", "Left 30", "45%". */
export function envelopeText(kind: EnvelopeKind, v: number): string {
  if (kind === 'volume') return v <= ENVELOPES.volume.min ? 'Silent' : `${v > 0.04 ? '+' : v < -0.04 ? '−' : ''}${Math.abs(v).toFixed(1)} dB`;
  if (kind === 'pan') return v === 0 ? 'Centre' : v < 0 ? `Left ${-v}` : `Right ${v}`;
  return `${Math.round(v)}%`;
}
