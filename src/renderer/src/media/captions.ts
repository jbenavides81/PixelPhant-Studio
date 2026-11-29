// Drawing captions (stop 3d, docs/Plan_Phase3.md sections 3.3 and 6.2): after every video track,
// on top, centred at the bottom (or the top) of the frame inside the title-safe area, in the caption
// track's style. The same code will draw burned-in captions in the export (stop 3e), so the two
// match. Bold (<b>) and slanted (<i>) parts are drawn as marked; a line too wide for the safe area
// is broken between words.
import { CAPTION_SAFE, captionRuns, wrapRuns, type CaptionRun, type CaptionStyle } from '../../../shared/captions';
import { slantedFont, slantedFontsReady } from './captionFonts';
import { FAMILY, fontOf, titleFontsReady } from './titles';

/** Whether a project has captions with text (so the preview waits for the fonts first). */
export const hasCaptions = (tracks: Iterable<{ kind: string; clips: { caption?: string }[] }>) => [...tracks].some((t) => t.kind === 'caption' && t.clips.some((c) => !!c.caption));

/** The fonts captions use: the title fonts, and their slanted faces. */
export function captionFontsReady(): Promise<void> {
  return Promise.all([titleFontsReady(), slantedFontsReady(FAMILY)]).then(() => undefined);
}

/** How much bolder a bold part is than the style's weight. */
const BOLDER = 300;
/** The space between lines, as a part of the size. */
const LEAD = 1.25;
/** The box behind each line reaches this far past it, as a part of the size. */
const PAD_X = 0.35;
const PAD_Y = 0.12;

const runFont = (s: CaptionStyle, r: CaptionRun, px: number) => {
  const upright = fontOf(s.font, r.bold ? Math.min(900, s.weight + BOLDER) : s.weight, px);
  return r.slant ? slantedFont(upright) : upright;
};

let measurer: OffscreenCanvasRenderingContext2D | null = null;
const measure = () => (measurer ??= new OffscreenCanvas(8, 8).getContext('2d')!);

export interface CaptionLine {
  runs: CaptionRun[];
  width: number;
}

/** A caption's lines, broken to fit the title-safe width of a frame `W` × `H`, in project pixels. */
export function layoutCaption(text: string, s: CaptionStyle, W: number): CaptionLine[] {
  const g = measure();
  const width = (r: CaptionRun) => {
    g.font = runFont(s, r, s.size);
    return g.measureText(r.text).width;
  };
  const safe = W * (1 - 2 * CAPTION_SAFE) - 2 * s.size * PAD_X;
  return wrapRuns(captionRuns(text), safe, width)
    .filter((runs) => runs.length > 0)
    .map((runs) => ({ runs, width: runs.reduce((w, r) => w + width(r), 0) }));
}

/** Where a caption's block of lines sits, in project pixels: its top, and each line's height. */
export function captionBlock(lines: number, s: CaptionStyle, H: number): { top: number; lineH: number } {
  const lineH = s.size * LEAD;
  const h = lines * lineH;
  const top = s.place === 'top' ? H * CAPTION_SAFE + s.size * PAD_Y : H * (1 - CAPTION_SAFE) - h - s.size * PAD_Y;
  return { top, lineH };
}

const cache = new Map<string, OffscreenCanvas>();

/**
 * A caption's picture: see-through, `fw` × `fh` (the project's frame `W` × `H` as large as it's
 * drawn), with the text where the style puts it. Kept for reuse while nothing changes.
 */
export function captionPicture(text: string, s: CaptionStyle, fw: number, fh: number, W: number, H: number): OffscreenCanvas {
  const key = JSON.stringify([text, s, fw, fh, W, H]);
  const hit = cache.get(key);
  if (hit) return hit;
  const canvas = new OffscreenCanvas(Math.max(1, fw), Math.max(1, fh));
  const g = canvas.getContext('2d')!;
  g.scale(fw / W, fh / H);
  const lines = layoutCaption(text, s, W);
  const { top, lineH } = captionBlock(lines.length, s, H);
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  lines.forEach((line, i) => {
    const mid = top + i * lineH + lineH / 2;
    const left = (W - line.width) / 2;
    if (s.box) {
      // A box behind each line, as most players draw captions. The boxes of two lines meet without
      // overlapping, so where they meet is no darker.
      const y0 = Math.round(mid - lineH / 2 - (i === 0 ? s.size * PAD_Y : 0));
      const y1 = Math.round(mid + lineH / 2 + (i === lines.length - 1 ? s.size * PAD_Y : 0));
      g.globalAlpha = s.box.opacity / 100;
      g.fillStyle = s.box.colour;
      g.fillRect(Math.round(left - s.size * PAD_X), y0, Math.round(line.width + 2 * s.size * PAD_X), y1 - y0);
      g.globalAlpha = 1;
    }
    let x = left;
    for (const r of line.runs) {
      g.font = runFont(s, r, s.size);
      if (s.outline) {
        // Drawn first and twice as wide, so the letters cover its inner half, as for titles.
        g.lineJoin = 'round';
        g.lineWidth = s.outline.width * 2;
        g.strokeStyle = s.outline.colour;
        g.strokeText(r.text, x, mid);
      }
      g.fillStyle = s.colour;
      g.fillText(r.text, x, mid);
      x += g.measureText(r.text).width;
    }
  });
  if (cache.size > 24) cache.delete(cache.keys().next().value!);
  cache.set(key, canvas);
  return canvas;
}
