import type { VideoSample } from 'mediabunny';
import { FRAME_BLACK } from '../../../shared/frame';
import { BLEND_MODES, isFitted, placement, type BlendMode } from '../../../shared/layers';
import type { Clip } from '../../../shared/timeline';

// How a timeline picture is drawn, shared by the preview (timelinePlayer.ts) and the export
// (exporter.ts), so the file looks exactly like the preview.

export type Context2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** A picture as large as fits, in the middle: x, y, width and height. */
export function fitRect(w: number, h: number, cw: number, ch: number): [number, number, number, number] {
  const scale = Math.min(cw / w, ch / h);
  const dw = Math.round(w * scale);
  const dh = Math.round(h * scale);
  return [Math.round((cw - dw) / 2), Math.round((ch - dh) / 2), dw, dh];
}

export function fillBlack(g: Context2D, cw: number, ch: number): void {
  g.fillStyle = FRAME_BLACK;
  g.fillRect(0, 0, cw, ch);
}

/** A video frame or a still, fitted, with black around it if its shape differs; black for a gap. */
export function drawPicture(g: Context2D, cw: number, ch: number, sample: VideoSample | null, still: ImageBitmap | null): void {
  if (sample) {
    const [x, y, w, h] = fitRect(sample.displayWidth, sample.displayHeight, cw, ch);
    if (w !== cw || h !== ch) fillBlack(g, cw, ch);
    sample.draw(g, x, y, w, h);
  } else if (still) {
    const [x, y, w, h] = fitRect(still.width, still.height, cw, ch);
    fillBlack(g, cw, ch);
    g.drawImage(still, x, y, w, h);
  } else fillBlack(g, cw, ch);
}

/** One picture track's picture at a frame: a video frame or a still, how solid it is, and its settings. */
export interface Layer {
  sample: VideoSample | null;
  still: ImageBitmap | null;
  /** 1 as it is, 0 not seen: its fades, opacity and track opacity (layers.ts layerAlpha). */
  alpha: number;
  /** The clip, for its position, size and crop (none: fitted, as large as fits, in the middle). */
  clip?: Clip | null;
  blend?: BlendMode;
}

/** Where a layer is drawn on a canvas `cw` × `ch` showing a frame `W` × `H`: the source part, and the canvas rectangle. */
function layerRect(l: Layer, w: number, h: number, cw: number, ch: number, W: number, H: number): { s: [number, number, number, number] | null; d: [number, number, number, number] } {
  if (!l.clip || isFitted(l.clip)) return { s: null, d: fitRect(w, h, cw, ch) };
  const p = placement(l.clip, w, h, W, H);
  // The project's frame, as large as fits the canvas, in the middle (the same as the canvas, unless
  // an export preset has another shape). Both edges rounded, so pictures that touch in the project
  // touch on the canvas.
  const k = Math.min(cw / W, ch / H);
  const ox = (cw - W * k) / 2;
  const oy = (ch - H * k) / 2;
  const x0 = Math.round(ox + p.dx * k);
  const y0 = Math.round(oy + p.dy * k);
  const x1 = Math.round(ox + (p.dx + p.dw) * k);
  const y1 = Math.round(oy + (p.dy + p.dh) * k);
  return { s: [p.sx, p.sy, p.sw, p.sh], d: [x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0)] };
}

/**
 * The timeline's picture: black, then each layer from the bottom up, where its clip puts it, as
 * solid as it is, laid over the ones below with its track's blend mode. Around a picture of
 * another shape, the layers below show (black at the bottom). With one fitted layer this is
 * exactly the single picture with its fade to black. `W` × `H` is the project's frame size (the
 * canvas may be smaller, for the preview).
 */
export function drawLayers(g: Context2D, cw: number, ch: number, layers: readonly Layer[], W = cw, H = ch): void {
  // Layers under a full-frame, solid, normal layer can't be seen, so they aren't drawn.
  let from = 0;
  let covered = false;
  for (let i = layers.length - 1; i >= 0; i--) {
    const l = layers[i];
    const w = l.sample?.displayWidth ?? l.still?.width;
    const h = l.sample?.displayHeight ?? l.still?.height;
    if (l.alpha < 1 || !w || !h || (l.blend ?? 'normal') !== 'normal') continue;
    const { d } = layerRect(l, w, h, cw, ch, W, H);
    if (d[0] <= 0 && d[1] <= 0 && d[0] + d[2] >= cw && d[1] + d[3] >= ch) {
      from = i;
      covered = true;
      break;
    }
  }
  // Black only where it can show: a full-frame picture at full brightness covers it.
  if (!covered) fillBlack(g, cw, ch);
  for (const l of layers.slice(from)) {
    const src = l.sample ?? l.still;
    if (l.alpha <= 0 || !src) continue;
    const w = l.sample ? l.sample.displayWidth : l.still!.width;
    const h = l.sample ? l.sample.displayHeight : l.still!.height;
    const { s, d } = layerRect(l, w, h, cw, ch, W, H);
    g.globalAlpha = Math.min(1, l.alpha);
    g.globalCompositeOperation = BLEND_MODES.find((b) => b.id === (l.blend ?? 'normal'))!.canvas;
    if (l.sample) {
      if (s) l.sample.draw(g, s[0], s[1], s[2], s[3], d[0], d[1], d[2], d[3]);
      else l.sample.draw(g, d[0], d[1], d[2], d[3]);
    } else if (s) g.drawImage(l.still!, s[0], s[1], s[2], s[3], d[0], d[1], d[2], d[3]);
    else g.drawImage(l.still!, d[0], d[1], d[2], d[3]);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }
}
/** A picture fade: black drawn over the frame, as see-through as the picture is bright (1: none). */
export function drawFade(g: Context2D, cw: number, ch: number, fade: number): void {
  if (fade >= 1) return;
  g.globalAlpha = 1 - Math.max(0, fade);
  fillBlack(g, cw, ch);
  g.globalAlpha = 1;
}
