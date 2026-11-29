// Drawing titles (stop 2e, docs/Plan_Phase2.md section 2.5), the same way in the preview and the
// export (draw.ts asks for a title's picture here). A title is drawn into a see-through picture the
// size of the frame on the canvas, which then goes through the compositor like any other picture,
// so fades, opacity, transitions and blend modes work on it too.
//
// The fonts are Inter and Inter Display, every weight, from the font package the app already
// ships (inter-ui, SIL Open Font License 1.1). They load from the app's own files, never the
// internet, under their own names so the app's own Inter (two weights) is left as it is. Letters
// Inter doesn't have, such as emoji, come from Windows' own emoji font.
import i100 from '../../../../node_modules/inter-ui/web/Inter-Thin.woff2?url';
import i200 from '../../../../node_modules/inter-ui/web/Inter-ExtraLight.woff2?url';
import i300 from '../../../../node_modules/inter-ui/web/Inter-Light.woff2?url';
import i400 from '../../../../node_modules/inter-ui/web/Inter-Regular.woff2?url';
import i500 from '../../../../node_modules/inter-ui/web/Inter-Medium.woff2?url';
import i600 from '../../../../node_modules/inter-ui/web/Inter-SemiBold.woff2?url';
import i700 from '../../../../node_modules/inter-ui/web/Inter-Bold.woff2?url';
import i800 from '../../../../node_modules/inter-ui/web/Inter-ExtraBold.woff2?url';
import i900 from '../../../../node_modules/inter-ui/web/Inter-Black.woff2?url';
import d100 from '../../../../node_modules/inter-ui/display/InterDisplay-Thin.woff2?url';
import d200 from '../../../../node_modules/inter-ui/display/InterDisplay-ExtraLight.woff2?url';
import d300 from '../../../../node_modules/inter-ui/display/InterDisplay-Light.woff2?url';
import d400 from '../../../../node_modules/inter-ui/display/InterDisplay-Regular.woff2?url';
import d500 from '../../../../node_modules/inter-ui/display/InterDisplay-Medium.woff2?url';
import d600 from '../../../../node_modules/inter-ui/display/InterDisplay-SemiBold.woff2?url';
import d700 from '../../../../node_modules/inter-ui/display/InterDisplay-Bold.woff2?url';
import d800 from '../../../../node_modules/inter-ui/display/InterDisplay-ExtraBold.woff2?url';
import d900 from '../../../../node_modules/inter-ui/display/InterDisplay-Black.woff2?url';
import { clipEnd, type Clip } from '../../../shared/timeline';
import { isRolling, LOWER_THIRD_SECOND, type Title, type TitleFont } from '../../../shared/titles';

const FILES: readonly [TitleFont, number, string][] = [
  ['inter', 100, i100],
  ['inter', 200, i200],
  ['inter', 300, i300],
  ['inter', 400, i400],
  ['inter', 500, i500],
  ['inter', 600, i600],
  ['inter', 700, i700],
  ['inter', 800, i800],
  ['inter', 900, i900],
  ['inter-display', 100, d100],
  ['inter-display', 200, d200],
  ['inter-display', 300, d300],
  ['inter-display', 400, d400],
  ['inter-display', 500, d500],
  ['inter-display', 600, d600],
  ['inter-display', 700, d700],
  ['inter-display', 800, d800],
  ['inter-display', 900, d900],
];

export const FAMILY: Record<TitleFont, string> = { inter: 'PP Title Inter', 'inter-display': 'PP Title Inter Display' };

let loading: Promise<void> | null = null;

/** Loads every title font once (a few hundred kilobytes each, from the app's own files). Wait for it before drawing a title. */
export function titleFontsReady(): Promise<void> {
  loading ??= Promise.all(
    FILES.map(async ([font, weight, url]) => {
      const face = new FontFace(FAMILY[font], `url(${url})`, { weight: String(weight), style: 'normal' });
      document.fonts.add(await face.load());
    }),
  ).then(() => undefined);
  return loading;
}

/** Whether a project has any titles (so the players wait for the fonts first). */
export const hasTitles = (clips: Iterable<Clip>) => [...clips].some((c) => !!c.title);

export const fontOf = (font: TitleFont, weight: number, px: number) => `${weight} ${px}px "${FAMILY[font]}", "Segoe UI Emoji"`;

let measurer: OffscreenCanvasRenderingContext2D | null = null;
function measure(): OffscreenCanvasRenderingContext2D {
  measurer ??= new OffscreenCanvas(8, 8).getContext('2d')!;
  return measurer;
}

/** One line of a title, laid out, in project pixels. */
interface Line {
  text: string;
  size: number;
  weight: number;
  width: number;
}

/** A title's lines and the size of the block they make, in project pixels. */
export interface TitleLayout {
  lines: Line[];
  width: number;
  height: number;
  /** The space between lines, as a part of each line's size. */
  lead: number;
}

const LEAD = 1.25;

export function layoutTitle(t: Title): TitleLayout {
  const g = measure();
  const lines = t.text.split(/\r?\n/).map((text, i): Line => {
    const second = t.style === 'lower-third' && i > 0;
    const size = second ? Math.max(1, Math.round(t.size * LOWER_THIRD_SECOND)) : t.size;
    const weight = second ? 400 : t.weight;
    g.font = fontOf(t.font, weight, size);
    return { text, size, weight, width: text ? g.measureText(text).width : 0 };
  });
  return { lines, width: Math.max(0, ...lines.map((l) => l.width)), height: lines.reduce((h, l) => h + l.size * LEAD, 0), lead: LEAD };
}

/** The box behind a title's text reaches this far past it, as a part of the text's size. */
const PAD_X = 0.5;
const PAD_Y = 0.3;

/**
 * Where a title's text block is at a timeline frame, in project pixels: its left and top edges,
 * width and height, with the box's room around it when it has one. Credits roll from just below
 * the frame to just above it over the clip's length.
 */
export function titleRect(clip: Clip, frame: number, H: number, layout = layoutTitle(clip.title!)): { x: number; y: number; w: number; h: number } {
  const t = clip.title!;
  const padX = t.box ? t.size * PAD_X : 0;
  const padY = t.box ? t.size * PAD_Y : 0;
  const w = layout.width + 2 * padX;
  const h = layout.height + 2 * padY;
  let cy = t.y;
  if (isRolling(t)) {
    const len = clipEnd(clip) - clip.at;
    const k = len > 1 ? Math.min(1, Math.max(0, (frame - clip.at) / (len - 1))) : 0;
    cy = H + h / 2 - k * (H + h);
  }
  const left = t.align === 'left' ? t.x - padX : t.align === 'right' ? t.x - layout.width - padX : t.x - w / 2;
  return { x: left, y: cy - h / 2, w, h };
}

const cache = new Map<string, OffscreenCanvas>();

/**
 * A title's picture at a frame: see-through, `fw` × `fh` (the project's frame `W` × `H` as large as
 * it's drawn), with the text where the title puts it. Kept for reuse while nothing changes.
 */
export function titlePicture(clip: Clip, frame: number, fw: number, fh: number, W: number, H: number): OffscreenCanvas {
  const t = clip.title!;
  const key = JSON.stringify([t, fw, fh, W, H, isRolling(t) ? [frame - clip.at, clipEnd(clip) - clip.at] : 0]);
  const hit = cache.get(key);
  if (hit) return hit;
  const canvas = new OffscreenCanvas(Math.max(1, fw), Math.max(1, fh));
  const g = canvas.getContext('2d')!;
  const k = fw / W;
  const layout = layoutTitle(t);
  const r = titleRect(clip, frame, H, layout);
  g.scale(k, fh / H);
  if (t.box) {
    g.globalAlpha = t.box.opacity / 100;
    g.fillStyle = t.box.colour;
    g.fillRect(r.x, r.y, r.w, r.h);
    g.globalAlpha = 1;
  }
  const padY = t.box ? t.size * PAD_Y : 0;
  let y = r.y + padY;
  g.textBaseline = 'middle';
  g.textAlign = t.align === 'centre' ? 'center' : t.align;
  for (const line of layout.lines) {
    const mid = y + (line.size * layout.lead) / 2;
    y += line.size * layout.lead;
    if (!line.text) continue;
    g.font = fontOf(t.font, line.weight, line.size);
    if (t.outline) {
      // Drawn first and twice as wide, so the letters cover its inner half: the line shows outside them.
      g.lineJoin = 'round';
      g.lineWidth = t.outline.width * 2;
      g.strokeStyle = t.outline.colour;
      g.strokeText(line.text, t.x, mid);
    }
    g.fillStyle = t.colour;
    g.fillText(line.text, t.x, mid);
  }
  if (cache.size > 12) cache.delete(cache.keys().next().value!);
  cache.set(key, canvas);
  return canvas;
}
