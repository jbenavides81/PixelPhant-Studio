import type { VideoSample } from 'mediabunny';
import { adjustsNothing, colourUniforms, GAMMA, hasLut, LUMA, type ColourSettings, type ColourUniforms } from '../../../shared/colour';
import type { Lut } from '../../../shared/lut';
import { luts } from './luts';

// The colour step (stop 3a, docs/Plan_Phase3.md section 2.4): a picture's colour settings, worked
// out on the graphics card with WebGL 2, in floating point. Shared by the preview and the export,
// between decoding a picture and laying it on the frame (draw.ts). The maths is the same as
// applyColourWith in src/shared/colour.ts, which the tests check it against. A step's LUT (stop 3b)
// is a texture: a 3D one mixed smoothly between its points by the card, a 1D one read point by point.
//
// One WebGL canvas serves every picture: each is drawn into its top left corner, and the caller
// copies it out at once (drawImage), before the next picture is coloured.

const VERTEX = `#version 300 es
in vec2 p;
out vec2 uv;
void main() {
  uv = vec2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5);
  gl_Position = vec4(p, 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
in vec2 uv;
out vec4 o;
uniform sampler2D src;
uniform int count;
uniform vec3 light[2];
uniform vec3 lift[2];
uniform vec3 gain[2];
uniform vec3 gam[2];
uniform float con[2];
uniform float sat[2];
uniform int adj[2];
uniform int lutKind[2];
uniform float lutSize[2];
uniform int lutWidth[2];
uniform vec3 lutMin[2];
uniform vec3 lutMax[2];
uniform float lutStr[2];
uniform int lutFirst[2];
uniform highp sampler3D lut3a;
uniform highp sampler2D lut1a;
uniform highp sampler3D lut3b;
uniform highp sampler2D lut1b;
const vec3 LUMA = vec3(${LUMA.join(', ')});
const float G = ${GAMMA.toFixed(1)};
vec3 grade(vec3 c, int i) {
  c = pow(max(c, 0.0), vec3(G)) * light[i];
  c = pow(c, vec3(1.0 / G));
  c = c * gain[i];
  c = c + lift[i] * (1.0 - c);
  c = pow(max(c, 0.0), gam[i]);
  c = (c - 0.5) * con[i] + 0.5;
  float l = dot(c, LUMA);
  c = l + (c - l) * sat[i];
  return clamp(c, 0.0, 1.0);
}
vec3 look3(highp sampler3D t, vec3 x, float n) {
  return texture(t, x * ((n - 1.0) / n) + 0.5 / n).rgb;
}
float fetch1(highp sampler2D t, int i, int w, int k) {
  return texelFetch(t, ivec2(i % w, i / w), 0)[k];
}
vec3 look1(highp sampler2D t, vec3 x, float n, int w) {
  vec3 r;
  for (int k = 0; k < 3; k++) {
    float p = x[k] * (n - 1.0);
    int i = min(int(n) - 2, int(floor(p)));
    float f = p - float(i);
    r[k] = mix(fetch1(t, i, w, k), fetch1(t, i + 1, w, k), f);
  }
  return r;
}
vec3 useLut(vec3 c, int i, highp sampler3D t3, highp sampler2D t1) {
  vec3 x = clamp((c - lutMin[i]) / (lutMax[i] - lutMin[i]), 0.0, 1.0);
  vec3 l = lutKind[i] == 1 ? look3(t3, x, lutSize[i]) : look1(t1, x, lutSize[i], lutWidth[i]);
  return clamp(mix(c, l, lutStr[i]), 0.0, 1.0);
}
vec3 doStep(vec3 c, int i, highp sampler3D t3, highp sampler2D t1) {
  if (lutKind[i] != 0 && lutFirst[i] == 1) c = useLut(c, i, t3, t1);
  if (adj[i] == 1) c = grade(c, i);
  if (lutKind[i] != 0 && lutFirst[i] == 0) c = useLut(c, i, t3, t1);
  return c;
}
void main() {
  vec4 s = texture(src, uv);
  vec3 c = s.rgb;
  if (count > 0) c = doStep(c, 0, lut3a, lut1a);
  if (count > 1) c = doStep(c, 1, lut3b, lut1b);
  o = vec4(c * s.a, s.a);
}`;

interface Gl {
  canvas: OffscreenCanvas;
  gl: WebGL2RenderingContext;
  tex: WebGLTexture;
  at: Record<string, WebGLUniformLocation | null>;
  /** A 2D canvas for video frames that need turning first (rotation from the file). */
  turn: OffscreenCanvas | null;
  /** Each LUT's texture, the most recently used last. */
  lutTex: Map<Lut, WebGLTexture>;
  /** Bound where a step has no LUT: a 3D and a 2D texture of a few points. */
  empty3: WebGLTexture;
  empty1: WebGLTexture;
}

/** A step: the numbers and wheels (none if they change nothing), and a LUT. */
export interface ColourStep {
  u: ColourUniforms | null;
  lut: { lut: Lut; strength: number; first: boolean } | null;
}

/** Textures are kept for this many LUTs at most. */
const KEEP_LUTS = 8;
/** A 1D LUT's points go in rows this long. */
const ROW = 4096;

let state: Gl | null = null;
let broken = false;
/** The preview's before and after view draws the left half with no colour (plan, section 2.1). */
let bypass = false;

/** While true, pictures are drawn without their colour settings: for the "before" half. */
export function setColourBypass(on: boolean): void {
  bypass = on;
}

const UNIFORMS = ['src', 'count', 'light', 'lift', 'gain', 'gam', 'con', 'sat', 'adj', 'lutKind', 'lutSize', 'lutWidth', 'lutMin', 'lutMax', 'lutStr', 'lutFirst', 'lut3a', 'lut1a', 'lut3b', 'lut1b'];

function setUp(): Gl | null {
  if (broken) return null;
  const canvas = new OffscreenCanvas(16, 16);
  const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, alpha: true, antialias: false, preserveDrawingBuffer: true });
  if (!gl) {
    broken = true;
    console.warn('Colour settings need WebGL 2, which this PC does not offer; pictures are drawn without them.');
    return null;
  }
  const shader = (type: number, text: string) => {
    const sh = gl.createShader(type)!;
    gl.shaderSource(sh, text);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(`colour step: ${gl.getShaderInfoLog(sh)}`);
    return sh;
  };
  const program = gl.createProgram()!;
  gl.attachShader(program, shader(gl.VERTEX_SHADER, VERTEX));
  gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FRAGMENT));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`colour step: ${gl.getProgramInfoLog(program)}`);
  gl.useProgram(program);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(program, 'p');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const tex = gl.createTexture()!;
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  const at: Gl['at'] = {};
  for (const n of UNIFORMS) at[n] = gl.getUniformLocation(program, n);
  gl.uniform1i(at.src, 0);
  gl.uniform1i(at.lut3a, 1);
  gl.uniform1i(at.lut1a, 2);
  gl.uniform1i(at.lut3b, 3);
  gl.uniform1i(at.lut1b, 4);
  const empty3 = texture3(gl, 2, new Float32Array(8 * 3));
  const empty1 = texture1(gl, 2, new Float32Array(2 * 3));
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    state = null;
  });
  return { canvas, gl, tex, at, turn: null, lutTex: new Map(), empty3, empty1 };
}

function lutParams(gl: WebGL2RenderingContext, target: number, linear: boolean) {
  const f = linear ? gl.LINEAR : gl.NEAREST;
  gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, f);
  gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, f);
  gl.texParameteri(target, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(target, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  if (target === gl.TEXTURE_3D) gl.texParameteri(target, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
}

/** A 3D LUT as a texture (red across, green down, blue deep, as the file lists them), in 16-bit floating point, so the card mixes between points. */
function texture3(gl: WebGL2RenderingContext, n: number, data: Float32Array): WebGLTexture {
  const t = gl.createTexture()!;
  gl.activeTexture(gl.TEXTURE5);
  gl.bindTexture(gl.TEXTURE_3D, t);
  lutParams(gl, gl.TEXTURE_3D, true);
  gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGB16F, n, n, n, 0, gl.RGB, gl.FLOAT, data);
  gl.activeTexture(gl.TEXTURE0);
  return t;
}

/** A 1D LUT as a texture in full floating point, in rows of ROW points, read point by point. */
function texture1(gl: WebGL2RenderingContext, n: number, data: Float32Array): WebGLTexture {
  const w = Math.min(n, ROW);
  const h = Math.ceil(n / w);
  const padded = new Float32Array(w * h * 3);
  padded.set(data.subarray(0, n * 3));
  const t = gl.createTexture()!;
  gl.activeTexture(gl.TEXTURE5);
  gl.bindTexture(gl.TEXTURE_2D, t);
  lutParams(gl, gl.TEXTURE_2D, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB32F, w, h, 0, gl.RGB, gl.FLOAT, padded);
  gl.activeTexture(gl.TEXTURE0);
  return t;
}

/** A LUT's texture, made the first time it's used. */
function lutTexture(s: Gl, lut: Lut): WebGLTexture {
  const had = s.lutTex.get(lut);
  if (had) {
    s.lutTex.delete(lut);
    s.lutTex.set(lut, had);
    return had;
  }
  const t = lut.dimension === '3d' ? texture3(s.gl, lut.size, lut.data) : texture1(s.gl, lut.size, lut.data);
  s.lutTex.set(lut, t);
  while (s.lutTex.size > KEEP_LUTS) {
    const [old, tex] = s.lutTex.entries().next().value!;
    s.lutTex.delete(old);
    s.gl.deleteTexture(tex);
  }
  return t;
}

/**
 * The settings that change the picture, in order: the clip's, then its track's. A LUT that hasn't
 * been read (its file is offline, or still being read) is left out.
 */
export function colourSteps(...settings: (ColourSettings | undefined)[]): ColourStep[] {
  if (bypass) return [];
  const out: ColourStep[] = [];
  for (const s of settings) {
    const lut = s && hasLut(s) ? luts.get(s.lut!.media) : undefined;
    const adjusts = !adjustsNothing(s);
    if (!adjusts && !lut) continue;
    out.push({ u: adjusts ? colourUniforms(s) : null, lut: lut ? { lut, strength: (s!.lut!.strength ?? 100) / 100, first: !!s!.lut!.first } : null });
  }
  return out;
}

const NEUTRAL: ColourUniforms = { light: [1, 1, 1], lift: [0, 0, 0], gain: [1, 1, 1], gamma: [1, 1, 1], contrast: 1, saturation: 1 };

export type ColourSource = VideoSample | ImageBitmap | OffscreenCanvas | HTMLCanvasElement;

/**
 * The picture `src` (`w` × `h`) with the colour steps done, on the WebGL canvas, in its top left
 * corner, w × h. Copy it out straight away. Null when the steps can't be done (no WebGL), so the
 * caller draws the picture as it is.
 */
export function colourise(src: ColourSource, w: number, h: number, steps: readonly ColourStep[]): OffscreenCanvas | null {
  if (steps.length === 0) return null;
  state ??= setUp();
  const s = state;
  if (!s) return null;
  const { gl } = s;
  if (s.canvas.width < w || s.canvas.height < h) {
    s.canvas.width = Math.max(s.canvas.width, w);
    s.canvas.height = Math.max(s.canvas.height, h);
  }
  let image: TexImageSource;
  if ('displayWidth' in src) {
    const sample = src as VideoSample;
    if (sample.rotation === 0 && sample.codedWidth === w && sample.codedHeight === h) image = sample.toCanvasImageSource();
    else {
      // Turned or scaled in the file: drawn as it shows first, then coloured.
      if (!s.turn || s.turn.width !== w || s.turn.height !== h) s.turn = new OffscreenCanvas(w, h);
      const g = s.turn.getContext('2d')!;
      sample.draw(g, 0, 0, w, h);
      image = s.turn;
    }
  } else image = src as TexImageSource;
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, s.tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
  const us = [0, 1].map((i) => steps[i]?.u ?? NEUTRAL);
  const flat = (k: 'light' | 'lift' | 'gain' | 'gamma') => {
    const out = new Float32Array(6);
    us.forEach((u, i) => out.set(u[k], i * 3));
    return out;
  };
  const per = (f: (st: ColourStep | undefined) => number) => [f(steps[0]), f(steps[1])];
  const vec = (f: (l: Lut) => readonly number[], none: number) => new Float32Array([0, 1].flatMap((i) => (steps[i]?.lut ? [...f(steps[i].lut!.lut)] : [none, none, none])));
  gl.uniform1i(s.at.count, Math.min(2, steps.length));
  gl.uniform3fv(s.at.light, flat('light'));
  gl.uniform3fv(s.at.lift, flat('lift'));
  gl.uniform3fv(s.at.gain, flat('gain'));
  gl.uniform3fv(s.at.gam, flat('gamma'));
  gl.uniform1fv(s.at.con, new Float32Array([us[0].contrast, us[1].contrast]));
  gl.uniform1fv(s.at.sat, new Float32Array([us[0].saturation, us[1].saturation]));
  gl.uniform1iv(s.at.adj, per((st) => (st?.u ? 1 : 0)));
  gl.uniform1iv(s.at.lutKind, per((st) => (!st?.lut ? 0 : st.lut.lut.dimension === '3d' ? 1 : 2)));
  gl.uniform1fv(s.at.lutSize, per((st) => st?.lut?.lut.size ?? 2));
  gl.uniform1iv(s.at.lutWidth, per((st) => Math.min(st?.lut?.lut.size ?? 2, ROW)));
  gl.uniform3fv(s.at.lutMin, vec((l) => l.domainMin, 0));
  gl.uniform3fv(s.at.lutMax, vec((l) => l.domainMax, 1));
  gl.uniform1fv(s.at.lutStr, per((st) => st?.lut?.strength ?? 0));
  gl.uniform1iv(s.at.lutFirst, per((st) => (st?.lut?.first ? 1 : 0)));
  for (let i = 0; i < 2; i++) {
    const l = steps[i]?.lut?.lut;
    // Made (on another unit) before this step's units are chosen.
    const t3 = l?.dimension === '3d' ? lutTexture(s, l) : s.empty3;
    const t1 = l?.dimension === '1d' ? lutTexture(s, l) : s.empty1;
    gl.activeTexture(gl.TEXTURE1 + i * 2);
    gl.bindTexture(gl.TEXTURE_3D, t3);
    gl.activeTexture(gl.TEXTURE2 + i * 2);
    gl.bindTexture(gl.TEXTURE_2D, t1);
  }
  gl.activeTexture(gl.TEXTURE0);
  // The canvas's top left corner: WebGL counts from the bottom.
  gl.viewport(0, s.canvas.height - h, w, h);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  return s.canvas;
}
