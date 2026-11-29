import { useCallback, useEffect, useRef, useState } from 'react';
import { fileName, kindOf, type FileFacts } from '../../../shared/media';
import type { Project } from '../../../shared/project';
import type { Update } from '../App';
import { findByPath, folderOf, isUsed, nextMediaId, resolveRelative, samePath, stateOf, type MediaItem, type MediaState } from '../../../shared/projectMedia';
import { mediaEntry, probe } from '../media/probe';
import { thumbnail, waveform } from '../media/thumbs';

const api = window.pixelphant;

export interface MediaView {
  state: MediaState | 'checking';
  thumb: string | null;
  wave: Uint8Array | null;
}

export interface ImportReport {
  added: string[];
  skipped: { name: string; why: string }[];
}

/**
 * The project's media and what state each file is in now. Opening a project checks every file:
 * missing ones are looked for next to the project (as saved), and changed ones are flagged.
 */
export function useProjectMedia(
  project: Project,
  projectPath: string | null,
  update: Update,
  /** Bumped when the cache is cleared: thumbnails and waveforms are made again. */
  cacheGeneration = 0,
) {
  const [views, setViews] = useState<Record<string, MediaView>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const projectRef = useRef(project);
  projectRef.current = project;

  const setView = useCallback((id: string, patch: Partial<MediaView>) => {
    setViews((v) => ({ ...v, [id]: { ...(v[id] ?? { state: 'checking', thumb: null, wave: null }), ...patch } }));
  }, []);

  /** Thumbnails and waveforms, in the background. */
  const decorate = useCallback(
    (item: MediaItem) => {
      if (item.kind === 'video' || item.kind === 'image') void thumbnail(item.path, item.fingerprint, item.kind, item.duration).then((thumb) => setView(item.id, { thumb }));
      if (item.audio) void waveform(item.path, item.fingerprint).then((wave) => setView(item.id, { wave }));
    },
    [setView],
  );

  /** Checks every file against the disk. */
  const check = useCallback(async () => {
    const p = projectRef.current;
    if (p.media.length === 0) return;
    const facts = await api.fileFacts(p.media.map((m) => m.path));
    const byPath = new Map(facts.map((f) => [f.path, f]));
    // Missing files: try where they were relative to the project when it was saved.
    const moved: { id: string; path: string; facts: FileFacts }[] = [];
    if (projectPath) {
      const missing = p.media.filter((m) => !byPath.get(m.path)?.exists && m.relativePath);
      const candidates = missing.map((m) => ({ id: m.id, path: resolveRelative(folderOf(projectPath), m.relativePath) }));
      const found = await api.fileFacts(candidates.map((c) => c.path));
      candidates.forEach((c, i) => {
        const item = p.media.find((m) => m.id === c.id)!;
        if (found[i].exists && found[i].size === item.size) moved.push({ id: c.id, path: c.path, facts: found[i] });
      });
    }
    if (moved.length > 0) {
      update(
        (q) => ({ ...q, media: q.media.map((m) => (moved.find((x) => x.id === m.id) ? { ...m, path: moved.find((x) => x.id === m.id)!.path } : m)) }),
        `Found ${moved.length === 1 ? '1 file' : `${moved.length} files`} in the project's folder, where ${moved.length === 1 ? 'it' : 'they'} had moved with the project.`,
        // Not an undo step: it only brings the paths up to date.
        { history: false },
      );
    }
    for (const m of p.media) {
      const relocated = moved.find((x) => x.id === m.id);
      const state = relocated ? stateOf({ ...m, path: relocated.path }, relocated.facts) : stateOf(m, byPath.get(m.path));
      setView(m.id, { state });
      if (state === 'ready') decorate(relocated ? { ...m, path: relocated.path } : m);
    }
  }, [projectPath, update, decorate, setView]);

  // Check when a project is opened (or the list of files changes).
  const mediaKey = project.media.map((m) => `${m.id}:${m.path}:${m.size}`).join('|');
  useEffect(() => {
    void check();
  }, [mediaKey, check]);
  useEffect(() => {
    if (cacheGeneration === 0) return;
    setViews({});
    void check();
  }, [cacheGeneration]); // Only when the cache is cleared.

  /**
   * Adds files to the project. Files already in it, and files that can't be read, are listed as
   * skipped. `then` can make more of the same edit (placing the files on the timeline), so it's
   * one undo step.
   */
  const importPaths = useCallback(
    async (paths: string[], then?: (q: Project, added: MediaItem[]) => Project): Promise<ImportReport> => {
      const report: ImportReport = { added: [], skipped: [] };
      const unique = paths.filter((p, i) => paths.findIndex((q) => samePath(p, q)) === i);
      const added: MediaItem[] = [];
      for (const [n, path] of unique.entries()) {
        const name = fileName(path);
        setBusy(`Adding ${name} (${n + 1} of ${unique.length})…`);
        if (findByPath(projectRef.current, path) || added.some((a) => samePath(a.path, path))) {
          report.skipped.push({ name, why: 'It is already in the project.' });
          continue;
        }
        if (!kindOf(path)) {
          report.skipped.push({ name, why: "PixelPhantΩ Studio doesn't read this kind of file." });
          continue;
        }
        const [facts] = await api.fileFacts([path]);
        if (!facts.exists) {
          report.skipped.push({ name, why: "It isn't there any more." });
          continue;
        }
        if (facts.size === 0) {
          report.skipped.push({ name, why: 'The file is empty.' });
          continue;
        }
        const result = await probe(path);
        if (!result.ok) {
          report.skipped.push({ name, why: result.message });
          continue;
        }
        const fp = (await api.fingerprint(path)) ?? '';
        const id = nextMediaId({ ...projectRef.current, media: [...projectRef.current.media, ...added] });
        added.push(mediaEntry(id, path, facts.size, facts.modified, fp, result.info));
        report.added.push(name);
      }
      setBusy(null);
      if (added.length > 0 || then) {
        update((q) => {
          const next = added.length ? { ...q, media: [...q.media, ...added] } : q;
          return then ? then(next, added) : next;
        });
        for (const item of added) {
          setView(item.id, { state: 'ready' });
          decorate(item);
        }
      }
      return report;
    },
    [update, decorate, setView],
  );

  const remove = useCallback(
    (id: string) => {
      if (isUsed(projectRef.current, id)) return false;
      update((q) => ({ ...q, media: q.media.filter((m) => m.id !== id) }));
      return true;
    },
    [update],
  );

  /**
   * Points a missing or changed item at a file. The same file (same fingerprint) just relinks;
   * a different one is read again and replaces the record, keeping the id so clips follow it.
   */
  const relink = useCallback(
    async (id: string, path: string): Promise<{ ok: boolean; same: boolean; message?: string }> => {
      const item = projectRef.current.media.find((m) => m.id === id);
      if (!item) return { ok: false, same: false };
      const [facts] = await api.fileFacts([path]);
      const fp = await api.fingerprint(path);
      if (!facts.exists || !fp) return { ok: false, same: false, message: "That file couldn't be read." };
      const result = await probe(path);
      if (!result.ok) return { ok: false, same: false, message: result.message };
      const same = fp === item.fingerprint;
      const next = { ...mediaEntry(id, path, facts.size, facts.modified, fp, result.info) };
      update((q) => ({ ...q, media: q.media.map((m) => (m.id === id ? next : m)) }));
      setView(id, { state: 'ready', thumb: null, wave: null });
      decorate(next);
      return { ok: true, same };
    },
    [update, decorate, setView],
  );

  return { views, busy, importPaths, remove, relink, recheck: check };
}
