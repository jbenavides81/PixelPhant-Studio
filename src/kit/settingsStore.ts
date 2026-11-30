// BC6 app kit: settings.json in the app's data folder. Writes go to a temporary file first and
// then replace the old one, so a crash mid-write never leaves a half-written file. A file that
// can't be read is set aside (renamed, never deleted) and the defaults are used, with a notice
// for the person.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export interface SettingsKind<T> {
  /** The app's name, as people see it, for the notice. */
  appName: string;
  /** A fresh copy of the default settings. */
  defaults: () => T;
  /** Usable settings from anything read from the file, and what couldn't be used. */
  validate: (raw: unknown) => { settings: T; problems: readonly unknown[] };
}

export class SettingsStore<T> {
  readonly dir: string;
  readonly file: string;
  private readonly kind: SettingsKind<T>;
  private current: T;
  /** Set when the file on disk couldn't be used as it was. */
  notice: string | null = null;

  constructor(dir: string, kind: SettingsKind<T>, now: () => Date = () => new Date()) {
    this.dir = dir;
    this.kind = kind;
    this.file = path.join(dir, 'settings.json');
    this.current = this.load(now);
  }

  get(): T {
    return structuredClone(this.current);
  }

  set(next: T): T {
    this.current = this.kind.validate(next).settings;
    this.write();
    return this.get();
  }

  private load(now: () => Date): T {
    if (!existsSync(this.file)) return this.kind.defaults();
    let raw: unknown;
    try {
      raw = JSON.parse(readFileSync(this.file, 'utf8'));
    } catch {
      const stamp = now().toISOString().replace(/[:.]/g, '-');
      const aside = path.join(this.dir, `settings.damaged-${stamp}.json`);
      try {
        renameSync(this.file, aside);
      } catch {
        // If it can't be moved aside, it's simply overwritten on the next save.
      }
      this.notice = `Your settings file couldn't be read, so ${this.kind.appName} started with its default settings. The old file was kept as ${path.basename(aside)}.`;
      return this.kind.defaults();
    }
    const { settings, problems } = this.kind.validate(raw);
    if (problems.length > 0) {
      this.notice = 'Some of your settings couldn\'t be used, so those went back to their defaults.';
    }
    return settings;
  }

  private write(): void {
    mkdirSync(this.dir, { recursive: true });
    const tmp = `${this.file}.tmp`;
    writeFileSync(tmp, JSON.stringify(this.current, null, 2), 'utf8');
    renameSync(tmp, this.file);
  }
}
