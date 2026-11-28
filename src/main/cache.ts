import { closeSync, existsSync, mkdirSync, openSync, readdirSync, renameSync, rmSync, statSync, utimesSync, writeSync } from 'node:fs';
import { readFile, writeFile, rename, rm } from 'node:fs/promises';
import path from 'node:path';

// The cache: thumbnails and waveforms, and preview copies (stop 2g), in the data folder's Cache
// folder (Phase 0 plan, section 7). Each item is named by the media's fingerprint, so a changed
// file never reuses old pictures. When the cache grows past its limit, the least recently used
// items go first. A project never depends on the cache: anything missing is simply made again.
//
// A preview copy is an MP4, too big to pass in one go: the window writes it in pieces to
// "<key>.mp4.partial", which becomes "<key>.mp4" only when it's finished. Nothing here reads or
// changes the owner's own media files.

const KEY = /^[0-9a-f]{16,64}-[a-z0-9-]{1,32}$/;

/** The most the window sends of a copy at once (Mediabunny writes in pieces of 16 MB). */
const MAX_WRITE_BYTES = 64 * 1024 * 1024;

export class Cache {
  readonly dir: string;
  private copyJobs = new Map<number, { key: string; fd: number; partial: string }>();
  private nextJob = 1;

  constructor(dataDir: string, private limitBytes: () => number) {
    this.dir = path.join(dataDir, 'Cache');
  }

  private file(key: unknown): string | null {
    return typeof key === 'string' && KEY.test(key) ? path.join(this.dir, `${key}.bin`) : null;
  }

  async get(key: unknown): Promise<Uint8Array | null> {
    const f = this.file(key);
    if (!f) return null;
    try {
      const bytes = await readFile(f);
      const now = new Date();
      try {
        utimesSync(f, now, now);
      } catch {
        // Only affects which items are removed first.
      }
      return new Uint8Array(bytes);
    } catch {
      return null;
    }
  }

  async put(key: unknown, bytes: unknown): Promise<boolean> {
    const f = this.file(key);
    if (!f || !(bytes instanceof Uint8Array) || bytes.length > 32 * 1024 * 1024) return false;
    mkdirSync(this.dir, { recursive: true });
    const tmp = `${f}.tmp`;
    try {
      await writeFile(tmp, bytes);
      await rename(tmp, f);
    } catch {
      await rm(tmp, { force: true });
      return false;
    }
    this.trim();
    return true;
  }

  /** Total size in bytes and number of items. */
  usage(): { bytes: number; items: number } {
    let bytes = 0;
    let items = 0;
    for (const e of this.entries()) {
      bytes += e.size;
      items++;
    }
    return { bytes, items };
  }

  /** Everything goes, preview copies being written included. (Files the window has open are closed first: index.ts.) */
  clear(): void {
    for (const job of [...this.copyJobs.keys()]) this.copyCancel(job);
    rmSync(this.dir, { recursive: true, force: true });
  }

  // ---- preview copies (stop 2g) ----

  private copyFile(key: unknown): string | null {
    return typeof key === 'string' && KEY.test(key) && key.endsWith('-copy-v1') ? path.join(this.dir, `${key}.mp4`) : null;
  }

  /** Where a finished preview copy is, or null if there isn't one. Counts as using it, for the cache limit. */
  copyPath(key: unknown): string | null {
    const f = this.copyFile(key);
    if (!f || !existsSync(f)) return null;
    try {
      const now = new Date();
      utimesSync(f, now, now);
    } catch {
      // Only affects which items are removed first.
    }
    return f;
  }

  /** Starts writing a preview copy. Null if the key isn't a copy's. */
  copyBegin(key: unknown): number | null {
    const f = this.copyFile(key);
    if (!f) return null;
    mkdirSync(this.dir, { recursive: true });
    const partial = `${f}.partial`;
    try {
      const fd = openSync(partial, 'w');
      const job = this.nextJob++;
      this.copyJobs.set(job, { key: key as string, fd, partial });
      return job;
    } catch {
      return null;
    }
  }

  copyWrite(job: unknown, position: unknown, bytes: unknown): boolean {
    const j = typeof job === 'number' ? this.copyJobs.get(job) : undefined;
    if (!j || typeof position !== 'number' || !Number.isSafeInteger(position) || position < 0 || !(bytes instanceof Uint8Array) || bytes.length > MAX_WRITE_BYTES) return false;
    try {
      let done = 0;
      while (done < bytes.length) done += writeSync(j.fd, bytes, done, bytes.length - done, position + done);
      return true;
    } catch {
      return false;
    }
  }

  /** Finishes a copy: it gets its real name, and the cache is trimmed to its limit. Its path, or null. */
  copyFinish(job: unknown): string | null {
    const j = typeof job === 'number' ? this.copyJobs.get(job) : undefined;
    if (!j) return null;
    this.copyJobs.delete(job as number);
    const target = j.partial.slice(0, -'.partial'.length);
    try {
      closeSync(j.fd);
      renameSync(j.partial, target);
    } catch {
      rmSync(j.partial, { force: true });
      return null;
    }
    this.trim();
    return existsSync(target) ? target : null;
  }

  copyCancel(job: unknown): void {
    const j = typeof job === 'number' ? this.copyJobs.get(job) : undefined;
    if (!j) return;
    this.copyJobs.delete(job as number);
    try {
      closeSync(j.fd);
    } catch {
      // Already closed.
    }
    rmSync(j.partial, { force: true });
  }

  /** Removes the least recently used items until the cache is within its limit. */
  trim(): void {
    const limit = this.limitBytes();
    const all = this.entries().sort((a, b) => a.used - b.used);
    let total = all.reduce((s, e) => s + e.size, 0);
    for (const e of all) {
      if (total <= limit) break;
      try {
        rmSync(e.path, { force: true });
        total -= e.size;
      } catch {
        // In use (a preview copy playing): it stays, and goes next time.
      }
    }
  }

  private entries(): { path: string; size: number; used: number }[] {
    let names: string[];
    try {
      names = readdirSync(this.dir);
    } catch {
      return [];
    }
    return names
      .filter((n) => n.endsWith('.bin') || n.endsWith('.mp4'))
      .map((n) => {
        const p = path.join(this.dir, n);
        try {
          const s = statSync(p);
          return { path: p, size: s.size, used: s.mtimeMs };
        } catch {
          return { path: p, size: 0, used: 0 };
        }
      });
  }
}
