import { parseCube, MAX_LUT_BYTES, type Lut } from '../../../shared/lut';
import type { Project } from '../../../shared/project';
import { readWhole } from './source';

// The project's LUTs, read from their files (stop 3b, docs/Plan_Phase3.md section 2.2), for the
// colour step. Each is read once, when its file is there and unchanged, and kept by its media id
// and fingerprint, so a file that's found again, or replaced, is read afresh. A LUT that isn't
// read (yet) is left out of the picture, as an offline file is.

type Media = Project['media'][number];
type Entry = { key: string; lut: Lut | null; message: string | null; done: Promise<void> };

const keyOf = (m: Media) => `${m.id}:${m.fingerprint}:${m.path}`;

class Luts {
  private entries = new Map<string, Entry>();
  /** The key in use for each media id now. */
  private current = new Map<string, string>();
  private listeners = new Set<() => void>();

  /** Reads every LUT in the project that can be used now (`ready`); forgets ones no longer in it. */
  sync(project: Project, ready: ReadonlySet<string>): void {
    const keep = new Set<string>();
    this.current.clear();
    for (const m of project.media) {
      if (m.kind !== 'lut' || !ready.has(m.id)) continue;
      const key = keyOf(m);
      keep.add(key);
      this.current.set(m.id, key);
      if (!this.entries.has(key)) this.load(key, m);
    }
    for (const k of [...this.entries.keys()]) if (!keep.has(k)) this.entries.delete(k);
  }

  private load(key: string, m: Media): Entry {
    const entry: Entry = { key, lut: null, message: null, done: Promise.resolve() };
    entry.done = (async () => {
      try {
        const r = parseCube(await readWhole(m.path, MAX_LUT_BYTES, 'This LUT file is too big to be a LUT (the most is 100 MB).'));
        if (r.ok) entry.lut = r.lut;
        else entry.message = r.message;
      } catch (e) {
        entry.message = e instanceof Error ? e.message : "This LUT file couldn't be read.";
      }
      for (const l of this.listeners) l();
    })();
    this.entries.set(key, entry);
    return entry;
  }

  /** The LUT for a media id, if it's been read. */
  get(mediaId: string): Lut | undefined {
    const key = this.current.get(mediaId);
    return (key && this.entries.get(key)?.lut) || undefined;
  }

  /** Waits until these LUTs are read (for the export), with the first problem if one can't be. */
  async whenRead(project: Project, ids: Iterable<string>): Promise<string | null> {
    for (const id of ids) {
      const m = project.media.find((x) => x.id === id && x.kind === 'lut');
      if (!m) return 'A LUT used on the timeline was removed from the project.';
      const key = keyOf(m);
      this.current.set(id, key);
      const e = this.entries.get(key) ?? this.load(key, m);
      await e.done;
      if (!e.lut) return `The LUT ${m.path.split(/[\\/]/).pop()} couldn't be read: ${e.message ?? 'it may be damaged.'}`;
    }
    return null;
  }

  /** Called each time a LUT has been read (or couldn't be). */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

export const luts = new Luts();
