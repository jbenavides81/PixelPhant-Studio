// Pure helpers for a project's media list: ids, paths, and what state each file is in.
import type { FileFacts } from './media';
import type { Project } from './project';

export type MediaItem = Project['media'][number];

/** "m1", "m2"… one more than the highest in use. */
export function nextMediaId(project: Project): string {
  let max = 0;
  for (const m of project.media) {
    const n = /^m(\d+)$/.exec(m.id);
    if (n) max = Math.max(max, Number(n[1]));
  }
  return `m${max + 1}`;
}

export const samePath = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export function findByPath(project: Project, path: string): MediaItem | undefined {
  return project.media.find((m) => samePath(m.path, path));
}

/** Whether any clip on the timeline uses this media (then it can't be removed): as its file, or as a clip's or track's LUT. */
export function isUsed(project: Project, mediaId: string): boolean {
  return project.tracks.some((t) => t.colour?.lut?.media === mediaId || t.clips.some((c) => c.media === mediaId || c.colour?.lut?.media === mediaId));
}

/** The LUTs used by clips and tracks that are shown (hidden tracks aren't in the export). */
export function lutsUsed(project: Project, { shownOnly = false } = {}): Set<string> {
  const out = new Set<string>();
  for (const t of project.tracks) {
    if (shownOnly && t.hidden) continue;
    if (t.colour?.lut) out.add(t.colour.lut.media);
    for (const c of t.clips) if (c.colour?.lut) out.add(c.colour.lut.media);
  }
  return out;
}

/** The folder a Windows path is in. */
export function folderOf(path: string): string {
  const i = Math.max(path.lastIndexOf('\\'), path.lastIndexOf('/'));
  return i <= 0 ? path : path.slice(0, i === 2 && path[1] === ':' ? 3 : i);
}

/** Joins a relative path onto a folder, resolving "..", for Windows paths. */
export function resolveRelative(folder: string, relative: string): string {
  const parts = folder.replace(/\//g, '\\').split('\\').filter((p, i) => p !== '' || i === 0);
  for (const piece of relative.replace(/\//g, '\\').split('\\')) {
    if (piece === '' || piece === '.') continue;
    if (piece === '..') {
      if (parts.length > 1) parts.pop();
    } else parts.push(piece);
  }
  const joined = parts.join('\\');
  return /^[A-Za-z]:$/.test(joined) ? `${joined}\\` : joined;
}

export type MediaState =
  /** There and unchanged. */
  | 'ready'
  /** Not at its path (or its path next to the project). */
  | 'offline'
  /** There, but its size or date changed since it was added: never used silently. */
  | 'changed';

/** Compares a media item with what's on disk now. */
export function stateOf(item: MediaItem, facts: FileFacts | undefined): MediaState {
  if (!facts?.exists) return 'offline';
  if (facts.size !== item.size || (item.modified && facts.modified && facts.modified !== item.modified)) return 'changed';
  return 'ready';
}
