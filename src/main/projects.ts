import { dialog, type BrowserWindow } from 'electron';
import { existsSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { OpenProjectResult, RecentProject, SaveProjectRequest, SaveProjectResult } from '../shared/api';
import { MAX_PROJECT_BYTES, parseProject, PROJECT_EXTENSION, projectName, serializeProject, type Project } from '../shared/project';
import { addRecent, removeRecent } from '../shared/settings';
import { backupProject } from './backups';
import { writeSafely } from './fileWrite';
import type { SettingsStore } from './settingsStore';

// Opening and saving project files. A project is JSON text, checked before it's used and before
// it's written. Media files are never touched here.

const FILTERS = [{ name: 'PixelPhantΩ Studio projects', extensions: [PROJECT_EXTENSION] }];

export async function openProjectDialog(win: BrowserWindow, store: SettingsStore): Promise<OpenProjectResult> {
  const result = await dialog.showOpenDialog(win, { title: 'Open a project', properties: ['openFile'], filters: FILTERS });
  if (result.canceled || result.filePaths.length === 0) return { ok: false, reason: 'cancelled' };
  return openProjectPath(result.filePaths[0], store);
}

export async function openProjectPath(filePath: string, store: SettingsStore): Promise<OpenProjectResult> {
  const result = await readProject(filePath);
  if (result.ok) remember(store, result.path);
  return result;
}

export async function readProject(filePath: string): Promise<OpenProjectResult> {
  const fail = (reason: 'not-found' | 'unreadable' | 'too-large' | 'not-project', message: string, detail: string[] = []): OpenProjectResult => ({
    ok: false,
    reason,
    path: String(filePath),
    message,
    detail,
  });
  if (typeof filePath !== 'string' || !path.isAbsolute(filePath)) return fail('unreadable', "That project couldn't be read.");
  if (path.extname(filePath).toLowerCase() !== `.${PROJECT_EXTENSION}`) {
    return fail('not-project', `Projects are .${PROJECT_EXTENSION} files. To add videos, open or create a project first.`);
  }
  if (!existsSync(filePath)) return fail('not-found', `This project isn't there any more: ${filePath}`);
  try {
    const stat = statSync(filePath);
    if (!stat.isFile()) return fail('unreadable', "That project couldn't be read.");
    if (stat.size > MAX_PROJECT_BYTES) return fail('too-large', "This file is far too big to be a project, so it wasn't opened.");
    const parsed = parseProject(await readFile(filePath, 'utf8'));
    if (!parsed.ok) return fail('not-project', parsed.problem, parsed.detail);
    return { ok: true, path: filePath, project: parsed.project };
  } catch {
    return fail('unreadable', "That project couldn't be read. Check that the file isn't open in another program.");
  }
}

export async function saveProject(win: BrowserWindow, store: SettingsStore, request: SaveProjectRequest): Promise<SaveProjectResult> {
  let target = request.saveAs || !request.path ? null : request.path;
  if (target === null) {
    const result = await dialog.showSaveDialog(win, {
      title: 'Save the project',
      defaultPath: request.path ?? (typeof request.suggest === 'string' && path.isAbsolute(request.suggest) ? request.suggest : `${projectName(null)}.${PROJECT_EXTENSION}`),
      filters: FILTERS,
    });
    if (result.canceled || !result.filePath) return { ok: false, reason: 'cancelled' };
    target = result.filePath;
    if (path.extname(target).toLowerCase() !== `.${PROJECT_EXTENSION}`) target = `${target}.${PROJECT_EXTENSION}`;
  }
  let text: string;
  let saved: Project;
  try {
    saved = withRelativePaths(request.project, path.dirname(target));
    text = serializeProject(saved);
  } catch {
    return { ok: false, reason: 'failed', message: "The project couldn't be saved because something in it isn't valid. Nothing was written." };
  }
  try {
    writeSafely(target, new TextEncoder().encode(text));
  } catch {
    return { ok: false, reason: 'failed', message: `The project couldn't be saved to ${target}. Check the folder exists and you can save there.` };
  }
  remember(store, target);
  // A copy in the backup folder, when backups are on (stop 4a). A failed backup never fails the save.
  const backup = backupProject(store.get(), target, (dir) => serializeProject(withRelativePaths(request.project, dir)));
  return { ok: true, path: target, project: saved, ...(backup ? { backup } : {}) };
}

/** Each media file's path relative to the project's folder, so a moved project folder still finds its media. */
export function withRelativePaths(project: Project, projectDir: string): Project {
  return {
    ...project,
    media: project.media.map((m) => {
      const rel = path.relative(projectDir, m.path);
      // A file on another drive has no relative path.
      return { ...m, relativePath: path.isAbsolute(rel) ? '' : rel };
    }),
  };
}

function remember(store: SettingsStore, filePath: string): void {
  const settings = store.get();
  if (settings.rememberRecent) store.set({ ...settings, recentProjects: addRecent(settings.recentProjects, filePath) });
}

export function recentProjects(store: SettingsStore): RecentProject[] {
  return store.get().recentProjects.map((p) => ({ path: p, name: projectName(p), folder: path.dirname(p), exists: existsSync(p) }));
}

export function forgetRecent(store: SettingsStore, filePath: string): RecentProject[] {
  const settings = store.get();
  store.set({ ...settings, recentProjects: removeRecent(settings.recentProjects, filePath) });
  return recentProjects(store);
}

export function clearRecent(store: SettingsStore): RecentProject[] {
  store.set({ ...store.get(), recentProjects: [], explorerFolder: '' });
  return recentProjects(store);
}
