// LUTs (stop 3b, docs/Plan_Phase3.md section 2.2): reading `.cube` files, and using one on a pixel.
// Pure functions, shared by the preview, the export and the tests.
//
// A `.cube` file is text: a few keyword lines, then one line of three numbers (red, green, blue)
// for each point of the table. A 3D LUT has N × N × N points, red changing fastest; a 1D LUT has N
// points, each giving the red, green and blue for that input level. The file is untrusted, so
// everything is checked, with a plain message for anything wrong, and nothing here ever throws.

/** The biggest LUT file read: a 65-point 3D LUT is about 8 MB. */
export const MAX_LUT_BYTES = 100 * 1024 * 1024;
export const MAX_3D_SIZE = 65;
export const MAX_1D_SIZE = 65536;
/** A line longer than this isn't a LUT line (a number line is under 100 characters). */
const MAX_LINE = 4096;

export interface Lut {
  dimension: '1d' | '3d';
  /** Points along each side (3D) or in the table (1D). */
  size: number;
  title: string;
  /** The input range: inputs are moved from here to 0–1 first. Usually 0 to 1. */
  domainMin: [number, number, number];
  domainMax: [number, number, number];
  /** Red, green and blue for each point, in the file's order: size³ × 3 (3D) or size × 3 (1D). */
  data: Float32Array;
}

export type CubeResult = { ok: true; lut: Lut } | { ok: false; message: string };

const bad = (message: string): CubeResult => ({ ok: false, message });
const NOT_A_LUT = "This file isn't a LUT PixelPhantΩ Studio can read (a .cube file), or it's damaged.";

/** Reads a `.cube` file's bytes. */
export function parseCube(bytes: Uint8Array): CubeResult {
  if (bytes.length === 0) return bad('This LUT file is empty.');
  if (bytes.length > MAX_LUT_BYTES) return bad('This LUT file is too big to be a LUT (the most is 100 MB).');
  // UTF-16 files start with a byte-order mark; LUTs are plain text.
  if ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff)) return bad("This LUT file is saved in a text encoding PixelPhantΩ Studio can't read (UTF-16). Save it as plain text (UTF-8) and try again.");
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return bad("This LUT file isn't plain text, so it isn't a .cube LUT, or it's damaged.");
  }
  return parseCubeText(text);
}

/** Reads a `.cube` file's text. */
export function parseCubeText(text: string): CubeResult {
  let size3 = 0;
  let size1 = 0;
  let title = '';
  let domainMin: [number, number, number] = [0, 0, 0];
  let domainMax: [number, number, number] = [1, 1, 1];
  let data: Float32Array | null = null;
  let count = 0;
  let line = 0;
  let at = 0;
  const n = text.length;
  if (text.charCodeAt(0) === 0xfeff) at = 1;
  while (at < n) {
    let end = text.indexOf('\n', at);
    if (end < 0) end = n;
    line++;
    if (end - at > MAX_LINE) return bad(`This LUT file has a line far too long to be a LUT (line ${line}), so it's damaged or isn't a LUT.`);
    const raw = text.slice(at, end).trim();
    at = end + 1;
    if (raw === '' || raw[0] === '#') continue;
    const first = raw.charCodeAt(0);
    // A number line: starts with a digit, a sign or a point.
    if ((first >= 48 && first <= 57) || first === 45 || first === 43 || first === 46) {
      if (!data) {
        if (size3 && size1) return bad("This LUT file has both a 1D and a 3D table. Only one of the two is supported, so it can't be used.");
        if (!size3 && !size1) return bad(`This LUT file has numbers before its size (line ${line}): it needs a LUT_3D_SIZE or LUT_1D_SIZE line first.`);
        data = new Float32Array((size3 ? size3 ** 3 : size1) * 3);
      }
      const parts = raw.split(/\s+/);
      // The very last line broken off: the file stops part-way, as a copy that didn't finish does.
      const last = text.slice(at).trim() === '';
      const cut = () => bad(`This LUT file is cut short or damaged: it stops part-way through line ${line}.`);
      if (parts.length !== 3) return last && parts.length < 3 ? cut() : bad(`This LUT file is damaged: line ${line} should have three numbers.`);
      if (count * 3 >= data.length) return bad(`This LUT file has more points than its size says (line ${line}), so it's damaged.`);
      for (let k = 0; k < 3; k++) {
        const v = Number(parts[k]);
        if (!Number.isFinite(v) || Math.abs(v) > 1e6) return last && k === 2 && parts[k].length > 0 && /^[-+.\d]+$/.test(parts[k]) ? cut() : bad(`This LUT file is damaged: line ${line} has something that isn't a number.`);
        data[count * 3 + k] = v;
      }
      count++;
      continue;
    }
    if (data) return bad(`This LUT file is damaged: line ${line} isn't a line of numbers.`);
    const space = raw.search(/\s/);
    const key = (space < 0 ? raw : raw.slice(0, space)).toUpperCase();
    const rest = space < 0 ? '' : raw.slice(space + 1).trim();
    const nums = () => rest.split(/\s+/).map(Number);
    switch (key) {
      case 'TITLE':
        title = rest.replace(/^"|"$/g, '').slice(0, 200);
        break;
      case 'LUT_3D_SIZE':
      case 'LUT_1D_SIZE': {
        const v = Number(rest);
        const max = key === 'LUT_3D_SIZE' ? MAX_3D_SIZE : MAX_1D_SIZE;
        if (!Number.isInteger(v) || v < 2) return bad(`This LUT file is damaged: its size (line ${line}) isn't a whole number of 2 or more.`);
        if (v > max) return bad(`This LUT is too big: it has ${v.toLocaleString('en-GB')} points${key === 'LUT_3D_SIZE' ? ' each way' : ''}, and the most is ${max.toLocaleString('en-GB')}.`);
        if (key === 'LUT_3D_SIZE') size3 = v;
        else size1 = v;
        break;
      }
      case 'DOMAIN_MIN':
      case 'DOMAIN_MAX': {
        const v = nums();
        if (v.length !== 3 || !v.every((x) => Number.isFinite(x) && Math.abs(x) <= 1e6)) return bad(`This LUT file is damaged: its ${key} line (line ${line}) should have three numbers.`);
        if (key === 'DOMAIN_MIN') domainMin = [v[0], v[1], v[2]];
        else domainMax = [v[0], v[1], v[2]];
        break;
      }
      case 'LUT_1D_INPUT_RANGE':
      case 'LUT_3D_INPUT_RANGE': {
        const v = nums();
        if (v.length !== 2 || !v.every((x) => Number.isFinite(x) && Math.abs(x) <= 1e6)) return bad(`This LUT file is damaged: its input range (line ${line}) should have two numbers.`);
        domainMin = [v[0], v[0], v[0]];
        domainMax = [v[1], v[1], v[1]];
        break;
      }
      default:
        // Other programs add their own keywords; a word that isn't a number is one of them.
        if (!/^[A-Z][A-Z0-9_]*$/.test(key)) return bad(NOT_A_LUT);
    }
  }
  if (!data) return bad(size3 || size1 ? 'This LUT file has a size, but no points.' : NOT_A_LUT);
  const want = data.length / 3;
  if (count !== want) return bad(`This LUT file is cut short or damaged: it has ${count.toLocaleString('en-GB')} points, and its size needs ${want.toLocaleString('en-GB')}.`);
  for (let k = 0; k < 3; k++) if (!(domainMax[k] > domainMin[k])) return bad("This LUT file is damaged: its input range's top isn't above its bottom.");
  return { ok: true, lut: { dimension: size3 ? '3d' : '1d', size: size3 || size1, title, domainMin, domainMax, data } };
}

/** The input moved into the table's 0–1 range, held inside it. */
export function lutInput(lut: Lut, rgb: readonly [number, number, number]): [number, number, number] {
  return [0, 1, 2].map((k) => Math.min(1, Math.max(0, (rgb[k] - lut.domainMin[k]) / (lut.domainMax[k] - lut.domainMin[k])))) as [number, number, number];
}

/** What the LUT makes of one pixel (red, green, blue from 0 to 1), mixed smoothly between its points. */
export function lookUp(lut: Lut, rgb: readonly [number, number, number]): [number, number, number] {
  const x = lutInput(lut, rgb);
  const n = lut.size;
  const d = lut.data;
  if (lut.dimension === '1d') {
    return [0, 1, 2].map((k) => {
      const p = x[k] * (n - 1);
      const i = Math.min(n - 2, Math.floor(p));
      const f = p - i;
      return d[i * 3 + k] * (1 - f) + d[(i + 1) * 3 + k] * f;
    }) as [number, number, number];
  }
  // 3D: the eight points around it, mixed (trilinear), as the graphics card's 3D texture does.
  const p = x.map((v) => v * (n - 1));
  const i = p.map((v) => Math.min(n - 2, Math.floor(v)));
  const f = p.map((v, k) => v - i[k]);
  const at = (r: number, g: number, b: number, k: number) => d[((b * n + g) * n + r) * 3 + k];
  const out: [number, number, number] = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    let v = 0;
    for (let c = 0; c < 8; c++) {
      const dr = c & 1;
      const dg = (c >> 1) & 1;
      const db = (c >> 2) & 1;
      const w = (dr ? f[0] : 1 - f[0]) * (dg ? f[1] : 1 - f[1]) * (db ? f[2] : 1 - f[2]);
      if (w !== 0) v += w * at(i[0] + dr, i[1] + dg, i[2] + db, k);
    }
    out[k] = v;
  }
  return out;
}

/** A LUT at a strength (0 to 100%), mixed with the picture as it was, and held between 0 and 1. */
export function applyLut(lut: Lut, rgb: readonly [number, number, number], strength = 100): [number, number, number] {
  const t = Math.min(1, Math.max(0, strength / 100));
  const l = lookUp(lut, rgb);
  return [0, 1, 2].map((k) => Math.min(1, Math.max(0, rgb[k] + (l[k] - rgb[k]) * t))) as [number, number, number];
}

/** "3D LUT, 33 points" for the media list. */
export function lutText(dimension: '1d' | '3d', size: number): string {
  return dimension === '3d' ? `3D LUT, ${size} × ${size} × ${size}` : `1D LUT, ${size.toLocaleString('en-GB')} points`;
}

/** A `.cube` file's text for a LUT made by a function (for tests, and the fixtures). */
export function cubeText(dimension: '1d' | '3d', size: number, f: (r: number, g: number, b: number) => [number, number, number], title = 'Test'): string {
  const lines = [`TITLE "${title}"`, dimension === '3d' ? `LUT_3D_SIZE ${size}` : `LUT_1D_SIZE ${size}`];
  const num = (v: number) => v.toFixed(6);
  if (dimension === '3d') {
    for (let b = 0; b < size; b++) for (let g = 0; g < size; g++) for (let r = 0; r < size; r++) lines.push(f(r / (size - 1), g / (size - 1), b / (size - 1)).map(num).join(' '));
  } else for (let i = 0; i < size; i++) lines.push(f(i / (size - 1), i / (size - 1), i / (size - 1)).map(num).join(' '));
  return `${lines.join('\n')}\n`;
}
