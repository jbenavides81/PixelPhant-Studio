import type { VideoSample } from 'mediabunny';
import { FRAME_BLACK } from '../../../shared/frame';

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

/** One picture track's picture at a frame: a video frame or a still, and how bright it is (fades). */
export interface Layer {
  sample: VideoSample | null;
  still: ImageBitmap | null;
  /** 1 as it is, 0 not seen. A fade on the bottom layer fades to black; on a higher one, to the layers below. */
  alpha: number;
}

/**
 * The timeline's picture: black, then each layer from the bottom up, fitted, as see-through as
 * its fade says. Around a picture of another shape, the layers below show (black at the bottom).
 * With one layer this is exactly the single picture with its fade to black.
 */
export function drawLayers(g: Context2D, cw: number, ch: number, layers: readonly Layer[]): void {
  // Layers under a full-frame layer at full brightness can't be seen, so they aren't drawn.
  let from = 0;
  let covered = false;
  for (let i = layers.length - 1; i >= 0; i--) {
    const l = layers[i];
    const w = l.sample?.displayWidth ?? l.still?.width;
    const h = l.sample?.displayHeight ?? l.still?.height;
    if (l.alpha < 1 || !w || !h) continue;
    const [x, y, dw, dh] = fitRect(w, h, cw, ch);
    if (x === 0 && y === 0 && dw === cw && dh === ch) {
      from = i;
      covered = true;
      break;
    }
  }
  // Black only where it can show: a full-frame picture at full brightness covers it.
  if (!covered) fillBlack(g, cw, ch);
  for (const l of layers.slice(from)) {
    if (l.alpha <= 0 || (!l.sample && !l.still)) continue;
    g.globalAlpha = Math.min(1, l.alpha);
    if (l.sample) {
      const [x, y, w, h] = fitRect(l.sample.displayWidth, l.sample.displayHeight, cw, ch);
      l.sample.draw(g, x, y, w, h);
    } else if (l.still) {
      const [x, y, w, h] = fitRect(l.still.width, l.still.height, cw, ch);
      g.drawImage(l.still, x, y, w, h);
    }
    g.globalAlpha = 1;
  }
}

/** A picture fade: black drawn over the frame, as see-through as the picture is bright (1: none). */
export function drawFade(g: Context2D, cw: number, ch: number, fade: number): void {
  if (fade >= 1) return;
  g.globalAlpha = 1 - Math.max(0, fade);
  fillBlack(g, cw, ch);
  g.globalAlpha = 1;
}
