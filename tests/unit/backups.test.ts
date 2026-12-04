import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { backupDir, backupProject, isBackupOf, listBackups } from '../../src/main/backups';
import { backupFileName, BACKUPS_FOLDER, backupStamp, backupsToRemove, backupTime, projectBackups, safeName } from '../../src/shared/backups';
import { newProject, parseProject, serializeProject, type Project } from '../../src/shared/project';
import { applyChange, DEFAULT_SETTINGS, validateSettings, type Settings } from '../../src/shared/settings';

// Stop 4a: backups to a synced folder (docs/Plan_Phase4.md section 3). A copy of the project file
// each time it's saved with changes, the newest 20 kept, never anything else in the folder touched,
// and a missing folder never stopping a save.

const temp = () => mkdtempSync(path.join(tmpdir(), 'pp-backups-'));
const on = (folder: string, keep: Settings['backupsKeep'] = 20): Settings => ({ ...DEFAULT_SETTINGS, backupsOn: true, backupFolder: folder, backupsKeep: keep });

/** A project with a clip count we can tell apart. */
function projectWith(name: string): Project {
  const p = newProject();
  return { ...p, tracks: p.tracks.map((t, i) => (i === 0 ? { ...t, name } : t)) };
}
const textOf = (p: Project) => () => serializeProject(p);

describe('backup names', () => {
  it('names each copy after the project and the time it was saved, in an order that sorts', () => {
    const d = new Date(2026, 10, 30, 14, 5, 32);
    expect(backupStamp(d)).toBe('2026-11-30 14.05.32');
    expect(backupFileName('My film', d)).toBe('My film 2026-11-30 14.05.32.pphant');
    expect(backupTime('My film', 'My film 2026-11-30 14.05.32.pphant')?.getTime()).toBe(d.getTime());
  });

  it("keeps names Windows allows, Ω included", () => {
    expect(safeName('Summer trip Ω')).toBe('Summer trip Ω');
    expect(safeName('a<b>c:d"e/f\\g|h?i*j')).toBe('a_b_c_d_e_f_g_h_i_j');
    expect(safeName('trailing dots... ')).toBe('trailing dots');
    expect(safeName('')).toBe('Untitled project');
  });

  it("recognises only this project's backups: not another project's, not other files, not half-written ones", () => {
    const files = [
      'My film 2026-11-30 14.05.32.pphant',
      'My film 2026-11-30 15.00.00.pphant',
      'My film 2 2026-11-30 15.00.00.pphant',
      'My film 2026-11-30 15.00.01.pphant.pixelphant-saving',
      'My film 2026-13-40 15.00.00.pphant',
      'notes.txt',
      'README.txt',
    ];
    expect(projectBackups('My film', files).map((b) => b.name)).toEqual(['My film 2026-11-30 15.00.00.pphant', 'My film 2026-11-30 14.05.32.pphant']);
  });

  it('removes only the oldest backups beyond the number kept, and always keeps the newest', () => {
    const files = Array.from({ length: 25 }, (_, i) => backupFileName('Film', new Date(2026, 10, 1 + i, 9, 0, 0)));
    const remove = backupsToRemove('Film', [...files, 'other.pphant'], 20);
    expect(remove).toEqual(files.slice(0, 5).reverse());
    expect(backupsToRemove('Film', files, 0)).toHaveLength(24);
  });
});

describe('making backups', () => {
  it('does nothing when backups are off, or no folder is chosen', () => {
    const dir = temp();
    expect(backupProject({ ...on(dir), backupsOn: false }, path.join(dir, 'a.pphant'), textOf(newProject()))).toBeNull();
    expect(backupProject({ ...on(dir), backupFolder: '' }, path.join(dir, 'a.pphant'), textOf(newProject()))).toBeNull();
    expect(readdirSync(dir)).toEqual([]);
  });

  it('keeps a copy and a README, and a second save with nothing changed adds nothing', () => {
    const folder = temp();
    const projectPath = path.join(temp(), 'Summer trip Ω.pphant');
    const p = projectWith('One');
    const first = backupProject(on(folder), projectPath, textOf(p), new Date(2026, 10, 30, 14, 5, 32));
    const dir = path.join(folder, BACKUPS_FOLDER, 'Summer trip Ω');
    expect(first).toEqual({ ok: true, made: path.join(dir, 'Summer trip Ω 2026-11-30 14.05.32.pphant') });
    expect(readFileSync(path.join(folder, BACKUPS_FOLDER, 'README.txt'), 'utf8')).toContain("Your videos, sounds, pictures and LUT files aren't copied here");
    expect(backupProject(on(folder), projectPath, textOf(p), new Date(2026, 10, 30, 15, 0, 0))).toEqual({ ok: true, made: null });
    expect(readdirSync(dir)).toEqual(['Summer trip Ω 2026-11-30 14.05.32.pphant']);
  });

  it('opens as exactly the project saved', () => {
    const folder = temp();
    const p = projectWith('Exact');
    const r = backupProject(on(folder), path.join(temp(), 'Exact.pphant'), textOf(p));
    if (!r?.ok || !r.made) throw new Error('no backup');
    const back = parseProject(readFileSync(r.made, 'utf8'));
    expect(back.ok && back.project).toEqual(parseProject(serializeProject(p)).ok && (parseProject(serializeProject(p)) as { project: Project }).project);
  });

  it('keeps the newest 20, removing the oldest and nothing else in the folder', () => {
    const folder = temp();
    const projectPath = path.join(temp(), 'Film.pphant');
    const dir = backupDir(on(folder), projectPath);
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, 'my notes.txt'), 'mine');
    writeFileSync(path.join(dir, 'Film 2 2026-01-01 00.00.00.pphant'), 'another project');
    for (let i = 0; i < 21; i++) backupProject(on(folder), projectPath, textOf(projectWith(`v${i}`)), new Date(2026, 10, 30, 10, i, 0));
    const left = projectBackups('Film', readdirSync(dir));
    expect(left).toHaveLength(20);
    expect(left.at(-1)!.name).toBe('Film 2026-11-30 10.01.00.pphant');
    expect(existsSync(path.join(dir, 'my notes.txt'))).toBe(true);
    expect(existsSync(path.join(dir, 'Film 2 2026-01-01 00.00.00.pphant'))).toBe(true);
    // Fewer kept from now on.
    backupProject(on(folder, 5), projectPath, textOf(projectWith('last')), new Date(2026, 10, 30, 11, 0, 0));
    expect(projectBackups('Film', readdirSync(dir))).toHaveLength(5);
  });

  it('saves twice in the same second as two copies', () => {
    const folder = temp();
    const projectPath = path.join(temp(), 'Quick.pphant');
    const t = new Date(2026, 10, 30, 9, 0, 0);
    backupProject(on(folder), projectPath, textOf(projectWith('a')), t);
    backupProject(on(folder), projectPath, textOf(projectWith('b')), t);
    expect(projectBackups('Quick', readdirSync(backupDir(on(folder), projectPath))).map((b) => b.name)).toEqual(['Quick 2026-11-30 09.00.01.pphant', 'Quick 2026-11-30 09.00.00.pphant']);
  });

  it("says plainly when the folder isn't there, or can't be used, and never throws", () => {
    const gone = path.join(temp(), 'unplugged drive');
    const r = backupProject(on(gone), path.join(temp(), 'a.pphant'), textOf(newProject()));
    expect(r).toEqual({ ok: false, message: expect.stringContaining("The backup folder isn't there") });
    // A file where the project's backup folder should be.
    const folder = temp();
    mkdirSync(path.join(folder, BACKUPS_FOLDER));
    writeFileSync(path.join(folder, BACKUPS_FOLDER, 'Blocked'), 'a file, not a folder');
    const blocked = backupProject(on(folder), path.join(temp(), 'Blocked.pphant'), textOf(newProject()));
    expect(blocked?.ok).toBe(false);
    // The project's text failing to be made leaves nothing behind.
    const folder2 = temp();
    const failed = backupProject(on(folder2), path.join(temp(), 'Broken.pphant'), () => {
      throw new Error('bad');
    });
    expect(failed?.ok).toBe(false);
    expect(readdirSync(path.join(folder2, BACKUPS_FOLDER, 'Broken'))).toEqual([]);
  });
});

describe('listing and opening backups', () => {
  it('lists the backups newest first, with their clips, and opens only those', () => {
    const folder = temp();
    const projectPath = path.join(temp(), 'Listed.pphant');
    backupProject(on(folder), projectPath, textOf(projectWith('a')), new Date(2026, 10, 30, 9, 0, 0));
    backupProject(on(folder), projectPath, textOf(projectWith('b')), new Date(2026, 10, 30, 10, 0, 0));
    const list = listBackups(on(folder), projectPath);
    if (!list.ok) throw new Error(list.message);
    expect(list.items.map((b) => path.basename(b.path))).toEqual(['Listed 2026-11-30 10.00.00.pphant', 'Listed 2026-11-30 09.00.00.pphant']);
    expect(list.items[0].clips).toBe(0);
    expect(isBackupOf(on(folder), projectPath, list.items[0].path)).toBe(true);
    expect(isBackupOf(on(folder), projectPath, projectPath)).toBe(false);
    expect(isBackupOf(on(folder), projectPath, path.join(list.folder, '..', 'Other', 'Listed 2026-11-30 10.00.00.pphant'))).toBe(false);
    expect(listBackups({ ...on(folder), backupFolder: '' }, projectPath)).toEqual({ ok: false, message: expect.stringContaining('Backups are off') });
    expect(listBackups(on(folder), path.join(temp(), 'Never backed up.pphant'))).toEqual({ ok: true, folder: expect.any(String), items: [] });
  });
});

describe('backup settings', () => {
  it('are off at first, keep 20, and need a folder to be on', () => {
    expect(DEFAULT_SETTINGS).toMatchObject({ backupsOn: false, backupFolder: '', backupsKeep: 20 });
    expect(validateSettings({ backupsOn: true }).settings.backupsOn).toBe(false);
    expect(validateSettings({ backupsOn: true, backupFolder: 'D:\\Backups' }).settings).toMatchObject({ backupsOn: true, backupFolder: 'D:\\Backups' });
    expect(validateSettings({ backupsKeep: 7 }).problems).toEqual(['backupsKeep']);
    // The folder is only ever set by choosing it, never from the Settings screen's changes.
    expect(applyChange(DEFAULT_SETTINGS, { backupFolder: 'C:\\sneaky' } as never).backupFolder).toBe('');
    expect(applyChange({ ...DEFAULT_SETTINGS, backupFolder: 'D:\\B' }, { backupsOn: true, backupsKeep: 50 })).toMatchObject({ backupsOn: true, backupsKeep: 50 });
  });
});
