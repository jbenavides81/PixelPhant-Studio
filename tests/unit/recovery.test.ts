import { mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { RecoveryStore } from '../../src/main/recovery';
import { newProject, PROJECT_FORMAT, type Project } from '../../src/shared/project';
import { clipCount, isRecoveryId, parseRecovery, serializeRecovery } from '../../src/shared/recovery';

const ID = '3f2b8c1e-0d4a-4b7e-9c61-2a5f7e9d0b13';
const ID2 = '8a1c2d3e-4f50-4617-a829-3b4c5d6e7f80';

function withClips(): Project {
  const p = newProject();
  return {
    ...p,
    media: [
      { id: 'm1', kind: 'video', path: 'C:\\media\\a.mp4', relativePath: '', size: 10, modified: '2026-11-01T00:00:00.000Z', fingerprint: 'abc', duration: 10 },
    ],
    tracks: [
      { id: 'v1', kind: 'video', clips: [{ id: 'c1', media: 'm1', in: 0, out: 30, at: 0, linkedTo: 'c2' }] },
      { id: 'a1', kind: 'audio', clips: [{ id: 'c2', media: 'm1', in: 0, out: 30, at: 0, linkedTo: 'c1', gain: -6 }] },
    ],
  };
}

const dirs: string[] = [];
function tempDir(): string {
  const d = mkdtempSync(path.join(tmpdir(), 'pixelphant-recovery-'));
  dirs.push(d);
  return d;
}
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe('recovery copies: the file format', () => {
  it('round-trips a project, with where it was saved and when', () => {
    const project = withClips();
    const text = serializeRecovery({ savedAt: '2026-11-23T10:00:00.000Z', projectPath: 'C:\\work\\film.pphant', project });
    const back = parseRecovery(text);
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(back.copy.project).toEqual(project);
    expect(back.copy.projectPath).toBe('C:\\work\\film.pphant');
    expect(back.copy.savedAt).toBe('2026-11-23T10:00:00.000Z');
    expect(clipCount(back.copy.project)).toBe(2);
  });

  it('keeps an untitled project untitled', () => {
    const back = parseRecovery(serializeRecovery({ savedAt: '2026-11-23T10:00:00.000Z', projectPath: null, project: newProject() }));
    expect(back.ok && back.copy.projectPath).toBe(null);
  });

  it('never writes an invalid project', () => {
    const bad = { ...newProject(), tracks: [{ id: 'v1', kind: 'video', clips: [{ id: 'c1', media: 'missing', in: 5, out: 2, at: 0 }] }] } as unknown as Project;
    expect(() => serializeRecovery({ savedAt: '2026-11-23T10:00:00.000Z', projectPath: null, project: bad })).toThrow();
  });

  it('a damaged copy gives a plain message and never throws', () => {
    const good = serializeRecovery({ savedAt: '2026-11-23T10:00:00.000Z', projectPath: null, project: withClips() });
    const cases = [
      '',
      'not json',
      good.slice(0, good.length / 2),
      JSON.stringify({ format: 'something-else' }),
      JSON.stringify({ format: 'pixelphant-recovery', version: 1, savedAt: 'yesterday', projectPath: null, project: newProject() }),
      JSON.stringify({ format: 'pixelphant-recovery', version: 1, savedAt: '2026-11-23T10:00:00.000Z', projectPath: 42, project: newProject() }),
      JSON.stringify({ format: 'pixelphant-recovery', version: 1, savedAt: '2026-11-23T10:00:00.000Z', projectPath: null, project: { format: PROJECT_FORMAT } }),
      JSON.stringify({ format: 'pixelphant-recovery', version: 2, savedAt: '2026-11-23T10:00:00.000Z', projectPath: null, project: newProject() }),
    ];
    for (const text of cases) {
      const r = parseRecovery(text);
      expect(r.ok, text.slice(0, 40)).toBe(false);
      if (!r.ok) expect(r.problem).toBe("This recovery copy is damaged, so it can't be recovered.");
    }
  });

  it('a copy from a newer version says so', () => {
    const text = JSON.stringify({ format: 'pixelphant-recovery', version: 1, savedAt: '2026-11-23T10:00:00.000Z', projectPath: null, project: { ...newProject(), version: 999 } });
    const r = parseRecovery(text);
    expect(!r.ok && r.problem).toMatch(/newer version/);
  });

  it('recovery ids are always safe file names', () => {
    expect(isRecoveryId(ID)).toBe(true);
    for (const bad of ['', 'short', '..\\..\\settings', 'a/b/c/d/e/f', 'name.recovery', 'x'.repeat(65), 42, null]) expect(isRecoveryId(bad)).toBe(false);
  });
});

describe('recovery copies: the store in the data folder', () => {
  it('writes, lists to the next launch only, reads and discards', () => {
    const data = tempDir();
    const first = new RecoveryStore(data, () => new Date('2026-11-23T10:00:00.000Z'));
    expect(first.write(ID, 'C:\\work\\film.pphant', withClips())).toBe(true);
    // This run's own copy is never offered back while it's running.
    expect(first.list()).toEqual([]);
    expect(readdirSync(path.join(data, 'Recovery'))).toEqual([`${ID}.recovery`]);

    // The next launch (after a crash) sees it.
    const next = new RecoveryStore(data);
    expect(next.list()).toEqual([
      { id: ID, ok: true, name: 'film', projectPath: 'C:\\work\\film.pphant', savedAt: '2026-11-23T10:00:00.000Z', clips: 2, media: 1 },
    ]);
    const read = next.read(ID);
    expect(read.ok && read.project).toEqual(withClips());
    next.discard(ID);
    expect(next.list()).toEqual([]);
    expect(readdirSync(path.join(data, 'Recovery'))).toEqual([]);
  });

  it('a normal close removes only its own copies; ones left from before stay until discarded', () => {
    const data = tempDir();
    new RecoveryStore(data).write(ID, null, newProject());
    const run = new RecoveryStore(data);
    run.write(ID2, null, withClips());
    run.discardMine();
    expect(new RecoveryStore(data).list().map((r) => r.id)).toEqual([ID]);
  });

  it('the window starting over hands back the copies it wrote: offered, and kept on closing', () => {
    const data = tempDir();
    const run = new RecoveryStore(data);
    run.write(ID, null, withClips());
    expect(run.list()).toEqual([]);
    run.releaseMine();
    expect(run.list().map((r) => r.id)).toEqual([ID]);
    run.discardMine();
    expect(new RecoveryStore(data).list().map((r) => r.id)).toEqual([ID]);
  });

  it('a recovered copy becomes this run\'s: a normal close removes it', () => {
    const data = tempDir();
    new RecoveryStore(data).write(ID, null, newProject());
    const run = new RecoveryStore(data);
    expect(run.read(ID).ok).toBe(true);
    run.adopt(ID);
    expect(run.list()).toEqual([]);
    run.discardMine();
    expect(new RecoveryStore(data).list()).toEqual([]);
  });

  it('lists the newest first, and a damaged copy last with a message, without stopping', () => {
    const data = tempDir();
    new RecoveryStore(data, () => new Date('2026-11-20T08:00:00.000Z')).write(ID, null, newProject());
    new RecoveryStore(data, () => new Date('2026-11-22T08:00:00.000Z')).write(ID2, null, withClips());
    const damaged = 'deadbeef-0000-4000-8000-000000000000';
    const file = path.join(data, 'Recovery', `${damaged}.recovery`);
    writeFileSync(file, '{"format":"pixelphant-recovery", "vers');
    utimesSync(file, new Date('2026-11-21T08:00:00.000Z'), new Date('2026-11-21T08:00:00.000Z'));
    // Other files in the folder are left alone.
    writeFileSync(path.join(data, 'Recovery', 'notes.txt'), 'hello');
    const list = new RecoveryStore(data).list();
    expect(list.map((r) => [r.id, r.ok])).toEqual([
      [ID2, true],
      [ID, true],
      [damaged, false],
    ]);
    expect(list[2]).toMatchObject({ ok: false, message: "This recovery copy is damaged, so it can't be recovered.", savedAt: '2026-11-21T08:00:00.000Z' });
    expect(new RecoveryStore(data).read(damaged).ok).toBe(false);
  });

  it('refuses unsafe ids and relative project paths, and writes nothing for them', () => {
    const data = tempDir();
    const s = new RecoveryStore(data);
    expect(s.write('..\\..\\settings', null, newProject())).toBe(false);
    expect(s.write(ID, 'film.pphant', newProject())).toBe(false);
    expect(s.write(ID, null, { not: 'a project' })).toBe(false);
    expect(s.read('..\\settings').ok).toBe(false);
    expect(() => s.discard('..\\settings')).not.toThrow();
    expect(s.list()).toEqual([]);
  });

  it('a missing Recovery folder is simply nothing to recover', () => {
    expect(new RecoveryStore(tempDir()).list()).toEqual([]);
  });
});
