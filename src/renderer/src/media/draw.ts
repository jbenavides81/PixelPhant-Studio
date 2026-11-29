import type { VideoSample } from 'mediabunny';
import { FRAME_BLACK, FRAME_WHITE } from '../../../shared/frame';
import { BLEND_MODES, blendOf, clipAlpha, isFitted, layerAlpha, placement, type BlendMode } from '../../../shared/layers';
import { clipEnd, clipsOn, type Clip, type Track } from '../../../shared/timeline';
import { transitionOf, transitionProgress, type Direction, type TransitionKind } from '../../../shared/transitions';
import { titlePicture } from './titles';
import { colourise, colourSteps } from './colour';
import type { ColourSettings } from '../../../shared/colour';
import { captionOn, captionsAt, captionStyleOf, type CaptionStyle } from '../../../shared/captions';
import type { Project } from '../../../shared/project';
import { captionPicture } from './captions';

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

/** A picture: a video frame or a still, how solid it is, and its clip's settings. */
export interface Picture {
  sample: VideoSample | null;
  still: ImageBitmap | null;
  /** 1 as it is, 0 not seen: its fades, opacity and track opacity (layers.ts layerAlpha). */
  alpha: number;
  /** The clip, for its position, size and crop (none: fitted, as large as fits, in the middle). */
  clip?: Clip | null;
  /** The timeline frame, for a title that moves (credits roll). */
  frame?: number;
  /** Its track's colour settings, laid on after the clip's own (stop 3a). */
  trackColour?: ColourSettings;
  /** A caption (stop 3d): its text and its track's style, drawn over everything. */
  caption?: { text: string; style: CaptionStyle };
}

/** The captions at a frame, as layers to go over the pictures (stop 3d): one for each shown caption track with a caption there. */
export function captionLayers(p: Project, frame: number): Layer[] {
  return captionsAt(p, frame).map(({ track, clip }) => captionLayer(p, track, clip));
}

/** One caption track's caption at a frame, burned into the export (stop 3e): drawn exactly as the preview draws it. */
export function burnedCaptionLayers(p: Project, trackId: string, frame: number): Layer[] {
  const on = captionOn(p, trackId, frame);
  return on ? [captionLayer(p, on.track, on.clip)] : [];
}

const captionLayer = (p: Project, track: Track, clip: Clip): Layer => ({ sample: null, still: null, alpha: 1, caption: { text: clip.caption ?? '', style: captionStyleOf(p, track) } });

/** During a crossfade: the later picture, the transition, how far through it is, and the track's opacity. */
export interface TransitionLayer {
  /** The later clip's picture; its alpha is its own, without the track's opacity. */
  next: Picture;
  kind: TransitionKind;
  dir: Direction;
  /** 0 to 1. */
  t: number;
  trackAlpha: number;
}

/** One picture track's picture at a frame. With a transition, `alpha` is the earlier clip's own, without the track's opacity. */
export interface Layer extends Picture {
  blend?: BlendMode;
  transition?: TransitionLayer;
}

/** Where a layer is drawn on a canvas `cw` × `ch` showing a frame `W` × `H`: the source part, and the canvas rectangle. */
function layerRect(l: Picture, w: number, h: number, cw: number, ch: number, W: number, H: number): { s: [number, number, number, number] | null; d: [number, number, number, number] } {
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
    if (l.transition || l.alpha < 1 || !w || !h || (l.blend ?? 'normal') !== 'normal') continue;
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
    const op = BLEND_MODES.find((b) => b.id === (l.blend ?? 'normal'))!.canvas;
    if (l.transition) {
      drawTransition(g, cw, ch, l, l.transition, W, H, op);
      continue;
    }
    drawOne(g, l, cw, ch, W, H, l.alpha, op);
  }
}

/** One picture, where its clip puts it, as solid as `alpha`, laid on with `op`, moved by (dx, dy) canvas pixels. */
function drawOne(g: Context2D, l: Picture, cw: number, ch: number, W: number, H: number, alpha: number, op: GlobalCompositeOperation, dx = 0, dy = 0): void {
  if (alpha <= 0) return;
  if (l.caption) {
    const [fx, fy, fw, fh] = frameRect(cw, ch, W, H);
    g.globalAlpha = Math.min(1, alpha);
    g.drawImage(captionPicture(l.caption.text, l.caption.style, fw, fh, W, H), fx + dx, fy + dy);
    g.globalAlpha = 1;
    return;
  }
  // Colour settings (stop 3a): the clip's, then its track's, done before the picture is placed.
  const steps = colourSteps(l.clip?.colour, l.trackColour);
  if (l.clip?.title) {
    // A title: its picture the size of the frame on this canvas (titles.ts), laid on like any picture.
    const [fx, fy, fw, fh] = frameRect(cw, ch, W, H);
    g.globalAlpha = Math.min(1, alpha);
    g.globalCompositeOperation = op;
    const pic = titlePicture(l.clip, l.frame ?? l.clip.at, fw, fh, W, H);
    const coloured = colourise(pic, fw, fh, steps);
    if (coloured) g.drawImage(coloured, 0, 0, fw, fh, fx + dx, fy + dy, fw, fh);
    else g.drawImage(pic, fx + dx, fy + dy);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    return;
  }
  const src = l.sample ?? l.still;
  if (!src) return;
  const w = l.sample ? l.sample.displayWidth : l.still!.width;
  const h = l.sample ? l.sample.displayHeight : l.still!.height;
  const { s, d } = layerRect(l, w, h, cw, ch, W, H);
  d[0] += dx;
  d[1] += dy;
  g.globalAlpha = Math.min(1, alpha);
  g.globalCompositeOperation = op;
  const coloured = colourise(src, w, h, steps);
  if (coloured) {
    const [sx, sy, sw, sh] = s ?? [0, 0, w, h];
    g.drawImage(coloured, sx, sy, sw, sh, d[0], d[1], d[2], d[3]);
  } else if (l.sample) {
    if (s) l.sample.draw(g, s[0], s[1], s[2], s[3], d[0], d[1], d[2], d[3]);
    else l.sample.draw(g, d[0], d[1], d[2], d[3]);
  } else if (s) g.drawImage(l.still!, s[0], s[1], s[2], s[3], d[0], d[1], d[2], d[3]);
  else g.drawImage(l.still!, d[0], d[1], d[2], d[3]);
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
}

/** The project's frame on a canvas `cw` × `ch` (the same as the canvas unless an export preset has another shape), in whole pixels. */
function frameRect(cw: number, ch: number, W: number, H: number): [number, number, number, number] {
  const k = Math.min(cw / W, ch / H);
  const x0 = Math.round((cw - W * k) / 2);
  const y0 = Math.round((ch - H * k) / 2);
  return [x0, y0, Math.round((cw + W * k) / 2) - x0, Math.round((ch + H * k) / 2) - y0];
}

let scratch: { canvas: OffscreenCanvas; g: OffscreenCanvasRenderingContext2D } | null = null;

/** A see-through canvas the size of the frame, for putting a transition's two pictures together. */
function scratchCanvas(cw: number, ch: number): OffscreenCanvasRenderingContext2D {
  if (!scratch || scratch.canvas.width !== cw || scratch.canvas.height !== ch) {
    const canvas = new OffscreenCanvas(cw, ch);
    scratch = { canvas, g: canvas.getContext('2d')! };
  }
  scratch.g.setTransform(1, 0, 0, 1, 0, 0);
  scratch.g.clearRect(0, 0, cw, ch);
  return scratch.g;
}

/**
 * A crossfade on one track (stop 2d): the earlier picture `a` and the later `x.next`, put together
 * on their own (so a Dissolve is exactly the two mixed, whatever is below), then laid over the
 * tracks below with the track's opacity and blend mode, like any picture. Mixing adds the two
 * pictures, each weighted, so the weights always come to the whole.
 */
function drawTransition(g: Context2D, cw: number, ch: number, a: Picture, x: TransitionLayer, W: number, H: number, op: GlobalCompositeOperation): void {
  const o = scratchCanvas(cw, ch);
  const b = x.next;
  const t = x.t;
  const [fx, fy, fw, fh] = frameRect(cw, ch, W, H);
  const fill = (colour: string, alpha: number) => {
    if (alpha <= 0) return;
    o.globalAlpha = Math.min(1, alpha);
    o.globalCompositeOperation = 'lighter';
    o.fillStyle = colour;
    o.fillRect(fx, fy, fw, fh);
    o.globalAlpha = 1;
    o.globalCompositeOperation = 'source-over';
  };
  const clipTo = (rx: number, ry: number, rw: number, rh: number, draw: () => void) => {
    if (rw <= 0 || rh <= 0) return;
    o.save();
    o.beginPath();
    o.rect(rx, ry, rw, rh);
    o.clip();
    draw();
    o.restore();
  };
  switch (x.kind) {
    case 'dissolve':
      drawOne(o, a, cw, ch, W, H, a.alpha * (1 - t), 'lighter');
      drawOne(o, b, cw, ch, W, H, b.alpha * t, 'lighter');
      break;
    case 'dip-black':
    case 'dip-white': {
      const colour = x.kind === 'dip-black' ? FRAME_BLACK : FRAME_WHITE;
      // Halfway through, the picture is all colour.
      if (t < 0.5) {
        drawOne(o, a, cw, ch, W, H, a.alpha * (1 - 2 * t), 'lighter');
        fill(colour, 2 * t);
      } else {
        fill(colour, 2 - 2 * t);
        drawOne(o, b, cw, ch, W, H, b.alpha * (2 * t - 1), 'lighter');
      }
      break;
    }
    case 'wipe': {
      // The edge moves the way chosen, uncovering the next picture behind it.
      const across = x.dir === 'left' || x.dir === 'right';
      const n = Math.round((across ? fw : fh) * t);
      let next: [number, number, number, number];
      let rest: [number, number, number, number];
      if (x.dir === 'right') [next, rest] = [[fx, fy, n, fh], [fx + n, fy, fw - n, fh]];
      else if (x.dir === 'left') [next, rest] = [[fx + fw - n, fy, n, fh], [fx, fy, fw - n, fh]];
      else if (x.dir === 'down') [next, rest] = [[fx, fy, fw, n], [fx, fy + n, fw, fh - n]];
      else [next, rest] = [[fx, fy + fh - n, fw, n], [fx, fy, fw, fh - n]];
      clipTo(...rest, () => drawOne(o, a, cw, ch, W, H, a.alpha, 'source-over'));
      clipTo(...next, () => drawOne(o, b, cw, ch, W, H, b.alpha, 'source-over'));
      break;
    }
    case 'push': {
      // Both pictures move the way chosen: the next one comes in from the other side.
      const across = x.dir === 'left' || x.dir === 'right';
      const size = across ? fw : fh;
      const sign = x.dir === 'right' || x.dir === 'down' ? 1 : -1;
      const n = sign * Math.round(size * t);
      const m = n - sign * size;
      clipTo(fx, fy, fw, fh, () => {
        drawOne(o, a, cw, ch, W, H, a.alpha, 'source-over', across ? n : 0, across ? 0 : n);
        drawOne(o, b, cw, ch, W, H, b.alpha, 'source-over', across ? m : 0, across ? 0 : m);
      });
      break;
    }
  }
  g.globalAlpha = Math.min(1, Math.max(0, x.trackAlpha));
  g.globalCompositeOperation = op;
  g.drawImage(o.canvas, 0, 0);
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
}

/** A clip's picture on a track at a frame, as a player has it. */
export interface TrackPicture {
  clip: Clip;
  sample: VideoSample | null;
  still: ImageBitmap | null;
}

/**
 * One picture track's layer at a frame, from the pictures of the clips there (one, or two during a
 * crossfade): how solid it is, its settings, and, during a crossfade, the transition. Shared by the
 * preview and the export. Null when no clip is there.
 */
export function trackLayer(track: Track, frame: number, pictures: readonly TrackPicture[]): Layer | null {
  const here = clipsOn(track, frame);
  const pic = (c: Clip) => pictures.find((x) => x.clip.id === c.id) ?? { clip: c, sample: null, still: null };
  if (here.length === 0) return null;
  const blend = blendOf(track);
  if (here.length === 1) {
    const p = pic(here[0]);
    return { sample: p.sample, still: p.still, alpha: layerAlpha(track, p.clip, frame), clip: p.clip, blend, frame, trackColour: track.colour };
  }
  const [a, b] = [pic(here[0]), pic(here[1])];
  const x = { start: b.clip.at, frames: clipEnd(a.clip) - b.clip.at };
  const tr = transitionOf(b.clip);
  return {
    sample: a.sample,
    still: a.still,
    alpha: clipAlpha(a.clip, frame),
    clip: a.clip,
    blend,
    frame,
    trackColour: track.colour,
    transition: {
      next: { sample: b.sample, still: b.still, alpha: clipAlpha(b.clip, frame), clip: b.clip, frame, trackColour: track.colour },
      kind: tr.kind,
      dir: tr.dir,
      t: transitionProgress(x, frame),
      trackAlpha: (track.opacity ?? 100) / 100,
    },
  };
}
/** A picture fade: black drawn over the frame, as see-through as the picture is bright (1: none). */
export function drawFade(g: Context2D, cw: number, ch: number, fade: number): void {
  if (fade >= 1) return;
  g.globalAlpha = 1 - Math.max(0, fade);
  fillBlack(g, cw, ch);
  g.globalAlpha = 1;
}
