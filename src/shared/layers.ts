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

/** How solid a clip's picture is at a timeline frame: its fades, its opacity and its track's opacity, 0 to 1. */
export function layerAlpha(track: Track, clip: Clip, frame: number): number {
  return pictureFade(clip, frame) * ((clip.opacity ?? 100) / 100) * ((track.opacity ?? 100) / 100);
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
