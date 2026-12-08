// Backups (stop 4a, docs/Plan_Phase4.md section 3): a copy of the project file each time it's
// saved with changes, kept in a folder you choose (one that OneDrive or Google Drive syncs, say).
// The plain rules: names, which copies are kept, and the README. The files are written by
// src/main/backups.ts.

/** The folder made inside the chosen folder. */
export const BACKUPS_FOLDER = 'PixelPhant Studio backups';
/** How many copies of each project are kept, at first, and the choices offered. */
export const DEFAULT_BACKUPS_KEEP = 20;
export const BACKUPS_KEEP_CHOICES = [5, 10, 20, 50, 100] as const;

const pad = (n: number) => String(n).padStart(2, '0');

/** "2026-11-30 14.05.32": a backup's time in its name, local time, sorting in order. */
export function backupStamp(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}.${pad(d.getMinutes())}.${pad(d.getSeconds())}`;
}

/** Characters Windows doesn't allow in a folder or file name, and ones at the end it drops. */
export function safeName(name: string): string {
  const clean = name
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .replace(/[. ]+$/, '')
    .trim();
  return clean.slice(0, 120) || 'Untitled project';
}

/** A backup's file name: "<project> 2026-11-30 14.05.32.pphant". */
export function backupFileName(project: string, d: Date): string {
  return `${safeName(project)} ${backupStamp(d)}.pphant`;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** When a file in a project's backup folder was made, if it's one of that project's backups; otherwise null. */
export function backupTime(project: string, fileName: string): Date | null {
  const m = new RegExp(`^${escape(safeName(project))} (\\d{4})-(\\d{2})-(\\d{2}) (\\d{2})\\.(\\d{2})\\.(\\d{2})\\.pphant$`, 'i').exec(fileName);
  if (!m) return null;
  const [y, mo, d, h, mi, s] = m.slice(1).map(Number);
  const date = new Date(y, mo - 1, d, h, mi, s);
  return Number.isNaN(date.getTime()) || date.getMonth() !== mo - 1 ? null : date;
}

/** A project's backups among the files in its folder, newest first. Other files are left out. */
export function projectBackups(project: string, fileNames: readonly string[]): { name: string; time: Date }[] {
  return fileNames
    .map((name) => ({ name, time: backupTime(project, name) }))
    .filter((b): b is { name: string; time: Date } => b.time !== null)
    .sort((a, b) => b.time.getTime() - a.time.getTime() || b.name.localeCompare(a.name));
}

/** The backups to delete so only the `keep` newest are left: never anything that isn't a backup of this project. */
export function backupsToRemove(project: string, fileNames: readonly string[], keep: number): string[] {
  return projectBackups(project, fileNames)
    .slice(Math.max(1, keep))
    .map((b) => b.name);
}

/** What the README in the backups folder says. Nothing about you or your projects. */
export const BACKUPS_README = `PixelPhant Studio backups
=========================

PixelPhant Studio keeps a copy of a project here each time it's saved with changes, one
folder for each project. Each copy is a whole project file (.pphant), named with the date and
time it was saved. The newest copies are kept; older ones are removed.

Your videos, sounds, pictures and LUT files aren't copied here: a project only points at them.

To open a copy: in PixelPhant Studio, choose File > Open a backup... (for the open project),
or File > Open project... and pick the copy. Save it somewhere else to keep working on it.

Please don't change the files here by hand.
`;
