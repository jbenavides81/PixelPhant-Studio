import { mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import type { ReadRecoveryResult, RecoveryItem } from '../shared/api';
import { MAX_PROJECT_BYTES, projectName, type Project } from '../shared/project';
import { clipCount, isRecoveryId, parseRecovery, RECOVERY_EXTENSION, serializeRecovery } from '../shared/recovery';
import { writeSafely } from './fileWrite';

// Recovery copies in the data folder's Recovery folder (src/shared/recovery.ts). They're only
// ever written here, never next to a project, and a project file is never written by autosave.

export class RecoveryStore {
  readonly dir: string;
  /** Copies written by this run of the app. They're never offered back while it's running. */
  private readonly mine = new Set<string>();

  constructor(dataDir: string, private readonly now: () => Date = () => new Date()) {
    this.dir = path.join(dataDir, 'Recovery');
  }

  private file(id: string): string {
    return path.join(this.dir, `${id}.${RECOVERY_EXTENSION}`);
  }

  write(id: unknown, projectPath: unknown, project: unknown): boolean {
    if (!isRecoveryId(id)) return false;
    if (projectPath !== null && (typeof projectPath !== 'string' || !path.isAbsolute(projectPath))) return false;
    let text: string;
    try {
      text = serializeRecovery({ savedAt: this.now().toISOString(), projectPath, project: project as Project });
    } catch {
      return false;
    }
    if (text.length > MAX_PROJECT_BYTES) return false;
    try {
      mkdirSync(this.dir, { recursive: true });
      writeSafely(this.file(id), new TextEncoder().encode(text));
      this.mine.add(id);
      return true;
    } catch {
      return false;
    }
  }

  discard(id: unknown): void {
    if (!isRecoveryId(id)) return;
    this.mine.delete(id);
    rmSync(this.file(id), { force: true });
  }

  /** Removes this run's own copies: the app is closing normally, with nothing left to recover. */
  discardMine(): void {
    for (const id of [...this.mine]) this.discard(id);
  }

  /**
   * The window started over (it reloaded) while the app kept running: this run's copies are no
   * longer on screen, so they're offered on Start like any other, and closing leaves them alone
   * (docs/Plan_ReloadRecovery.md).
   */
  releaseMine(): void {
    this.mine.clear();
  }

  /** Copies left from before this launch. A damaged one is listed last, with a message. */
  list(): RecoveryItem[] {
    let names: string[];
    try {
      names = readdirSync(this.dir);
    } catch {
      return [];
    }
    const items: RecoveryItem[] = [];
    for (const name of names) {
      const ext = `.${RECOVERY_EXTENSION}`;
      if (!name.toLowerCase().endsWith(ext)) continue;
      const id = name.slice(0, -ext.length);
      if (!isRecoveryId(id) || this.mine.has(id)) continue;
      const result = this.readCopy(id);
      if (result.copy) {
        const { copy } = result;
        items.push({ id, ok: true, name: projectName(copy.projectPath), projectPath: copy.projectPath, savedAt: copy.savedAt, clips: clipCount(copy.project), media: copy.project.media.length });
      } else {
        items.push({ id, ok: false, message: result.message, savedAt: result.modified });
      }
    }
    // Copies that can be recovered first (so the keyboard starts on Recover), newest first.
    return items.sort((a, b) => Number(b.ok) - Number(a.ok) || b.savedAt.localeCompare(a.savedAt));
  }

  read(id: unknown): ReadRecoveryResult {
    if (!isRecoveryId(id)) return { ok: false, message: "That recovery copy isn't there any more." };
    const result = this.readCopy(id);
    if (!result.copy) return { ok: false, message: result.message };
    return { ok: true, projectPath: result.copy.projectPath, project: result.copy.project };
  }

  /** Recovering a copy hands it to this run: autosave keeps writing it, and saving removes it. */
  adopt(id: unknown): void {
    if (isRecoveryId(id)) this.mine.add(id);
  }

  private readCopy(id: string) {
    const file = this.file(id);
    let modified = this.now().toISOString();
    try {
      const stat = statSync(file);
      modified = stat.mtime.toISOString();
      if (!stat.isFile()) return { copy: null, message: "That recovery copy isn't there any more.", modified };
      if (stat.size > MAX_PROJECT_BYTES) return { copy: null, message: "This recovery copy is damaged, so it can't be recovered.", modified };
      const parsed = parseRecovery(readFileSync(file, 'utf8'));
      return parsed.ok ? { copy: parsed.copy, message: '', modified } : { copy: null, message: parsed.problem, modified };
    } catch {
      return { copy: null, message: "That recovery copy isn't there any more, or it couldn't be read.", modified };
    }
  }
}
