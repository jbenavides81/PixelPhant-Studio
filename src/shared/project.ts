import { z } from 'zod';

// The project file (.pphant), format version 4 (Phase 0 plan, section 6). Version 2 added levels
// and fades (docs/Plan_Mixing.md); version 3 several tracks, each with a name, lock, show or hide
// (pictures) and pan (sound); version 4 picture layers: each picture clip's position, size, crop and
// opacity, and each picture track's opacity and blend mode; version 5 envelopes, points over time for
// a clip's volume, pan or opacity (docs/Plan_Phase2.md); version 6 crossfades: two clips on a track
// may overlap, and the later one says how it takes over; version 7 titles: a clip on a video track
// with a title (its text and look) instead of a media file; version 8 speed: a clip's speed and
// whether its sound keeps its pitch; version 9 colour: a picture clip's or a video track's
// exposure, contrast, saturation, temperature, tint and wheels (docs/Plan_Phase3.md); version 10
// LUTs: `.cube` files in the media list, and a LUT in colour settings; version 11 captions: caption
// tracks, each with a name, a language and a style, holding caption clips (their text). It's JSON:
// a list of edits that points at media files on disk. The app never changes those media files.
// Older projects open unchanged, with everything new at its default, and are saved as version 11.
//
// Times on the timeline (`in`, `out`, `at`) are whole frames at the project's frame rate, never
// seconds, so they can't drift. Frame rates are fractions: 29.97 is 30000/1001.

export const PROJECT_FORMAT = 'pixelphant-project';
export const PROJECT_VERSION = 11;
/** The most tracks of each kind (pictures, sound). */
export const MAX_TRACKS = 10;
/** The most caption tracks (stop 3d): one for each language. */
export const MAX_CAPTION_TRACKS = 4;
/** The longest a caption's text can be. */
export const MAX_CAPTION_TEXT = 1000;
export const PROJECT_EXTENSION = 'pphant';
/** A project file bigger than this isn't a project (thousands of clips are a few MB). */
export const MAX_PROJECT_BYTES = 50 * 1024 * 1024;

const id = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const frame = z.number().int().min(0).max(2 ** 31 - 1);
const rate = z.object({ num: z.number().int().min(1).max(1_000_000), den: z.number().int().min(1).max(1_000_000) }).strict();

const settingsSchema = z
  .object({
    width: z.number().int().min(16).max(8192).multipleOf(2),
    height: z.number().int().min(16).max(8192).multipleOf(2),
    frameRate: rate,
    sampleRate: z.union([z.literal(44100), z.literal(48000)]),
  })
  .strict();

const mediaSchema = z
  .object({
    id,
    /** A LUT (stop 3b) is a `.cube` file: no picture or sound of its own. */
    kind: z.enum(['video', 'audio', 'image', 'lut']),
    path: z.string().min(1).max(4096),
    relativePath: z.string().max(4096),
    size: z.number().int().min(0),
    modified: z.string().max(64),
    fingerprint: z.string().max(128),
    /** Seconds; null for pictures. */
    duration: z.number().min(0).max(1e7).nullable(),
    video: z
      .object({
        codec: z.string().max(64),
        width: z.number().int().min(1),
        height: z.number().int().min(1),
        frameRate: rate,
        /** Phones and screen recorders often record at an uneven rate. */
        variableRate: z.boolean().optional(),
      })
      .strict()
      .optional(),
    audio: z
      .object({ codec: z.string().max(64), channels: z.number().int().min(1).max(32), sampleRate: z.number().int().min(1) })
      .strict()
      .optional(),
    /** LUTs: which kind, and how many points. */
    lut: z.object({ dimension: z.enum(['1d', '3d']), size: z.number().int().min(2).max(65536) }).strict().optional(),
  })
  .strict();

/** A level in decibels: -60 is silent, 0 leaves the sound as it is, +12 is the most. */
const level = z.number().min(-60).max(12);
const percent = z.number().int().min(0).max(100);
const pixels = z.number().int().min(0).max(100_000);
/** An envelope: 1 to 1000 points (f: whole frames into the clip, in order; v: the value; s: the shape of the section starting there, none being straight). */
const envelope = (min: number, max: number) =>
  z
    .array(z.object({ f: frame, v: z.number().min(min).max(max), s: z.enum(['smooth', 'fast', 'slow', 'hold']).optional() }).strict())
    .min(1)
    .max(1000)
    .refine((pts) => pts.every((p, i) => i === 0 || p.f > pts[i - 1].f), { message: "an envelope's points must be in order, one to a frame" });
const colour = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const place = z.number().int().min(-100_000).max(100_000);
/**
 * A title (stop 2e, docs/Plan_Phase2.md section 2.5): its text and look. x and y are where it sits in
 * the frame, in project pixels: the middle of the text block up and down, and its left edge, middle
 * or right edge across, by its alignment. Size is the text's height in project pixels.
 */
const titleSchema = z
  .object({
    style: z.enum(['plain', 'heading', 'lower-third', 'credits']),
    text: z.string().max(10_000),
    font: z.enum(['inter', 'inter-display']),
    weight: z.number().int().min(100).max(900).multipleOf(100),
    size: z.number().int().min(8).max(1000),
    colour,
    align: z.enum(['left', 'centre', 'right']),
    x: place,
    y: place,
    /** A line around each letter. Missing means none. */
    outline: z.object({ colour, width: z.number().int().min(1).max(100) }).strict().optional(),
    /** A box behind the text. Missing means none. */
    box: z.object({ colour, opacity: percent }).strict().optional(),
  })
  .strict();

/**
 * A caption track's style (stop 3d, docs/Plan_Phase3.md section 3.3): one look for all its
 * captions. Size is the letters' height in project pixels. Missing means the usual style
 * (captions.ts DEFAULT_CAPTION_STYLE).
 */
const captionStyleSchema = z
  .object({
    font: z.enum(['inter', 'inter-display']),
    weight: z.number().int().min(100).max(900).multipleOf(100),
    size: z.number().int().min(8).max(1000),
    colour,
    outline: z.object({ colour, width: z.number().int().min(1).max(100) }).strict().optional(),
    box: z.object({ colour, opacity: percent }).strict().optional(),
    /** At the bottom of the frame (the usual place), or the top. */
    place: z.enum(['bottom', 'top']),
  })
  .strict();

const wheel = z
  .object({ level: z.number().int().min(-100).max(100).optional(), hue: z.number().int().min(0).max(359).optional(), amount: percent.optional() })
  .strict();
/** Colour settings (stop 3a, docs/Plan_Phase3.md section 2.1; colour.ts). Each missing value is at its default, which changes nothing. */
const colourSchema = z
  .object({
    exposure: z.number().min(-4).max(4).optional(),
    contrast: z.number().int().min(-100).max(100).optional(),
    saturation: z.number().int().min(0).max(200).optional(),
    temperature: z.number().int().min(-100).max(100).optional(),
    tint: z.number().int().min(-100).max(100).optional(),
    shadows: wheel.optional(),
    midtones: wheel.optional(),
    highlights: wheel.optional(),
    /** A LUT from the media list (stop 3b): its strength (missing: 100) and whether it goes before the rest (missing: after). */
    lut: z.object({ media: id, strength: percent.optional(), first: z.literal(true).optional() }).strict().optional(),
  })
  .strict();

const fade = z
  .object({ frames: z.number().int().min(1).max(2 ** 31 - 1), shape: z.enum(['smooth', 'linear', 'fast', 'slow']) })
  .strict();

const clipSchema = z
  .object({
    id,
    /** The media file it shows; a title or a caption has none. */
    media: id.optional(),
    /** A title clip: its text and look, instead of a media file (stop 2e). */
    title: titleSchema.optional(),
    /** A caption clip, on a caption track (stop 3d): its text, over one or two lines, with <b> and <i> marks. */
    caption: z.string().max(MAX_CAPTION_TEXT).optional(),
    in: frame,
    out: frame,
    at: frame,
    linkedTo: id.optional(),
    /** Sound clips: the clip's level. Missing means 0 dB. */
    gain: level.optional(),
    fadeIn: fade.optional(),
    fadeOut: fade.optional(),
    /** Pictures: where the picture's middle is, in project pixels. Missing means the middle of the frame. */
    position: z.object({ x: z.number().int().min(-100_000).max(100_000), y: z.number().int().min(-100_000).max(100_000) }).strict().optional(),
    /** Pictures: the size in percent, where 100 fits the frame. Missing means 100. */
    size: z.number().min(1).max(1000).optional(),
    /** Pictures: each edge cut in by this many of the picture's own pixels. Missing means none. */
    crop: z.object({ left: pixels, top: pixels, right: pixels, bottom: pixels }).strict().optional(),
    /** Pictures: how solid, 0 (not seen) to 100. Missing means 100. */
    opacity: percent.optional(),
    /** Points over time: volume (dB) and pan for sound, opacity (percent) for pictures. Missing means none. */
    envelopes: z
      .object({ volume: envelope(-60, 12).optional(), pan: envelope(-100, 100).optional(), opacity: envelope(0, 100).optional() })
      .strict()
      .optional(),
    /**
     * Speed, in percent (stop 2f): 25 to 400, to a tenth. Missing means 100. At another speed, frame
     * k of the clip shows the file at (in + k) × speed / 100 frames: the clip's times stay in whole
     * timeline frames, and only how far into its file it is changes.
     */
    speed: z
      .number()
      .min(25)
      .max(400)
      .refine((v) => Math.abs(v * 10 - Math.round(v * 10)) < 1e-9, { message: 'a speed is to a tenth of a percent' })
      .optional(),
    /** Pictures and titles: colour settings (stop 3a). Missing means none. */
    colour: colourSchema.optional(),
    /** Sound at another speed keeps its pitch unless this is false. Missing means it does. */
    keepPitch: z.literal(false).optional(),
    /**
     * The later clip of a crossfade (stop 2d): how it takes over from the clip it overlaps. Pictures:
     * the transition (missing: Dissolve) and, for Wipe and Push, the way it goes (missing: left).
     * Sound: the crossfade's shape (missing: equal power, which keeps the level steady).
     */
    transition: z
      .object({ kind: z.enum(['dip-black', 'dip-white', 'wipe', 'push']).optional(), dir: z.enum(['right', 'up', 'down']).optional(), curve: z.literal('straight').optional() })
      .strict()
      .optional(),
  })
  .strict()
  .refine((c) => Number(!!c.media) + Number(!!c.title) + Number(c.caption !== undefined) === 1, { message: 'a clip has a media file, a title or a caption: just one of them' })
  .refine((c) => c.out > c.in, { message: 'a clip must end after it starts' })
  .refine((c) => (c.fadeIn?.frames ?? 0) + (c.fadeOut?.frames ?? 0) <= c.out - c.in, { message: "a clip's fades are longer than the clip" });

const trackSchema = z
  .object({
    id,
    /** Pictures, sound, or captions (stop 3d). */
    kind: z.enum(['video', 'audio', 'caption']),
    clips: z.array(clipSchema),
    /** The name shown in its header. Missing means "Video 2", "Sound 1", "Captions 1" and so on, by its place. */
    name: z.string().min(1).max(40).optional(),
    /** Its clips can't be selected or changed. Missing means unlocked. */
    lock: z.boolean().optional(),
    /** Picture and caption tracks: hidden from the preview and the export. Missing means shown. */
    hidden: z.boolean().optional(),
    /** Sound tracks: the mixer's fader, mute and solo. Missing means 0 dB, on, not solo. */
    level: level.optional(),
    mute: z.boolean().optional(),
    solo: z.boolean().optional(),
    /** Sound tracks: left (-100) to right (100). Missing means the centre. */
    pan: z.number().int().min(-100).max(100).optional(),
    /** Picture tracks: how solid, 0 to 100. Missing means 100. */
    opacity: percent.optional(),
    /** Picture tracks: how they're laid over the tracks below. Missing means normal. */
    blend: z.enum(['add', 'multiply', 'screen']).optional(),
    /** Picture tracks: colour settings laid on after each clip's own (stop 3a). Missing means none. */
    colour: colourSchema.optional(),
    /** Caption tracks: the language, as a short code such as "en" or "pt-BR". Missing means not said. */
    language: z
      .string()
      .regex(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8}){0,2}$/)
      .optional(),
    /** Caption tracks: how its captions look. Missing means the usual style. */
    captionStyle: captionStyleSchema.optional(),
  })
  .strict();

export const projectSchema = z
  .object({
    format: z.literal(PROJECT_FORMAT),
    // Older versions are read as the current one: they just have nothing new set.
    version: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5), z.literal(6), z.literal(7), z.literal(8), z.literal(9), z.literal(10), z.literal(PROJECT_VERSION)]).transform((): typeof PROJECT_VERSION => PROJECT_VERSION),
    settings: settingsSchema,
    media: z.array(mediaSchema),
    tracks: z.array(trackSchema),
    /** The mixer's master fader. Missing means 0 dB. */
    master: z.object({ level }).strict().optional(),
  })
  .strict();

export type Project = z.infer<typeof projectSchema>;
export type ProjectSettings = Project['settings'];
export type FrameRate = ProjectSettings['frameRate'];

export interface ProjectPreset {
  id: string;
  label: string;
  width: number;
  height: number;
  frameRate: FrameRate;
}

/** The choices in New project. 1080p at 30 frames a second is the default. */
export const PROJECT_PRESETS: readonly ProjectPreset[] = [
  { id: '1080p30', label: '1080p, 30 frames a second', width: 1920, height: 1080, frameRate: { num: 30, den: 1 } },
  { id: '1080p60', label: '1080p, 60 frames a second', width: 1920, height: 1080, frameRate: { num: 60, den: 1 } },
  { id: '1080p2997', label: '1080p, 29.97 frames a second', width: 1920, height: 1080, frameRate: { num: 30000, den: 1001 } },
  { id: '1080p25', label: '1080p, 25 frames a second', width: 1920, height: 1080, frameRate: { num: 25, den: 1 } },
  { id: '1080p24', label: '1080p, 24 frames a second', width: 1920, height: 1080, frameRate: { num: 24, den: 1 } },
  { id: '4k30', label: '4K, 30 frames a second', width: 3840, height: 2160, frameRate: { num: 30, den: 1 } },
  { id: '4k60', label: '4K, 60 frames a second', width: 3840, height: 2160, frameRate: { num: 60, den: 1 } },
  { id: '720p30', label: '720p, 30 frames a second', width: 1280, height: 720, frameRate: { num: 30, den: 1 } },
  { id: 'vertical30', label: 'Vertical 1080 × 1920, 30 frames a second', width: 1080, height: 1920, frameRate: { num: 30, den: 1 } },
];

export const DEFAULT_PRESET = PROJECT_PRESETS[0];

export function newProject(preset: ProjectPreset = DEFAULT_PRESET): Project {
  return {
    format: PROJECT_FORMAT,
    version: PROJECT_VERSION,
    settings: { width: preset.width, height: preset.height, frameRate: { ...preset.frameRate }, sampleRate: 48000 },
    media: [],
    tracks: [
      { id: 'v1', kind: 'video', clips: [] },
      { id: 'a1', kind: 'audio', clips: [] },
    ],
  };
}

/** The preset matching a project's settings, if any. */
export function presetOf(settings: ProjectSettings): ProjectPreset | undefined {
  return PROJECT_PRESETS.find(
    (p) => p.width === settings.width && p.height === settings.height && p.frameRate.num === settings.frameRate.num && p.frameRate.den === settings.frameRate.den,
  );
}

/** "29.97", "30", "23.976". */
export function frameRateText(rate: FrameRate): string {
  const value = rate.num / rate.den;
  return Number.isInteger(value) ? String(value) : value.toFixed(3).replace(/0+$/, '');
}

export type ParseResult = { ok: true; project: Project } | { ok: false; problem: string; detail: string[] };

/**
 * Reads a project file's text. Never throws: a file that isn't a valid project gives a plain
 * message, and the first few details for the curious.
 */
export function parseProject(text: string): ParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, problem: "This file isn't a PixelPhantΩ Studio project, or it's damaged.", detail: ['It is not valid JSON.'] };
  }
  const head = raw as { format?: unknown; version?: unknown } | null;
  if (typeof head !== 'object' || head === null || head.format !== PROJECT_FORMAT) {
    return { ok: false, problem: "This file isn't a PixelPhantΩ Studio project.", detail: ['It has no project format marker.'] };
  }
  if (typeof head.version === 'number' && head.version > PROJECT_VERSION) {
    return {
      ok: false,
      problem: 'This project was made by a newer version of PixelPhantΩ Studio. Install the newer version to open it.',
      detail: [`Project format ${head.version}; this version reads format ${PROJECT_VERSION}.`],
    };
  }
  const parsed = projectSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      problem: "This project file is damaged, so it can't be opened. The file hasn't been changed.",
      detail: parsed.error.issues.slice(0, 5).map((i) => `${i.path.join('.') || 'file'}: ${i.message}`),
    };
  }
  const links = crossCheck(parsed.data);
  if (links.length > 0) {
    return { ok: false, problem: "This project file is damaged, so it can't be opened. The file hasn't been changed.", detail: links.slice(0, 5) };
  }
  return { ok: true, project: parsed.data };
}

/** All a caption clip has (stop 3d): no fades, levels, picture settings, speed or links. */
const CAPTION_KEYS = new Set(['id', 'caption', 'in', 'out', 'at']);

/** What the schema alone can't check: ids are unique, and clips point at things that exist. */
function crossCheck(p: Project): string[] {
  const problems: string[] = [];
  const mediaIds = new Set<string>();
  for (const m of p.media) {
    if (mediaIds.has(m.id)) problems.push(`media ${m.id} is listed twice`);
    mediaIds.add(m.id);
  }
  for (const kind of ['video', 'audio', 'caption'] as const) {
    const n = p.tracks.filter((t) => t.kind === kind).length;
    const most = kind === 'caption' ? MAX_CAPTION_TRACKS : MAX_TRACKS;
    if (n > most) problems.push(`there are ${n} ${kind} tracks; the most is ${most}`);
  }
  const trackIds = new Set<string>();
  const clipIds = new Map<string, string>();
  for (const t of p.tracks) {
    if (trackIds.has(t.id)) problems.push(`track ${t.id} is listed twice`);
    trackIds.add(t.id);
    if (t.kind === 'audio' && t.colour) problems.push(`track ${t.id} is sound, but has colour settings`);
    if (t.kind === 'caption') {
      if (t.colour || t.opacity !== undefined || t.blend || t.level !== undefined || t.mute !== undefined || t.solo !== undefined || t.pan !== undefined) problems.push(`track ${t.id} is captions, but has picture or sound settings`);
      // Captions never overlap: one at a time on a track.
      const cs = [...t.clips].sort((a, b) => a.at - b.at);
      for (let i = 1; i < cs.length; i++) if (cs[i].at < cs[i - 1].at + (cs[i - 1].out - cs[i - 1].in)) problems.push(`track ${t.id}: captions ${cs[i - 1].id} and ${cs[i].id} overlap`);
    } else if (t.language !== undefined || t.captionStyle) problems.push(`track ${t.id} isn't captions, but has a language or caption style`);
    const overlap = overlapProblem(t.clips);
    if (overlap) problems.push(`track ${t.id}: ${overlap}`);
    for (const c of t.clips) {
      if (clipIds.has(c.id)) problems.push(`clip ${c.id} is listed twice`);
      clipIds.set(c.id, t.id);
      if (c.media !== undefined && !mediaIds.has(c.media)) problems.push(`clip ${c.id} uses media ${c.media}, which isn't in the project`);
      if (c.title && t.kind !== 'video') problems.push(`clip ${c.id} is a title on a ${t.kind === 'audio' ? 'sound' : 'caption'} track`);
      if ((c.caption !== undefined) !== (t.kind === 'caption')) problems.push(c.caption !== undefined ? `clip ${c.id} is a caption on a ${t.kind === 'audio' ? 'sound' : 'video'} track` : `clip ${c.id} is on a caption track, but isn't a caption`);
      if (c.caption !== undefined && Object.keys(c).some((k) => !CAPTION_KEYS.has(k))) problems.push(`clip ${c.id} is a caption, but has other settings`);
      if (c.title && (c.speed !== undefined || c.keepPitch !== undefined)) problems.push(`clip ${c.id} is a title, but has a speed`);
      if (c.title && (c.position || c.size !== undefined || c.crop || c.linkedTo)) problems.push(`clip ${c.id} is a title, but has a picture's position, size, crop or link`);
      if (t.kind === 'audio' && (c.position || c.size !== undefined || c.crop || c.opacity !== undefined || c.envelopes?.opacity || c.colour)) problems.push(`clip ${c.id} is sound, but has picture settings`);
      if (t.kind === 'video' && (c.envelopes?.volume || c.envelopes?.pan)) problems.push(`clip ${c.id} is a picture, but has sound envelopes`);
      if (t.kind === 'audio' && (c.transition?.kind || c.transition?.dir)) problems.push(`clip ${c.id} is sound, but has a picture transition`);
      if (t.kind === 'video' && c.transition?.curve) problems.push(`clip ${c.id} is a picture, but has a sound crossfade shape`);
      for (const pts of Object.values(c.envelopes ?? {})) if (pts && pts[pts.length - 1].f > c.out - c.in) problems.push(`clip ${c.id} has an envelope point past its end`);
    }
  }
  const mediaKinds = new Map(p.media.map((m) => [m.id, m.kind]));
  for (const m of p.media) if ((m.kind === 'lut') !== !!m.lut || (m.kind === 'lut' && (m.video || m.audio || m.duration !== null))) problems.push(`media ${m.id} is ${m.kind === 'lut' ? 'a LUT without its details' : 'not a LUT, but has LUT details'}`);
  const lutCheck = (what: string, c: { colour?: { lut?: { media: string } } }) => {
    const l = c.colour?.lut;
    if (l && mediaKinds.get(l.media) !== 'lut') problems.push(`${what} uses LUT ${l.media}, which isn't a LUT in the project`);
  };
  for (const t of p.tracks) {
    lutCheck(`track ${t.id}`, t);
    for (const c of t.clips) {
      lutCheck(`clip ${c.id}`, c);
      if (c.media && mediaKinds.get(c.media) === 'lut') problems.push(`clip ${c.id} uses LUT ${c.media} as its media`);
    }
  }
  const kindOf = new Map(p.tracks.map((t) => [t.id, t.kind]));
  const byId = new Map(p.tracks.flatMap((t) => t.clips.map((c) => [c.id, c] as const)));
  const mediaKind = new Map(p.media.map((m) => [m.id, m.kind]));
  for (const c of byId.values()) if (c.speed !== undefined && c.media && mediaKind.get(c.media) === 'image') problems.push(`clip ${c.id} is a still picture, but has a speed`);
  for (const t of p.tracks) {
    for (const c of t.clips) {
      if (c.linkedTo === undefined) continue;
      const other = clipIds.get(c.linkedTo);
      if (other === undefined) problems.push(`clip ${c.id} is linked to clip ${c.linkedTo}, which doesn't exist`);
      // A picture is linked to its sound: one on a picture track, the other on a sound track.
      else if (kindOf.get(other) === t.kind) problems.push(`clip ${c.id} is linked to clip ${c.linkedTo}, on the same kind of track`);
      else if ((byId.get(c.linkedTo)?.speed ?? 100) !== (c.speed ?? 100)) problems.push(`clip ${c.id} and its linked clip ${c.linkedTo} play at different speeds`);
    }
  }
  return problems;
}

/**
 * What's wrong with how a track's clips overlap, if anything (stop 2d, docs/Plan_Phase2.md 2.4): two
 * clips may overlap (a crossfade), but never three at once and never one inside another, so each
 * overlap is a later clip starting before an earlier one ends and carrying on after it.
 */
export function overlapProblem(clips: readonly { id: string; at: number; in: number; out: number }[]): string | null {
  const cs = [...clips].sort((a, b) => a.at - b.at);
  const end = (c: (typeof cs)[number]) => c.at + (c.out - c.in);
  for (let i = 1; i < cs.length; i++) {
    const a = cs[i - 1];
    const b = cs[i];
    if (b.at < end(a) && (b.at === a.at || end(b) <= end(a))) return `${b.id} is inside ${a.id}`;
    if (i >= 2 && b.at < end(cs[i - 2])) return `${cs[i - 2].id}, ${a.id} and ${b.id} overlap at once`;
  }
  return null;
}

/** The file's text: stable key order and 2-space indents, so projects compare well in git. */
export function serializeProject(project: Project): string {
  const checked = projectSchema.parse(project);
  return `${JSON.stringify(checked, null, 2)}\n`;
}

/** The name shown for a project: its file name without the extension, or "Untitled project". */
export function projectName(filePath: string | null): string {
  if (!filePath) return 'Untitled project';
  const base = filePath.split(/[\\/]/).pop() ?? filePath;
  return base.replace(new RegExp(`\\.${PROJECT_EXTENSION}$`, 'i'), '');
}
