import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { BackupItem, BackupList, BackupResult } from '../shared/api';
import { backupFileName, BACKUPS_FOLDER, BACKUPS_README, backupsToRemove, projectBackups, safeName } from '../shared/backups';
import { MAX_PROJECT_BYTES, parseProject, projectName } from '../shared/project';
import type { Settings } from '../shared/settings';
import { allClips } from '../shared/timeline';
import { writeSafely } from './fileWrite';

// Backups (stop 4a, docs/Plan_Phase4.md section 3). After a project is saved, a copy goes into
// "<chosen folder>\PixelPhant Studio backups\<project name>\", if it changed since the newest copy
// there. Only the project file is copied, never media. Every copy is written under a temporary
// name first, then renamed, and only this project's own backups are ever removed.

/** The folder holding one project's backups. */
export function backupDir(settings: Settings, projectPath: string): string {
  return path.join(settings.backupFolder, BACKUPS_FOLDER, safeName(projectName(projectPath)));
}

/** A failure, in plain words. */
function why(error: unknown, folder: string): string {
  const code = (error as { code?: string })?.code;
  if (code === 'ENOSPC') return `The drive with the backup folder is full (${folder}).`;
  if (code === 'EACCES' || code === 'EPERM' || code === 'EROFS') return `The backup folder can't be written to (${folder}). Check you can save files there, or choose another folder in Settings.`;
  return `The backup folder couldn't be used (${folder}). Choose another folder in Settings if this keeps happening.`;
}

/**
 * Keeps a backup of a project just saved at `projectPath`. `textFor(dir)` gives the project's
 * text with its media paths relative to `dir` (so the copy also finds media by itself, opened
 * from where it is). Null when backups are off.
 */
export function backupProject(settings: Settings, projectPath: string, textFor: (dir: string) => string, now = new Date()): BackupResult | null {
  if (!settings.backupsOn || !settings.backupFolder) return null;
  const folder = settings.backupFolder;
  try {
    if (!existsSync(folder) || !statSync(folder).isDirectory()) {
      return { ok: false, message: `The backup folder isn't there: ${folder}. If it's on a drive that's unplugged, plug it in; or choose another folder in Settings.` };
    }
    const dir = backupDir(settings, projectPath);
    mkdirSync(dir, { recursive: true });
    const readme = path.join(folder, BACKUPS_FOLDER, 'README.txt');
    if (!existsSync(readme)) writeFileSync(readme, BACKUPS_README.replace(/\n/g, '\r\n'));
    const text = textFor(dir);
    const name = projectName(projectPath);
    const files = readdirSync(dir);
    // Only when it changed: the newest copy is the only one ever read.
    const newest = projectBackups(name, files)[0];
    if (newest) {
      try {
        if (readFileSync(path.join(dir, newest.name), 'utf8') === text) return { ok: true, made: null };
      } catch {
        // Unreadable: a new copy is made.
      }
    }
    let when = now;
    while (existsSync(path.join(dir, backupFileName(name, when)))) when = new Date(when.getTime() + 1000);
    const target = path.join(dir, backupFileName(name, when));
    writeSafely(target, new TextEncoder().encode(text));
    for (const old of backupsToRemove(name, [...files, path.basename(target)], settings.backupsKeep)) rmSync(path.join(dir, old), { force: true });
    return { ok: true, made: target };
  } catch (error) {
    return { ok: false, message: why(error, folder) };
  }
}

/** The backups of the project at `projectPath`, newest first, each with when it was saved and how many clips it has. */
export function listBackups(settings: Settings, projectPath: string): BackupList {
  if (!settings.backupFolder) return { ok: false, message: 'Backups are off. Turn them on in Settings, under Backups, and choose a folder.' };
  const dir = backupDir(settings, projectPath);
  const name = projectName(projectPath);
  let files: string[];
  try {
    files = existsSync(dir) ? readdirSync(dir) : [];
  } catch (error) {
    return { ok: false, message: why(error, settings.backupFolder) };
  }
  const items: BackupItem[] = [];
  for (const b of projectBackups(name, files)) {
    const p = path.join(dir, b.name);
    let clips: number | null = null;
    try {
      if (statSync(p).size <= MAX_PROJECT_BYTES) {
        const parsed = parseProject(readFileSync(p, 'utf8'));
        if (parsed.ok) clips = allClips(parsed.project).length;
      }
    } catch {
      // Listed, but its clips aren't counted.
    }
    items.push({ path: p, savedAt: b.time.toISOString(), clips });
  }
  return { ok: true, folder: dir, items };
}

/** Whether `filePath` is one of this project's backups in the backup folder (the only ones "Open a backup" opens). */
export function isBackupOf(settings: Settings, projectPath: string, filePath: string): boolean {
  if (!settings.backupFolder) return false;
  const dir = backupDir(settings, projectPath);
  return path.resolve(path.dirname(filePath)).toLowerCase() === path.resolve(dir).toLowerCase() && projectBackups(projectName(projectPath), [path.basename(filePath)]).length === 1;
}

/** OneDrive's folder, when Windows says there is one (Plan_Phase4.md, C1). */
export function oneDriveFolder(): string | null {
  for (const key of ['OneDrive', 'OneDriveConsumer', 'OneDriveCommercial']) {
    const p = process.env[key];
    try {
      if (p && path.isAbsolute(p) && statSync(p).isDirectory()) return p;
    } catch {
      // Not there.
    }
  }
  return null;
}
