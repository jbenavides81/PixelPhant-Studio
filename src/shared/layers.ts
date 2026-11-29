// Picture layers (stop 2b, docs/Plan_Phase2.md section 2.2): where each picture clip sits in the
// frame (position and size), how much of it is cut off (crop), how solid it is (opacity), and how
// each picture track is laid over the tracks below (opacity and blend mode). Pure functions,
// shared by the preview, the export and the tests.
//
// Positions are in project pixels: (0, 0) is the frame's top left. A picture's position is where
// its middle is; its size is in percent, where 100 fits the frame, as a picture without settings
// does. Crop is in the picture's own pixels, and never moves or resizes what's left of it.
import type { Project } from './project';
import { findClip, type Clip, type Track } from './timeline';
import { isLocked } from './tracks';
import { pictureFade } from './mix';
import { clipEnvelopeValue } from './envelopes';

export const SIZE_MIN = 1;
export const SIZE_MAX = 1000;

export type BlendMode = 'normal' | NonNullable<Track['blend']>;

/** The blend modes, in the order they're offered. */
export const BLEND_MODES: readonly { id: BlendMode; label: string; canvas: GlobalCompositeOperation }[] = [
  { id: 'normal', label: 'Normal', canvas: 'source-over' },
  { id: 'add', label: 'Add', canvas: 'lighter' },
  { id: 'multiply', label: 'Multiply', canvas: 'multiply' },
  { id: 'screen', label: 'Screen', canvas: 'screen' },
];

export interface Crop {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export const NO_CROP: Crop = { left: 0, top: 0, right: 0, bottom: 0 };

/** A clip's picture settings, with the defaults filled in, for a frame `width` × `height`. */
export function layerOf(clip: Clip, width: number, height: number): { x: number; y: number; size: number; crop: Crop; opacity: number } {
  return {
    x: clip.position?.x ?? Math.round(width / 2),
    y: clip.position?.y ?? Math.round(height / 2),
    size: clip.size ?? 100,
    crop: clip.crop ?? NO_CROP,
    opacity: clip.opacity ?? 100,
  };
}

/** Whether a clip has no position, size or crop of its own: it fills the frame as large as fits. */
export function isFitted(clip: Clip): boolean {
  return !clip.position && clip.size === undefined && !clip.crop;
}

/** The part of the source picture shown, and where it goes in the frame (project pixels, not rounded). */
export interface Placement {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  dx: number;
  dy: number;
  dw: number;
  dh: number;
}

/**
 * Where a picture `w` × `h` goes in a frame `W` × `H`, with a clip's position, size and crop. The
 * crop is kept inside the picture, so at least one pixel of it always shows.
 */
export function placement(clip: Clip, w: number, h: number, W: number, H: number): Placement {
  const l = layerOf(clip, W, H);
  const left = Math.min(Math.max(0, l.crop.left), w - 1);
  const right = Math.min(Math.max(0, l.crop.right), w - 1 - left);
  const top = Math.min(Math.max(0, l.crop.top), h - 1);
  const bottom = Math.min(Math.max(0, l.crop.bottom), h - 1 - top);
  const s = Math.min(W / w, H / h) * (l.size / 100);
  return { sx: left, sy: top, sw: w - left - right, sh: h - top - bottom, dx: l.x - (w * s) / 2 + left * s, dy: l.y - (h * s) / 2 + top * s, dw: (w - left - right) * s, dh: (h - top - bottom) * s };
}

/** How solid a clip's picture is at a timeline frame: its fades, opacity, opacity envelope and its track's opacity, 0 to 1. */
export function layerAlpha(track: Track, clip: Clip, frame: number): number {
  return clipAlpha(clip, frame) * ((track.opacity ?? 100) / 100);
}

/** How solid a clip's own picture is at a frame (its fades, opacity and opacity envelope), without its track's opacity. */
export function clipAlpha(clip: Clip, frame: number): number {
  return pictureFade(clip, frame) * ((clip.opacity ?? 100) / 100) * (clipEnvelopeValue(clip, 'opacity', frame - clip.at) / 100);
}

export function blendOf(track: Track): BlendMode {
  return track.blend ?? 'normal';
}

/** "Normal", "Multiply". */
export function blendLabel(mode: BlendMode): string {
  return BLEND_MODES.find((b) => b.id === mode)?.label ?? 'Normal';
}

// ---- edits (each returns a new project, or the same one when nothing changed) ----

export interface LayerChange {
  x?: number;
  y?: number;
  size?: number;
  crop?: Partial<Crop>;
  opacity?: number;
}

const clampInt = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(Number.isFinite(v) ? v : 0)));

/** Keeps a size in range, to a tenth of a percent. */
export function clampSize(v: number): number {
  if (!Number.isFinite(v)) return 100;
  return Math.min(SIZE_MAX, Math.max(SIZE_MIN, Math.round(v * 10) / 10));
}

/**
 * Changes the picture settings of picture clips (not sound, not on locked tracks). Values that are
 * back at their defaults are left out of the file, so a picture back in the middle at 100% with
 * no crop is the same as one that was never moved.
 */
export function setLayer(p: Project, ids: Iterable<string>, change: LayerChange | ((c: Clip) => LayerChange)): Project {
  const set = new Set([...ids].filter((id) => findClip(p, id)?.track.kind === 'video' && !isLocked(p, id)));
  if (set.size === 0) return p;
  const { width: W, height: H } = p.settings;
  let changed = false;
  const tracks = p.tracks.map((t) => {
    if (!t.clips.some((c) => set.has(c.id))) return t;
    return {
      ...t,
      clips: t.clips.map((c) => {
        if (!set.has(c.id)) return c;
        const ch = typeof change === 'function' ? change(c) : change;
        const now = layerOf(c, W, H);
        const x = ch.x === undefined ? now.x : clampInt(ch.x, -100_000, 100_000);
        const y = ch.y === undefined ? now.y : clampInt(ch.y, -100_000, 100_000);
        const size = ch.size === undefined ? now.size : clampSize(ch.size);
        const crop = { ...now.crop };
        for (const k of ['left', 'top', 'right', 'bottom'] as const) if (ch.crop?.[k] !== undefined) crop[k] = clampInt(ch.crop[k]!, 0, 100_000);
        const opacity = ch.opacity === undefined ? now.opacity : clampInt(ch.opacity, 0, 100);
        const { position: _, size: __, crop: ___, opacity: ____, ...rest } = c;
        const next: Clip = { ...rest };
        if (x !== Math.round(W / 2) || y !== Math.round(H / 2)) next.position = { x, y };
        if (size !== 100) next.size = size;
        if (crop.left || crop.top || crop.right || crop.bottom) next.crop = crop;
        if (opacity !== 100) next.opacity = opacity;
        if (JSON.stringify([next.position, next.size, next.crop, next.opacity]) === JSON.stringify([c.position, c.size, c.crop, c.opacity])) return c;
        changed = true;
        return next;
      }),
    };
  });
  return changed ? { ...p, tracks } : p;
}

/** Puts picture clips back as they were: in the middle, filling the frame, uncropped and solid. */
export function resetLayer(p: Project, ids: Iterable<string>): Project {
  const { width: W, height: H } = p.settings;
  return setLayer(p, ids, { x: Math.round(W / 2), y: Math.round(H / 2), size: 100, crop: NO_CROP, opacity: 100 });
}

/** Changes a picture track's opacity or blend mode. Defaults are left out of the file. */
export function setTrackLayer(p: Project, trackId: string, change: { opacity?: number; blend?: BlendMode }): Project {
  let changed = false;
  const tracks = p.tracks.map((t) => {
    if (t.id !== trackId || t.kind !== 'video') return t;
    const next: Track = { ...t };
    if (change.opacity !== undefined) next.opacity = clampInt(change.opacity, 0, 100);
    if (change.blend !== undefined) next.blend = change.blend === 'normal' ? undefined : change.blend;
    if (next.opacity === 100) delete next.opacity;
    if (!next.blend) delete next.blend;
    if (next.opacity === t.opacity && next.blend === t.blend) return t;
    changed = true;
    return next;
  });
  return changed ? { ...p, tracks } : p;
}

/**
 * Snaps a picture's edges and middle to the frame's edges and middle, when within `reach` project
 * pixels. Returns how far to move it (x, y), 0 where nothing is near.
 */
export function snapPlacement(pl: Placement, W: number, H: number, reach: number): { dx: number; dy: number } {
  const best = (values: number[], targets: number[]) => {
    let move = 0;
    let gap = reach + 1;
    for (const v of values)
      for (const t of targets) {
        const d = t - v;
        if (Math.abs(d) <= reach && Math.abs(d) < gap) {
          gap = Math.abs(d);
          move = d;
        }
      }
    return move;
  };
  return {
    dx: best([pl.dx, pl.dx + pl.dw / 2, pl.dx + pl.dw], [0, W / 2, W]),
    dy: best([pl.dy, pl.dy + pl.dh / 2, pl.dy + pl.dh], [0, H / 2, H]),
  };
}

// ---- stop 2b2: Position and crop (docs/Plan_PanCrop.md) ----

/** What a slid number is: it decides how much one pixel of sliding changes it. */
/** 'fine': a hundredth a pixel, kept to two places (exposure, stop 3a). */
export type SlideKind = 'pixels' | 'size' | 'percent' | 'fine';

/** How much one pixel of sliding changes a number: Shift 10 times more, Alt 10 times less. */
export function slideStep(kind: SlideKind, modifiers: { shift?: boolean; alt?: boolean } = {}): number {
  const base = kind === 'pixels' ? 1 : kind === 'size' ? 0.5 : kind === 'fine' ? 0.01 : 1;
  return base * (modifiers.shift ? 10 : modifiers.alt ? 0.1 : 1);
}

/** A number after sliding `pixels` (right or up is more), kept between `min` and `max`, to the field's precision. */
export function slideValue(start: number, pixels: number, kind: SlideKind, min: number, max: number, modifiers: { shift?: boolean; alt?: boolean } = {}): number {
  const v = start + pixels * slideStep(kind, modifiers);
  const precise = kind === 'size' ? Math.round(v * 10) / 10 : kind === 'fine' ? Math.round(v * 100) / 100 : Math.round(v);
  return Math.min(max, Math.max(min, precise));
}

/** The size (percent) at which the kept part of a `w` × `h` picture covers the whole `W` × `H` frame. */
export function fillSize(w: number, h: number, crop: Crop, W: number, H: number): number {
  const kw = Math.max(1, w - crop.left - crop.right);
  const kh = Math.max(1, h - crop.top - crop.bottom);
  const fit = Math.min(W / w, H / h);
  return clampSize((Math.max(W / kw, H / kh) / fit) * 100);
}

/** The size (percent) at which the kept part of a `w` × `h` picture is as large as fits the frame. */
export function fitCropSize(w: number, h: number, crop: Crop, W: number, H: number): number {
  const kw = Math.max(1, w - crop.left - crop.right);
  const kh = Math.max(1, h - crop.top - crop.bottom);
  const fit = Math.min(W / w, H / h);
  return clampSize((Math.min(W / kw, H / kh) / fit) * 100);
}

/** Where a picture's middle goes so the kept part of it is in the middle of the frame, at `size` percent. */
export function centredOnCrop(w: number, h: number, crop: Crop, size: number, W: number, H: number): { x: number; y: number } {
  const s = Math.min(W / w, H / h) * (size / 100);
  return { x: Math.round(W / 2 - ((crop.left - crop.right) / 2) * s), y: Math.round(H / 2 - ((crop.top - crop.bottom) / 2) * s) };
}

/** The kept part of a picture as a rectangle in its own pixels. */
export interface CropRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export const cropToRect = (c: Crop, w: number, h: number): CropRect => ({ x0: c.left, y0: c.top, x1: w - c.right, y1: h - c.bottom });
export const rectToCrop = (r: CropRect, w: number, h: number): Crop => ({
  left: Math.round(r.x0),
  top: Math.round(r.y0),
  right: Math.round(w - r.x1),
  bottom: Math.round(h - r.y1),
});

/** Which part of the crop rectangle is dragged: a corner, an edge, or the whole of it. */
export type CropHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'move';

/** Whether a crop rectangle has the frame's shape (`aspect` = width ÷ height), to within a pixel. */
export function hasShape(r: CropRect, aspect: number): boolean {
  const w = r.x1 - r.x0;
  const h = r.y1 - r.y0;
  return Math.abs(w - h * aspect) <= 1.5 || Math.abs(h - w / aspect) <= 1.5;
}

/**
 * The crop rectangle after dragging one of its handles by (`dx`, `dy`) picture pixels, kept inside
 * the `w` × `h` picture and at least `min` pixels across. With `aspect` (width ÷ height), it keeps
 * that shape: a corner keeps the opposite corner where it is, an edge keeps the middle of the
 * other two edges.
 */
export function dragCrop(start: CropRect, handle: CropHandle, dx: number, dy: number, w: number, h: number, aspect: number | null, min = 8): CropRect {
  if (handle === 'move') {
    const cw = start.x1 - start.x0;
    const ch = start.y1 - start.y0;
    const x0 = Math.min(w - cw, Math.max(0, start.x0 + dx));
    const y0 = Math.min(h - ch, Math.max(0, start.y0 + dy));
    return { x0, y0, x1: x0 + cw, y1: y0 + ch };
  }
  const west = handle.includes('w');
  const east = handle.includes('e');
  const north = handle.includes('n');
  const south = handle.includes('s');
  let { x0, y0, x1, y1 } = start;
  if (west) x0 = Math.min(x1 - min, Math.max(0, x0 + dx));
  if (east) x1 = Math.max(x0 + min, Math.min(w, x1 + dx));
  if (north) y0 = Math.min(y1 - min, Math.max(0, y0 + dy));
  if (south) y1 = Math.max(y0 + min, Math.min(h, y1 + dy));
  if (!aspect) return { x0, y0, x1, y1 };
  const corner = (west || east) && (north || south);
  let cw = x1 - x0;
  let ch = y1 - y0;
  if (corner) {
    // The larger change wins; the opposite corner stays put.
    if (cw / ch > aspect) ch = cw / aspect;
    else cw = ch * aspect;
  } else if (west || east) ch = cw / aspect;
  else cw = ch * aspect;
  // Too big for the picture: as big as fits, keeping the shape.
  const ax = corner ? (west ? start.x1 : start.x0) : (start.x0 + start.x1) / 2;
  const ay = corner ? (north ? start.y1 : start.y0) : (start.y0 + start.y1) / 2;
  const roomW = corner ? (west ? ax : w - ax) : west || east ? (west ? start.x1 : w - start.x0) : 2 * Math.min(ax, w - ax);
  const roomH = corner ? (north ? ay : h - ay) : north || south ? (north ? start.y1 : h - start.y0) : 2 * Math.min(ay, h - ay);
  const k = Math.min(1, roomW / cw, roomH / ch);
  cw *= k;
  ch *= k;
  if (west || east) {
    x0 = west ? start.x1 - cw : start.x0;
    x1 = x0 + cw;
  } else {
    x0 = ax - cw / 2;
    x1 = ax + cw / 2;
  }
  if (north || south) {
    y0 = north ? start.y1 - ch : start.y0;
    y1 = y0 + ch;
  } else {
    y0 = ay - ch / 2;
    y1 = ay + ch / 2;
  }
  return { x0, y0, x1, y1 };
}

/** A crop of the frame's shape, as large as fits, in the middle of a `w` × `h` picture. */
export function frameShapedCrop(w: number, h: number, aspect: number): Crop {
  const cw = Math.min(w, h * aspect);
  const ch = cw / aspect;
  return rectToCrop({ x0: (w - cw) / 2, y0: (h - ch) / 2, x1: (w + cw) / 2, y1: (h + ch) / 2 }, w, h);
}
