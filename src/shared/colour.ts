// Colour (stop 3a, docs/Plan_Phase3.md section 2.1, the Wilds): a clip's or a video track's
// exposure, contrast, saturation, temperature, tint, and its Shadows, Midtones and Highlights
// wheels. Pure functions, shared by the preview, the export and the tests.
//
// The maths, in the order it's done, on each pixel's red, green and blue from 0 to 1 (ordinary
// Rec. 709 video):
//   1. exposure, temperature and tint multiply the light itself (the values raised to 2.2);
//   2. highlights scale the picture (gain), shadows lift its dark end (lift), and midtones bend
//      the middle (gamma), each pushed towards its wheel's colour;
//   3. contrast spreads the values out from the middle grey;
//   4. saturation moves each pixel towards or away from its own grey;
//   5. the result is held between 0 and 1.
// `colourUniforms` turns the settings into the numbers the graphics card's colour step uses
// (src/renderer/src/media/colour.ts), and `applyColour` does the same maths here, so the tests
// can check one against the other.
import { applyLut, type Lut } from './lut';
import type { Project } from './project';
import { findClip, type Clip, type Track } from './timeline';
import { isLocked } from './tracks';

/** A wheel: its level (−100 to 100), and how far towards a colour (hue 0 to 359 degrees, 0 red, 120 green, 240 blue; amount 0 to 100). */
export interface Wheel {
  level?: number;
  hue?: number;
  amount?: number;
}

/** A clip's or a track's colour settings. Each missing value is at its default (no change). */
export interface ColourSettings {
  /** Stops brighter (+) or darker (−), −4 to 4, to a hundredth. */
  exposure?: number;
  /** −100 (flat grey) to 100 (twice as much). */
  contrast?: number;
  /** Percent: 0 black and white, 100 as it is, 200 twice as strong. */
  saturation?: number;
  /** −100 cooler (bluer) to 100 warmer (more orange). */
  temperature?: number;
  /** −100 greener to 100 more magenta. */
  tint?: number;
  shadows?: Wheel;
  midtones?: Wheel;
  highlights?: Wheel;
  /** A LUT from the project's media (stop 3b). */
  lut?: LutRef;
}

/** Which LUT, how strongly (0 to 100%, missing means 100), and whether it goes before the other settings (missing means after). */
export interface LutRef {
  media: string;
  strength?: number;
  first?: true;
}

export type WheelName = 'shadows' | 'midtones' | 'highlights';
export const WHEELS: readonly { id: WheelName; label: string }[] = [
  { id: 'shadows', label: 'Shadows' },
  { id: 'midtones', label: 'Midtones' },
  { id: 'highlights', label: 'Highlights' },
];

export type ColourNumber = 'exposure' | 'contrast' | 'saturation' | 'temperature' | 'tint';
/** Each plain number: its label, unit, limits, default and arrow-key step. */
export const COLOUR_NUMBERS: readonly { id: ColourNumber; label: string; unit: string; min: number; max: number; def: number; step: number }[] = [
  { id: 'exposure', label: 'Exposure', unit: 'stops', min: -4, max: 4, def: 0, step: 0.1 },
  { id: 'contrast', label: 'Contrast', unit: '', min: -100, max: 100, def: 0, step: 1 },
  { id: 'saturation', label: 'Saturation', unit: '%', min: 0, max: 200, def: 100, step: 1 },
  { id: 'temperature', label: 'Temperature', unit: '', min: -100, max: 100, def: 0, step: 1 },
  { id: 'tint', label: 'Tint', unit: '', min: -100, max: 100, def: 0, step: 1 },
];

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : 0));

/** Settings with every value inside its limits and rounded as saved, and every default left out; undefined when nothing changes the picture. */
export function tidyColour(c: ColourSettings | undefined): ColourSettings | undefined {
  if (!c) return undefined;
  const out: ColourSettings = {};
  for (const n of COLOUR_NUMBERS) {
    const v = c[n.id];
    if (v === undefined) continue;
    const r = n.id === 'exposure' ? Math.round(clamp(v, n.min, n.max) * 100) / 100 : Math.round(clamp(v, n.min, n.max));
    if (r !== n.def) out[n.id] = r;
  }
  for (const w of WHEELS) {
    const x = c[w.id];
    if (!x) continue;
    const level = Math.round(clamp(x.level ?? 0, -100, 100));
    const amount = Math.round(clamp(x.amount ?? 0, 0, 100));
    const hue = ((Math.round(x.hue ?? 0) % 360) + 360) % 360;
    const t: Wheel = {};
    if (level !== 0) t.level = level;
    if (amount !== 0) t.amount = amount;
    // The colour is kept even at no amount, so choosing it before how much isn't lost.
    if (hue !== 0) t.hue = hue;
    if (Object.keys(t).length > 0) out[w.id] = t;
  }
  if (c.lut?.media) {
    const strength = Math.round(clamp(c.lut.strength ?? 100, 0, 100));
    out.lut = { media: c.lut.media, ...(strength !== 100 ? { strength } : {}), ...(c.lut.first ? { first: true as const } : {}) };
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/** Whether these settings leave the picture exactly as it is. */
export function isNeutral(c: ColourSettings | undefined): boolean {
  return adjustsNothing(c) && !hasLut(c);
}

/** Whether the numbers and wheels change nothing (a LUT aside). */
export function adjustsNothing(c: ColourSettings | undefined): boolean {
  const t = tidyColour(c);
  if (!t) return true;
  // A wheel's colour alone (no amount) changes nothing.
  return COLOUR_NUMBERS.every((n) => t[n.id] === undefined) && WHEELS.every((w) => !t[w.id]?.level && !t[w.id]?.amount);
}

/** Whether there's a LUT that does something (a strength above 0). */
export function hasLut(c: ColourSettings | undefined): boolean {
  return !!c?.lut?.media && (c.lut.strength ?? 100) > 0;
}

/** A value with its default filled in. */
export function colourValue(c: ColourSettings | undefined, n: ColourNumber): number {
  return c?.[n] ?? COLOUR_NUMBERS.find((x) => x.id === n)!.def;
}

export function wheelOf(c: ColourSettings | undefined, w: WheelName): Required<Wheel> {
  const x = c?.[w];
  return { level: x?.level ?? 0, hue: x?.hue ?? 0, amount: x?.amount ?? 0 };
}

/** How far towards a hue each of red, green and blue goes: they add up to nothing, so the brightness stays about the same. */
export function hueVector(hue: number): [number, number, number] {
  const a = (hue * Math.PI) / 180;
  const k = 2 / 3;
  return [k * Math.cos(a), k * Math.cos(a - (2 * Math.PI) / 3), k * Math.cos(a - (4 * Math.PI) / 3)];
}

/** The numbers the colour step uses: everything worked out once, so each pixel needs only a few sums. */
export interface ColourUniforms {
  /** Multiplies the light (exposure, temperature, tint). */
  light: [number, number, number];
  lift: [number, number, number];
  gain: [number, number, number];
  /** Each channel is raised to this power. */
  gamma: [number, number, number];
  contrast: number;
  saturation: number;
}

export const GAMMA = 2.2;
/** Rec. 709's weights for brightness. */
export const LUMA: readonly [number, number, number] = [0.2126, 0.7152, 0.0722];

export function colourUniforms(c: ColourSettings | undefined): ColourUniforms {
  const ex = 2 ** colourValue(c, 'exposure');
  const t = colourValue(c, 'temperature') / 100;
  const g = colourValue(c, 'tint') / 100;
  const light: [number, number, number] = [ex * (1 + 0.25 * t) * (1 + 0.1 * g), ex * (1 - 0.2 * g), ex * (1 - 0.25 * t) * (1 + 0.1 * g)];
  const wv = (w: WheelName, k: number) => {
    const x = wheelOf(c, w);
    const v = hueVector(x.hue);
    return v.map((e) => e * (x.amount / 100) * k) as [number, number, number];
  };
  const s = wheelOf(c, 'shadows');
  const m = wheelOf(c, 'midtones');
  const h = wheelOf(c, 'highlights');
  const sv = wv('shadows', 0.1);
  const mv = wv('midtones', 0.25);
  const hv = wv('highlights', 0.25);
  return {
    light,
    lift: sv.map((e) => e + (s.level / 100) * 0.2) as [number, number, number],
    gain: hv.map((e) => 1 + e + (h.level / 100) * 0.5) as [number, number, number],
    gamma: mv.map((e) => 1 / Math.max(0.1, 1 + e + (m.level / 100) * 0.5)) as [number, number, number],
    contrast: 1 + colourValue(c, 'contrast') / 100,
    saturation: colourValue(c, 'saturation') / 100,
  };
}

/** The maths on one pixel (red, green, blue from 0 to 1), exactly as the colour step does it. */
export function applyUniforms(rgb: readonly [number, number, number], u: ColourUniforms): [number, number, number] {
  let c = rgb.map((v, i) => Math.max(0, v) ** GAMMA * u.light[i]);
  c = c.map((v) => v ** (1 / GAMMA));
  c = c.map((v, i) => v * u.gain[i]);
  c = c.map((v, i) => v + u.lift[i] * (1 - v));
  c = c.map((v, i) => Math.max(0, v) ** u.gamma[i]);
  c = c.map((v) => (v - 0.5) * u.contrast + 0.5);
  const l = c[0] * LUMA[0] + c[1] * LUMA[1] + c[2] * LUMA[2];
  c = c.map((v) => l + (v - l) * u.saturation);
  return c.map((v) => Math.min(1, Math.max(0, v))) as [number, number, number];
}

/** A clip's colour, then its track's, on one pixel. LUTs are left out (see applyColourWith). */
export function applyColour(rgb: readonly [number, number, number], ...settings: (ColourSettings | undefined)[]): [number, number, number] {
  return applyColourWith(rgb, () => undefined, ...settings);
}

/**
 * The same, with each step's LUT (found by `lutOf`; one not found is left out, as the preview
 * draws a clip whose LUT is offline): after the numbers and wheels, or before them if it goes first.
 */
export function applyColourWith(rgb: readonly [number, number, number], lutOf: (mediaId: string) => Lut | undefined, ...settings: (ColourSettings | undefined)[]): [number, number, number] {
  let c: [number, number, number] = [rgb[0], rgb[1], rgb[2]];
  for (const s of settings) {
    const lut = hasLut(s) ? lutOf(s!.lut!.media) : undefined;
    const strength = s?.lut?.strength ?? 100;
    if (lut && s?.lut?.first) c = applyLut(lut, c, strength);
    if (!adjustsNothing(s)) c = applyUniforms(c, colourUniforms(s));
    if (lut && !s?.lut?.first) c = applyLut(lut, c, strength);
  }
  return c;
}

/** The ready-made looks (plan, section 2.1): each just sets the numbers, so they can be changed afterwards. */
export const LOOKS: readonly { id: string; label: string; colour: ColourSettings }[] = [
  { id: 'black-and-white', label: 'Black and white', colour: { saturation: 0, contrast: 10 } },
  { id: 'warm', label: 'Warm', colour: { temperature: 30, saturation: 110 } },
  { id: 'cool', label: 'Cool', colour: { temperature: -30, tint: -5 } },
  { id: 'faded', label: 'Faded', colour: { contrast: -25, saturation: 80, shadows: { level: 15 } } },
  { id: 'punchy', label: 'Punchy', colour: { contrast: 25, saturation: 130 } },
];

/** A change to colour settings: plain numbers, and any part of a wheel. */
export interface ColourChange {
  exposure?: number;
  contrast?: number;
  saturation?: number;
  temperature?: number;
  tint?: number;
  shadows?: Wheel;
  midtones?: Wheel;
  highlights?: Wheel;
  /** A LUT, or a part of one (its strength, or where it goes); null takes it off. */
  lut?: { media?: string; strength?: number; first?: boolean } | null;
}

/** Settings with a change made. */
export function changeColour(c: ColourSettings | undefined, ch: ColourChange): ColourSettings | undefined {
  const next: ColourSettings = { ...c };
  for (const n of COLOUR_NUMBERS) if (ch[n.id] !== undefined) next[n.id] = ch[n.id];
  for (const w of WHEELS) if (ch[w.id]) next[w.id] = { ...wheelOf(c, w.id), ...ch[w.id] };
  if (ch.lut === null) delete next.lut;
  else if (ch.lut) {
    const media = ch.lut.media ?? c?.lut?.media;
    if (media) {
      const first = ch.lut.first ?? !!c?.lut?.first;
      next.lut = { media, strength: ch.lut.strength ?? c?.lut?.strength, ...(first ? { first: true as const } : {}) };
    }
  }
  return tidyColour(next);
}

/** Whether a clip can have colour: a video, picture or title clip, on a video track. */
export function canHaveColour(p: Project, clipId: string): boolean {
  return findClip(p, clipId)?.track.kind === 'video';
}

const same = (a: ColourSettings | undefined, b: ColourSettings | undefined) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * Changes the colour of the clips given (video, picture and title clips on unlocked tracks): a
 * change, or settings to replace theirs (`replace`, for a look, Put back and Paste colour).
 */
export function setColour(p: Project, ids: Iterable<string>, change: ColourChange | ((c: Clip) => ColourChange), replace = false): Project {
  const set = new Set([...ids].filter((id) => canHaveColour(p, id) && !isLocked(p, id)));
  if (set.size === 0) return p;
  let changed = false;
  const tracks = p.tracks.map((t) => {
    if (!t.clips.some((c) => set.has(c.id))) return t;
    return {
      ...t,
      clips: t.clips.map((c) => {
        if (!set.has(c.id)) return c;
        const ch = typeof change === 'function' ? change(c) : change;
        const colour = changeColour(replace ? undefined : c.colour, ch);
        if (same(colour, c.colour)) return c;
        changed = true;
        const { colour: _, ...rest } = c;
        return colour ? { ...rest, colour } : rest;
      }),
    };
  });
  return changed ? { ...p, tracks } : p;
}

/** Changes a video track's own colour, laid on after its clips' (plan, question 3). */
export function setTrackColour(p: Project, trackId: string, change: ColourChange, replace = false): Project {
  let changed = false;
  const tracks = p.tracks.map((t): Track => {
    if (t.id !== trackId || t.kind !== 'video' || t.lock) return t;
    const colour = changeColour(replace ? undefined : t.colour, change);
    if (same(colour, t.colour)) return t;
    changed = true;
    const { colour: _, ...rest } = t;
    return colour ? { ...rest, colour } : rest;
  });
  return changed ? { ...p, tracks } : p;
}

/** "Exposure +0.5 stops, Saturation 0%": a short summary, for messages. */
export function colourSummary(c: ColourSettings | undefined): string {
  const t = tidyColour(c);
  if (!t) return 'no colour changes';
  const parts: string[] = [];
  for (const n of COLOUR_NUMBERS) {
    const v = t[n.id];
    if (v === undefined) continue;
    parts.push(`${n.label} ${n.id === 'saturation' ? `${v}%` : `${v > 0 ? '+' : ''}${v}${n.unit === 'stops' ? ' stops' : ''}`}`);
  }
  for (const w of WHEELS) if (t[w.id]) parts.push(w.label);
  if (t.lut) parts.push(`a LUT${t.lut.strength !== undefined ? ` at ${t.lut.strength}%` : ''}`);
  return parts.join(', ');
}

/** A hue as a colour to paint the wheel's ring with ("#rrggbb"): the colour wheels show owner's content, like the video. */
export function hueSwatch(hue: number, amount = 100): string {
  const v = hueVector(hue);
  const k = amount / 100;
  const hex = (x: number) =>
    Math.round(Math.min(1, Math.max(0, 0.5 + x * k * 0.75)) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${hex(v[0])}${hex(v[1])}${hex(v[2])}`;
}

/** Takes a LUT off every clip and track that uses it (before it's removed from the project). */
export function dropLut(p: Project, mediaId: string): { project: Project; count: number } {
  let count = 0;
  const off = <T extends { colour?: ColourSettings }>(x: T): T => {
    if (x.colour?.lut?.media !== mediaId) return x;
    count++;
    const colour = changeColour(x.colour, { lut: null });
    const { colour: _, ...rest } = x;
    return (colour ? { ...rest, colour } : rest) as T;
  };
  const tracks = p.tracks.map((t) => ({ ...off(t), clips: t.clips.map(off) }));
  return { project: count ? { ...p, tracks } : p, count };
}
