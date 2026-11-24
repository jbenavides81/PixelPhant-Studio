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

/** A picture fade: black drawn over the frame, as see-through as the picture is bright (1: none). */
export function drawFade(g: Context2D, cw: number, ch: number, fade: number): void {
  if (fade >= 1) return;
  g.globalAlpha = 1 - Math.max(0, fade);
  fillBlack(g, cw, ch);
  g.globalAlpha = 1;
}
