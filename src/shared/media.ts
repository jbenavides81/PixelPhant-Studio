// Media files: which kinds the app reads, and the small helpers both sides share.

export type MediaKind = 'video' | 'audio' | 'image' | 'lut';

export const MEDIA_EXTENSIONS: Record<MediaKind, readonly string[]> = {
  video: ['mp4', 'm4v', 'mov', 'webm', 'mkv'],
  audio: ['wav', 'mp3', 'm4a', 'aac', 'ogg', 'oga', 'opus', 'flac'],
  image: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'],
  /** LUTs (stop 3b): text files that change colours, used in a clip's colour settings. */
  lut: ['cube'],
};

const BY_EXTENSION = new Map<string, MediaKind>(
  (Object.entries(MEDIA_EXTENSIONS) as [MediaKind, readonly string[]][]).flatMap(([kind, exts]) => exts.map((e) => [e, kind] as const)),
);

export function extensionOf(filePath: string): string {
  const base = filePath.split(/[\\/]/).pop() ?? '';
  const dot = base.lastIndexOf('.');
  return dot > 0 ? base.slice(dot + 1).toLowerCase() : '';
}

/** The kind of media a file name suggests, or null if the app doesn't read that kind of file. */
export function kindOf(filePath: string): MediaKind | null {
  return BY_EXTENSION.get(extensionOf(filePath)) ?? null;
}

export function fileName(filePath: string): string {
  return filePath.split(/[\\/]/).pop() ?? filePath;
}

/** Pictures bigger than this aren't read (a 16K PNG is well under it). */
export const MAX_IMAGE_BYTES = 200 * 1024 * 1024;
/** The most a single read through the bridge may ask for. */
export const MAX_READ_BYTES = 64 * 1024 * 1024;

export interface FileFacts {
  path: string;
  exists: boolean;
  size: number;
  /** ISO time the file was last changed. */
  modified: string;
}

export type OpenMediaResult = { ok: true; handle: number; size: number } | { ok: false; message: string };

export interface ExplorerPlace {
  name: string;
  path: string;
  kind: 'folder' | 'drive';
}

export interface ExplorerEntry {
  name: string;
  path: string;
  kind: 'folder' | MediaKind | 'other';
  size: number;
  modified: string;
}

export type ExplorerListing =
  | { ok: true; folder: string; parent: string | null; entries: ExplorerEntry[]; hiddenCount: number; truncated: boolean }
  | { ok: false; folder: string; message: string };

/** The most entries one folder listing returns. */
export const MAX_LISTING = 3000;

/** "1.4 GB", "820 KB". */
export function sizeText(bytes: number): string {
  if (bytes < 1024) return `${bytes} bytes`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let v = bytes / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v >= 100 ? Math.round(v) : v.toFixed(1)} ${units[i]}`;
}

/** "1:05:03" or "4:07" for a length in seconds. */
export function durationText(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
}

/**
 * Timecode HH:MM:SS:FF for a time in seconds, at a frame rate. Rates like 29.97 count 30 frames
 * a second (non-drop-frame), so the frame part always runs 00 to 29.
 */
export function timecode(seconds: number, fps: number): string {
  const base = Math.max(1, Math.round(fps));
  const frames = Math.max(0, Math.floor(seconds * fps + 1e-6));
  const ff = frames % base;
  const total = Math.floor(frames / base);
  const hh = Math.floor(total / 3600);
  const mm = Math.floor((total % 3600) / 60);
  const ss = total % 60;
  return [hh, mm, ss, ff].map((n) => String(n).padStart(2, '0')).join(':');
}

const COMMON_RATES: readonly { num: number; den: number }[] = [
  { num: 24000, den: 1001 },
  { num: 24, den: 1 },
  { num: 25, den: 1 },
  { num: 30000, den: 1001 },
  { num: 30, den: 1 },
  { num: 48, den: 1 },
  { num: 50, den: 1 },
  { num: 60000, den: 1001 },
  { num: 60, den: 1 },
  { num: 100, den: 1 },
  { num: 120, den: 1 },
];

/**
 * A measured frame rate as an exact fraction: the closest common rate when it's within 0.05%
 * (30 and 29.97 are only 0.1% apart), else rounded to 1/1000.
 */
export function frameRateFraction(measured: number): { num: number; den: number } {
  if (!Number.isFinite(measured) || measured <= 0) return { num: 30, den: 1 };
  let best: { num: number; den: number } | null = null;
  let bestError = Infinity;
  for (const r of COMMON_RATES) {
    const error = Math.abs(measured - r.num / r.den) / (r.num / r.den);
    if (error < bestError) {
      best = r;
      bestError = error;
    }
  }
  if (best && bestError < 0.0005) return { ...best };
  return { num: Math.max(1, Math.round(measured * 1000)), den: 1000 };
}
