// Titles (Muse; stop 2e, docs/Plan_Phase2.md section 2.5). A title is a clip with no media file:
// its text and look live in the project (project.ts `title`). It moves, trims, splits and fades
// like any other clip, and lasts 5 seconds at first. Pure functions, shared by the timeline, the
// Clip tab and the tests; drawing is in src/renderer/src/media/titles.ts, the same for the preview
// and the export.
//
// The colours here are part of the owner's content, not the app's look (build prompt, rule 8):
// this is the title palette, the one file the style rules leave alone.
import type { Project } from './project';
import { clipEnd, findClip, fps, placeClip, STILL_SECONDS, type Clip } from './timeline';
import { addTrack, isLocked, tracksOf } from './tracks';

export type Title = NonNullable<Clip['title']>;
export type TitleStyle = Title['style'];
export type TitleFont = Title['font'];
export type TitleAlign = Title['align'];

/** The title styles in the Titles tab, in order. */
export const TITLE_STYLES: readonly { id: TitleStyle; label: string; help: string }[] = [
  { id: 'plain', label: 'Plain', help: 'white text in the middle' },
  { id: 'heading', label: 'Heading', help: 'large, bold and centred' },
  { id: 'lower-third', label: 'Lower third', help: 'a name, and a line below it, near the bottom left' },
  { id: 'credits', label: 'Credits', help: 'lines that roll up the screen' },
];

export const TITLE_FONTS: readonly { id: TitleFont; label: string }[] = [
  { id: 'inter', label: 'Inter' },
  { id: 'inter-display', label: 'Inter Display' },
];

/** Every weight Inter and Inter Display come in. */
export const TITLE_WEIGHTS: readonly { id: number; label: string }[] = [
  { id: 100, label: 'Thin' },
  { id: 200, label: 'Extra light' },
  { id: 300, label: 'Light' },
  { id: 400, label: 'Regular' },
  { id: 500, label: 'Medium' },
  { id: 600, label: 'Semibold' },
  { id: 700, label: 'Bold' },
  { id: 800, label: 'Extra bold' },
  { id: 900, label: 'Black' },
];

export const TITLE_ALIGNS: readonly { id: TitleAlign; label: string }[] = [
  { id: 'left', label: 'Left' },
  { id: 'centre', label: 'Centre' },
  { id: 'right', label: 'Right' },
];

export const TITLE_SIZE_MIN = 8;
export const TITLE_SIZE_MAX = 1000;

/** The title palette: the starting colours. */
export const TITLE_WHITE = '#ffffff';
export const TITLE_BLACK = '#000000';

/** A new title of a style, for a frame `W` × `H`. Sizes are set for 1080 pixels high and scaled. */
export function newTitle(style: TitleStyle, W: number, H: number): Title {
  const k = H / 1080;
  const px = (v: number) => Math.max(TITLE_SIZE_MIN, Math.round(v * k));
  switch (style) {
    case 'heading':
      return { style, text: 'Heading', font: 'inter-display', weight: 700, size: px(120), colour: TITLE_WHITE, align: 'centre', x: Math.round(W / 2), y: Math.round(H / 2), outline: { colour: TITLE_BLACK, width: px(4) } };
    case 'lower-third':
      return {
        style,
        text: 'Name\nWhat they do',
        font: 'inter',
        weight: 600,
        size: px(56),
        colour: TITLE_WHITE,
        align: 'left',
        x: Math.round(W * 0.08),
        y: Math.round(H * 0.8),
        box: { colour: TITLE_BLACK, opacity: 60 },
      };
    case 'credits':
      return { style, text: 'Directed by\nYour name\n\nEdited with\nPixelPhantΩ Studio', font: 'inter', weight: 500, size: px(48), colour: TITLE_WHITE, align: 'centre', x: Math.round(W / 2), y: Math.round(H / 2) };
    default:
      return { style: 'plain', text: 'Title', font: 'inter', weight: 600, size: px(72), colour: TITLE_WHITE, align: 'centre', x: Math.round(W / 2), y: Math.round(H / 2) };
  }
}

/** A title's name on the timeline and in messages: its first line with something in it. */
export function titleName(t: Title): string {
  return t.text.split('\n').find((l) => l.trim())?.trim() || 'Title';
}

/** Credits roll up the screen over the clip's length; the other styles stay where they are. */
export const isRolling = (t: Title) => t.style === 'credits';

/**
 * Lower thirds draw the lines after the first smaller and lighter (a name, then what they do);
 * this is how much smaller.
 */
export const LOWER_THIRD_SECOND = 0.6;

/** The picture track a new title goes on: the highest one (drawn over everything else), or the one numbered `number`. */
export function titleTrack(p: Project, number?: number) {
  const v = tracksOf(p, 'video');
  return number ? v[number - 1] : v[v.length - 1];
}

/**
 * Adds a title of a style at `frame` (or the nearest clip edge) on picture track `number`, 5
 * seconds long. Later clips move along to make room, as for media. Without a track number, it goes
 * over everything: on the highest video track if that's free there, or else on a new video track
 * above it (so it never pushes your video along), as long as there's room for one more.
 */
export function insertTitle(p: Project, style: TitleStyle, frame: number, number?: number): { project: Project; clipId: string | null; at: number } {
  const length = Math.max(1, Math.round(STILL_SECONDS * fps(p)));
  let track = titleTrack(p, number);
  if (!number && track) {
    const at = Math.max(0, Math.round(frame));
    const busy = track.clips.some((c) => c.at < at + length && at < clipEnd(c));
    if (busy || track.lock) {
      const added = addTrack(p, 'video');
      if (added) {
        p = added.project;
        track = p.tracks.find((t) => t.id === added.id) ?? track;
      }
    }
  }
  if (!track) return { project: p, clipId: null, at: frame };
  const title = newTitle(style, p.settings.width, p.settings.height);
  return placeClip(p, track.id, frame, length, (id, at) => ({ id, title, in: 0, out: length, at }));
}

export type TitleChange = Partial<Omit<Title, 'outline' | 'box'>> & { outline?: Title['outline'] | null; box?: Title['box'] | null };

const clampInt = (v: number, lo: number, hi: number, fallback: number) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : fallback);

/**
 * Changes titles (not on locked tracks): any of their text and look. `outline` or `box` null takes
 * it away. Numbers are kept in range; the same project back when nothing changed.
 */
export function setTitle(p: Project, ids: Iterable<string>, change: TitleChange | ((t: Title) => TitleChange)): Project {
  const set = new Set([...ids].filter((id) => findClip(p, id)?.clip.title && !isLocked(p, id)));
  if (set.size === 0) return p;
  let changed = false;
  const tracks = p.tracks.map((t) => {
    if (!t.clips.some((c) => set.has(c.id))) return t;
    return {
      ...t,
      clips: t.clips.map((c) => {
        if (!set.has(c.id) || !c.title) return c;
        const now = c.title;
        const ch = typeof change === 'function' ? change(now) : change;
        const { outline, box, ...rest } = ch;
        const next: Title = { ...now, ...rest };
        next.text = next.text.slice(0, 10_000);
        next.size = clampInt(next.size, TITLE_SIZE_MIN, TITLE_SIZE_MAX, now.size);
        next.weight = clampInt(next.weight / 100, 1, 9, now.weight / 100) * 100;
        next.x = clampInt(next.x, -100_000, 100_000, now.x);
        next.y = clampInt(next.y, -100_000, 100_000, now.y);
        if (!/^#[0-9a-fA-F]{6}$/.test(next.colour)) next.colour = now.colour;
        if (outline === null) delete next.outline;
        else if (outline) next.outline = { colour: /^#[0-9a-fA-F]{6}$/.test(outline.colour) ? outline.colour : (now.outline?.colour ?? TITLE_BLACK), width: clampInt(outline.width, 1, 100, 1) };
        if (box === null) delete next.box;
        else if (box) next.box = { colour: /^#[0-9a-fA-F]{6}$/.test(box.colour) ? box.colour : (now.box?.colour ?? TITLE_BLACK), opacity: clampInt(box.opacity, 0, 100, 60) };
        if (JSON.stringify(next) === JSON.stringify(now)) return c;
        changed = true;
        return { ...c, title: next };
      }),
    };
  });
  return changed ? { ...p, tracks } : p;
}
