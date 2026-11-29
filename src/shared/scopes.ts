// Scopes (stop 3c, docs/Plan_Phase3.md section 2.3): the waveform, the vectorscope and the
// histogram, worked out from a small copy of the frame. Pure functions, shared by the Scopes tab and
// the tests.
//
// A frame is RGBA bytes, as a canvas gives them. Brightness is Rec. 709 luma on the picture's own
// (gamma-encoded) values, as for ordinary video; colour is its Cb and Cr, the two colour-difference
// parts of Rec. 709.

export interface Pixels {
  data: Uint8ClampedArray | Uint8Array;
  width: number;
  height: number;
}

/** The lines drawn over the scopes, as part of their picture (like the video, they don't follow the theme). */
export const GRID = 'rgba(255, 255, 255, 0.28)';
export const MARK = 'rgba(255, 255, 255, 0.6)';

/** Brightness levels: one for each 8-bit value. */
export const LEVELS = 256;
/** The histogram's height, in its own pixels. */
export const HIST_HEIGHT = 128;
/** The widest copy of the frame the scopes read: plenty for a waveform, and cheap to read back. */
export const SAMPLE_WIDTH = 320;

/** The size of the frame's small copy: at most SAMPLE_WIDTH across, the same shape. */
export function sampleSize(width: number, height: number, max = SAMPLE_WIDTH): { width: number; height: number } {
  if (width <= 0 || height <= 0) return { width: 1, height: 1 };
  const w = Math.min(max, Math.round(width));
  return { width: w, height: Math.max(1, Math.round((height * w) / width)) };
}

/** Rec. 709 brightness, 0 to 255, of an 8-bit colour. */
export const luma = (r: number, g: number, b: number): number => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** Rec. 709 colour difference of a colour from 0 to 1: Cb (blue against brightness) and Cr (red), each from -0.5 to 0.5. */
export function chroma(r: number, g: number, b: number): [number, number] {
  const y = luma(r, g, b);
  return [(b - y) / 1.8556, (r - y) / 1.5748];
}

/**
 * The waveform: for each column of the frame, how many of its pixels are at each brightness.
 * `counts[x * LEVELS + level]`.
 */
export function waveform(p: Pixels): Uint32Array {
  const { data, width, height } = p;
  const out = new Uint32Array(width * LEVELS);
  for (let y = 0; y < height; y++) {
    let i = y * width * 4;
    for (let x = 0; x < width; x++, i += 4) {
      const l = Math.round(luma(data[i], data[i + 1], data[i + 2]));
      out[x * LEVELS + (l > 255 ? 255 : l)]++;
    }
  }
  return out;
}

export interface Histogram {
  red: Uint32Array;
  green: Uint32Array;
  blue: Uint32Array;
}

/** The histogram: how many pixels have each value, for red, green and blue. */
export function histogram(p: Pixels): Histogram {
  const red = new Uint32Array(LEVELS);
  const green = new Uint32Array(LEVELS);
  const blue = new Uint32Array(LEVELS);
  const d = p.data;
  const n = p.width * p.height * 4;
  for (let i = 0; i < n; i += 4) {
    red[d[i]]++;
    green[d[i + 1]]++;
    blue[d[i + 2]]++;
  }
  return { red, green, blue };
}

/** The strongest colour difference the vectorscope shows at its edge (magenta and green, the furthest out, reach 0.595). */
export const VECTOR_RANGE = 0.62;

/** Where a colour difference falls on a square vectorscope `size` across: Cb to the right, Cr up. */
export function vectorAt(cb: number, cr: number, size: number): [number, number] {
  const r = size / 2;
  return [r + (cb / VECTOR_RANGE) * r, r - (cr / VECTOR_RANGE) * r];
}

export interface Vectorscope {
  size: number;
  /** How many pixels fall on each point: `counts[y * size + x]`. */
  counts: Uint32Array;
  /** Their red, green and blue added up, so each point is drawn in the colours that fall on it. */
  red: Float64Array;
  green: Float64Array;
  blue: Float64Array;
}

/** The vectorscope: where each pixel's colour falls, from grey in the middle to strong colour at the edge. */
export function vectorscope(p: Pixels, size = LEVELS): Vectorscope {
  const counts = new Uint32Array(size * size);
  const red = new Float64Array(size * size);
  const green = new Float64Array(size * size);
  const blue = new Float64Array(size * size);
  const d = p.data;
  const n = p.width * p.height * 4;
  for (let i = 0; i < n; i += 4) {
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    const [cb, cr] = chroma(r / 255, g / 255, b / 255);
    const [fx, fy] = vectorAt(cb, cr, size);
    const x = Math.floor(fx);
    const y = Math.floor(fy);
    if (x < 0 || y < 0 || x >= size || y >= size) continue;
    const k = y * size + x;
    counts[k]++;
    red[k] += r;
    green[k] += g;
    blue[k] += b;
  }
  return { size, counts, red, green, blue };
}

/** The six colours of colour bars, as they sit round the vectorscope. */
export const TARGETS = [
  { id: 'red', name: 'Red', rgb: [1, 0, 0] },
  { id: 'magenta', name: 'Magenta', rgb: [1, 0, 1] },
  { id: 'blue', name: 'Blue', rgb: [0, 0, 1] },
  { id: 'cyan', name: 'Cyan', rgb: [0, 1, 1] },
  { id: 'green', name: 'Green', rgb: [0, 1, 0] },
  { id: 'yellow', name: 'Yellow', rgb: [1, 1, 0] },
] as const;

/** Where a colour of colour bars falls, at a level (0.75 for the usual bars, 1 for the strongest colour video can hold). */
export function targetAt(rgb: readonly number[], level: number): [number, number] {
  return chroma(rgb[0] * level, rgb[1] * level, rgb[2] * level);
}

/** The skin tone line: most people's skin, whatever its shade, falls near this angle (degrees, Cb to the right, Cr up). */
export const SKIN_ANGLE = 123;

/** How strongly a point is lit for a count: soft at first, so a few pixels still show, and full when many fall there. */
export const glow = (count: number, scale: number): number => (count <= 0 ? 0 : 1 - Math.exp(-count * scale));

/** Draws the waveform's counts as a picture `width` wide (one column of the frame each) and LEVELS high, bright at the top. */
export function waveformImage(counts: Uint32Array, width: number, rowsPerColumn: number, into: Uint8ClampedArray): void {
  const scale = 40 / Math.max(1, rowsPerColumn);
  for (let x = 0; x < width; x++) {
    for (let level = 0; level < LEVELS; level++) {
      const v = glow(counts[x * LEVELS + level], scale);
      const i = ((LEVELS - 1 - level) * width + x) * 4;
      into[i] = 225 * v;
      into[i + 1] = 235 * v;
      into[i + 2] = 225 * v;
      into[i + 3] = 255;
    }
  }
}

/** Draws the vectorscope's counts, each point in the colours that fall on it, made as bright as they can be. */
export function vectorscopeImage(v: Vectorscope, total: number, into: Uint8ClampedArray): void {
  const scale = 4000 / Math.max(1, total);
  const n = v.size * v.size;
  for (let k = 0; k < n; k++) {
    const c = v.counts[k];
    const i = k * 4;
    into[i + 3] = 255;
    if (!c) {
      into[i] = into[i + 1] = into[i + 2] = 0;
      continue;
    }
    const r = v.red[k] / c;
    const g = v.green[k] / c;
    const b = v.blue[k] / c;
    const top = Math.max(r, g, b);
    // Grey and near-black pixels are drawn light grey, so the middle shows.
    const lift = top < 8 ? 0 : 255 / top;
    const a = glow(c, scale);
    into[i] = (lift ? r * lift : 200) * a;
    into[i + 1] = (lift ? g * lift : 200) * a;
    into[i + 2] = (lift ? b * lift : 200) * a;
  }
}

/** Draws the histogram, LEVELS wide and `height` high: red, green and blue added together, so where they overlap is lighter. */
export function histogramImage(h: Histogram, height: number, into: Uint8ClampedArray): void {
  let top = 1;
  for (let i = 0; i < LEVELS; i++) top = Math.max(top, h.red[i], h.green[i], h.blue[i]);
  const bar = (c: number) => Math.round((c / top) * height);
  for (let x = 0; x < LEVELS; x++) {
    const r = bar(h.red[x]);
    const g = bar(h.green[x]);
    const b = bar(h.blue[x]);
    for (let y = 0; y < height; y++) {
      const up = height - y;
      const i = (y * LEVELS + x) * 4;
      into[i] = up <= r ? 230 : 0;
      into[i + 1] = up <= g ? 220 : 0;
      into[i + 2] = up <= b ? 255 : 0;
      into[i + 3] = 255;
    }
  }
}
