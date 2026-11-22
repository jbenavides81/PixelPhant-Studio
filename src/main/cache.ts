import { mkdirSync, readdirSync, rmSync, statSync, utimesSync } from 'node:fs';
import { readFile, writeFile, rename, rm } from 'node:fs/promises';
import path from 'node:path';

// The cache: thumbnails and waveforms, in the data folder's Cache folder (Phase 0 plan,
// section 7). Each item is named by the media's fingerprint, so a changed file never reuses
// old pictures. When the cache grows past its limit, the least recently used items go first.
// A project never depends on the cache: anything missing is simply made again.

const KEY = /^[0-9a-f]{16,64}-[a-z0-9-]{1,32}$/;

export class Cache {
  readonly dir: string;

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

  clear(): void {
    rmSync(this.dir, { recursive: true, force: true });
  }

  /** Removes the least recently used items until the cache is within its limit. */
  trim(): void {
    const limit = this.limitBytes();
    const all = this.entries().sort((a, b) => a.used - b.used);
    let total = all.reduce((s, e) => s + e.size, 0);
    for (const e of all) {
      if (total <= limit) break;
      rmSync(e.path, { force: true });
      total -= e.size;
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
      .filter((n) => n.endsWith('.bin'))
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
