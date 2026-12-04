import { app, dialog, type BrowserWindow } from 'electron';
import { createHash } from 'node:crypto';
import { existsSync, statSync } from 'node:fs';
import { open, readdir, stat, type FileHandle } from 'node:fs/promises';
import path from 'node:path';
import {
  kindOf,
  MAX_LISTING,
  MAX_READ_BYTES,
  MEDIA_EXTENSIONS,
  type ExplorerEntry,
  type ExplorerListing,
  type ExplorerPlace,
  type FileFacts,
  type OpenMediaResult,
} from '../shared/media';
import { isCaptionFile } from '../shared/captionFiles';

// The file bridge. Media files are only ever opened for reading, here in the main process, and
// handed to the sandboxed window in pieces (byte ranges) on request; all parsing and decoding
// happens in the window. Nothing here writes, moves or deletes a media file.

const ALL_MEDIA = Object.values(MEDIA_EXTENSIONS).flat();
export const MEDIA_FILTERS = [
  { name: 'Video, sound, pictures and LUTs', extensions: ALL_MEDIA },
  { name: 'Video', extensions: [...MEDIA_EXTENSIONS.video] },
  { name: 'Sound', extensions: [...MEDIA_EXTENSIONS.audio] },
  { name: 'Pictures', extensions: [...MEDIA_EXTENSIONS.image] },
  { name: 'LUTs', extensions: [...MEDIA_EXTENSIONS.lut] },
];

const handles = new Map<number, { file: FileHandle; size: number; path: string }>();
let nextHandle = 1;

const isAbsoluteString = (p: unknown): p is string => typeof p === 'string' && p.length < 4096 && path.isAbsolute(p);

export async function chooseMedia(win: BrowserWindow, title = 'Import media'): Promise<string[]> {
  const result = await dialog.showOpenDialog(win, { title, properties: ['openFile', 'multiSelections'], filters: MEDIA_FILTERS });
  return result.canceled ? [] : result.filePaths;
}

/** Captions > Import captions (stop 3d): one SRT or WebVTT file. */
export async function chooseCaptions(win: BrowserWindow): Promise<string | null> {
  const result = await dialog.showOpenDialog(win, { title: 'Import captions', properties: ['openFile'], filters: [{ name: 'Captions (SRT and WebVTT)', extensions: ['srt', 'vtt'] }] });
  return result.canceled || result.filePaths.length === 0 ? null : result.filePaths[0];
}

export async function chooseOne(win: BrowserWindow, title: string, defaultPath?: string): Promise<string | null> {
  const result = await dialog.showOpenDialog(win, { title, defaultPath, properties: ['openFile'], filters: MEDIA_FILTERS });
  return result.canceled || result.filePaths.length === 0 ? null : result.filePaths[0];
}

export function facts(paths: unknown): FileFacts[] {
  if (!Array.isArray(paths)) return [];
  return paths.slice(0, 10_000).map((p) => {
    if (!isAbsoluteString(p)) return { path: String(p), exists: false, size: 0, modified: '' };
    try {
      const s = statSync(p);
      if (!s.isFile()) return { path: p, exists: false, size: 0, modified: '' };
      return { path: p, exists: true, size: s.size, modified: s.mtime.toISOString() };
    } catch {
      return { path: p, exists: false, size: 0, modified: '' };
    }
  });
}

/** Opens a media file (or a caption file, stop 3d) for reading. Only files with a media or caption extension can be opened. */
export async function openMedia(filePath: unknown): Promise<OpenMediaResult> {
  if (!isAbsoluteString(filePath)) return { ok: false, message: "That file couldn't be read." };
  if (!kindOf(filePath) && !isCaptionFile(filePath)) return { ok: false, message: "PixelPhantΩ Studio doesn't read this kind of file." };
  try {
    const file = await open(filePath, 'r');
    const s = await file.stat();
    if (!s.isFile()) {
      await file.close();
      return { ok: false, message: "That isn't a file." };
    }
    const handle = nextHandle++;
    handles.set(handle, { file, size: s.size, path: filePath });
    return { ok: true, handle, size: s.size };
  } catch {
    return { ok: false, message: existsSync(filePath) ? "That file couldn't be read. Check it isn't open in another program." : "That file isn't there any more." };
  }
}

export async function readMedia(handle: unknown, start: unknown, end: unknown): Promise<Uint8Array> {
  const h = typeof handle === 'number' ? handles.get(handle) : undefined;
  if (!h) throw new Error('This file is no longer open.');
  if (typeof start !== 'number' || typeof end !== 'number' || !Number.isSafeInteger(start) || !Number.isSafeInteger(end)) throw new Error('Bad range');
  const from = Math.max(0, start);
  const to = Math.min(h.size, end);
  if (to <= from) return new Uint8Array(0);
  if (to - from > MAX_READ_BYTES) throw new Error('Range too large');
  const buffer = new Uint8Array(to - from);
  let done = 0;
  while (done < buffer.length) {
    const { bytesRead } = await h.file.read(buffer, done, buffer.length - done, from + done);
    if (bytesRead === 0) break;
    done += bytesRead;
  }
  return done === buffer.length ? buffer : buffer.subarray(0, done);
}

export async function closeMedia(handle: unknown): Promise<void> {
  const h = typeof handle === 'number' ? handles.get(handle) : undefined;
  if (!h) return;
  handles.delete(handle as number);
  await h.file.close().catch(() => undefined);
}

/** Closes every file the window has open inside a folder (the cache, before it's cleared). */
export async function closeMediaUnder(dir: string): Promise<void> {
  const root = path.resolve(dir).toLowerCase() + path.sep;
  for (const [handle, h] of [...handles]) {
    if (!path.resolve(h.path).toLowerCase().startsWith(root)) continue;
    handles.delete(handle);
    await h.file.close().catch(() => undefined);
  }
}

/** How many files the window has open now (for tests: none should be left open). */
export function openCount(): number {
  return handles.size;
}

/** The size plus a hash of the first and last megabyte: quick, and enough to tell files apart. */
export async function fingerprint(filePath: unknown): Promise<string | null> {
  if (!isAbsoluteString(filePath)) return null;
  let file: FileHandle | null = null;
  try {
    file = await open(filePath, 'r');
    const { size } = await file.stat();
    const chunk = 1024 * 1024;
    const hash = createHash('sha256').update(String(size));
    const head = new Uint8Array(Math.min(chunk, size));
    await file.read(head, 0, head.length, 0);
    hash.update(head);
    if (size > chunk) {
      const tail = new Uint8Array(Math.min(chunk, size - chunk));
      await file.read(tail, 0, tail.length, size - tail.length);
      hash.update(tail);
    }
    return hash.digest('hex').slice(0, 32);
  } catch {
    return null;
  } finally {
    await file?.close().catch(() => undefined);
  }
}

// ---- the Explorer tab: read-only folder listings ----

export function places(): ExplorerPlace[] {
  const out: ExplorerPlace[] = [];
  const named: [string, Parameters<typeof app.getPath>[0]][] = [
    ['Videos', 'videos'],
    ['Pictures', 'pictures'],
    ['Music', 'music'],
    ['Desktop', 'desktop'],
    ['Downloads', 'downloads'],
    ['Documents', 'documents'],
  ];
  for (const [name, key] of named) {
    try {
      const p = app.getPath(key);
      if (existsSync(p)) out.push({ name, path: p, kind: 'folder' });
    } catch {
      // Not every PC has every folder.
    }
  }
  for (let c = 65; c <= 90; c++) {
    const root = `${String.fromCharCode(c)}:\\`;
    if (existsSync(root)) out.push({ name: `${String.fromCharCode(c)}: drive`, path: root, kind: 'drive' });
  }
  return out;
}

export async function listFolder(folder: unknown, showAll: unknown): Promise<ExplorerListing> {
  if (!isAbsoluteString(folder)) return { ok: false, folder: String(folder), message: "That folder couldn't be opened." };
  const dir = path.resolve(folder);
  let names;
  try {
    names = await readdir(dir, { withFileTypes: true });
  } catch {
    return { ok: false, folder: dir, message: existsSync(dir) ? "That folder couldn't be opened. Windows may not allow it." : "That folder isn't there any more." };
  }
  const entries: ExplorerEntry[] = [];
  let hiddenCount = 0;
  for (const d of names) {
    if (d.name.startsWith('.') || d.name.startsWith('$') || /^(desktop\.ini|thumbs\.db)$/i.test(d.name)) continue;
    const full = path.join(dir, d.name);
    if (d.isDirectory()) {
      entries.push({ name: d.name, path: full, kind: 'folder', size: 0, modified: '' });
      continue;
    }
    if (!d.isFile()) continue;
    const kind = kindOf(d.name);
    if (!kind && showAll !== true) {
      hiddenCount++;
      continue;
    }
    entries.push({ name: d.name, path: full, kind: kind ?? 'other', size: 0, modified: '' });
  }
  entries.sort((a, b) => (a.kind === 'folder') !== (b.kind === 'folder') ? (a.kind === 'folder' ? -1 : 1) : a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
  const truncated = entries.length > MAX_LISTING;
  const shown = entries.slice(0, MAX_LISTING);
  await Promise.all(
    shown
      .filter((e) => e.kind !== 'folder')
      .map(async (e) => {
        try {
          const s = await stat(e.path);
          e.size = s.size;
          e.modified = s.mtime.toISOString();
        } catch {
          // Listed without size if it can't be read.
        }
      }),
  );
  const parent = path.dirname(dir);
  return { ok: true, folder: dir, parent: parent === dir ? null : parent, entries: shown, hiddenCount, truncated };
}
