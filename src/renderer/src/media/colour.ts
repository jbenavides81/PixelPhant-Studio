import type { VideoSample } from 'mediabunny';
import { colourUniforms, GAMMA, isNeutral, LUMA, type ColourSettings, type ColourUniforms } from '../../../shared/colour';

// The colour step (stop 3a, docs/Plan_Phase3.md section 2.4): a picture's colour settings, worked
// out on the graphics card with WebGL 2, in floating point. Shared by the preview and the export,
// between decoding a picture and laying it on the frame (draw.ts). The maths is the same as
// applyUniforms in src/shared/colour.ts, which the tests check it against.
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
void main() {
  vec4 s = texture(src, uv);
  vec3 c = s.rgb;
  for (int i = 0; i < 2; i++) if (i < count) c = grade(c, i);
  o = vec4(c * s.a, s.a);
}`;

interface Gl {
  canvas: OffscreenCanvas;
  gl: WebGL2RenderingContext;
  tex: WebGLTexture;
  at: Record<string, WebGLUniformLocation | null>;
  /** A 2D canvas for video frames that need turning first (rotation from the file). */
  turn: OffscreenCanvas | null;
}

let state: Gl | null = null;
let broken = false;
/** The preview's before and after view draws the left half with no colour (plan, section 2.1). */
let bypass = false;

/** While true, pictures are drawn without their colour settings: for the "before" half. */
export function setColourBypass(on: boolean): void {
  bypass = on;
}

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
  for (const n of ['src', 'count', 'light', 'lift', 'gain', 'gam', 'con', 'sat']) at[n] = gl.getUniformLocation(program, n);
  gl.uniform1i(at.src, 0);
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    state = null;
  });
  return { canvas, gl, tex, at, turn: null };
}

/** The settings that change the picture, in order: the clip's, then its track's. */
export function colourSteps(...settings: (ColourSettings | undefined)[]): ColourUniforms[] {
  if (bypass) return [];
  return settings.filter((s) => !isNeutral(s)).map((s) => colourUniforms(s));
}

export type ColourSource = VideoSample | ImageBitmap | OffscreenCanvas | HTMLCanvasElement;

/**
 * The picture `src` (`w` × `h`) with the colour steps done, on the WebGL canvas, in its top left
 * corner, w × h. Copy it out straight away. Null when the steps can't be done (no WebGL), so the
 * caller draws the picture as it is.
 */
export function colourise(src: ColourSource, w: number, h: number, steps: readonly ColourUniforms[]): OffscreenCanvas | null {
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
  gl.bindTexture(gl.TEXTURE_2D, s.tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
  const flat = (k: 'light' | 'lift' | 'gain' | 'gamma') => {
    const out = new Float32Array(6);
    steps.forEach((u, i) => out.set(u[k], i * 3));
    return out;
  };
  gl.uniform1i(s.at.count, steps.length);
  gl.uniform3fv(s.at.light, flat('light'));
  gl.uniform3fv(s.at.lift, flat('lift'));
  gl.uniform3fv(s.at.gain, flat('gain'));
  gl.uniform3fv(s.at.gam, flat('gamma'));
  gl.uniform1fv(s.at.con, new Float32Array([steps[0].contrast, steps[1]?.contrast ?? 1]));
  gl.uniform1fv(s.at.sat, new Float32Array([steps[0].saturation, steps[1]?.saturation ?? 1]));
  // The canvas's top left corner: WebGL counts from the bottom.
  gl.viewport(0, s.canvas.height - h, w, h);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  return s.canvas;
}
