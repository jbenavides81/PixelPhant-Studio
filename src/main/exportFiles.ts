// Writing export files (Phase 0 plan, section 11; build prompt, section 5). The window encodes
// the video and sends it here in pieces, each with its place in the file. They go to
// "<name>.mp4.partial" (or .webm, stop 2h) next to the destination, which becomes "<name>.mp4" only when the
// export succeeds, and is deleted if it fails or is cancelled. Nothing here reads or changes a
// media file, and no file name ever goes through a shell.
//
// Stop 3e: an export can also write a caption file next to the video ("<name>.srt"), with the same
// safety: asked about before replacing, written as "<name>.srt.partial", and renamed only when the
// video is, or deleted with it.
import { closeSync, existsSync, openSync, renameSync, rmSync, statSync, writeFileSync, writeSync } from 'node:fs';
import path from 'node:path';
import type { ExportBeginResult as BeginResult, ExportFinishResult } from '../shared/api';
import { MAX_CAPTION_BYTES } from '../shared/captionFiles';
import { captionFileFor } from '../shared/exportPlan';
import { samePath } from './fileWrite';

export const PARTIAL_SUFFIX = '.partial';
/** The most the window sends at once (Mediabunny writes in pieces of 16 MB). */
export const MAX_WRITE_BYTES = 64 * 1024 * 1024;

interface Job {
  target: string;
  partial: string;
  fd: number;
  /** The caption file going next to it, if any. */
  captions: { target: string; partial: string } | null;
}

export class ExportFiles {
  /** Paths the owner chose (or the app suggested): only these can be written. True: replacing it was already agreed. */
  private approved = new Map<string, boolean>();
  private jobs = new Map<number, Job>();
  private finished = new Set<string>();
  private next = 1;

  constructor(private readonly askReplace: (target: string) => Promise<boolean>) {}

  private key = (p: string) => path.resolve(p).toLowerCase();

  /** A path the window may export to. `replaceAgreed`: Windows' own Save dialog already asked about replacing it. */
  approve(target: string, replaceAgreed: boolean): void {
    this.approved.set(this.key(target), replaceAgreed);
  }

  /** Whether a path was chosen (or suggested) for an export. */
  isApproved(target: string): boolean {
    return this.approved.has(this.key(target));
  }

  get running(): number {
    return this.jobs.size;
  }

  /** Opens "<target>.partial" for writing, after asking if `target` already exists. */
  async begin(target: unknown, mediaPaths: unknown, captions?: unknown): Promise<BeginResult> {
    if (typeof target !== 'string' || !path.isAbsolute(target) || !/\.(mp4|webm)$/i.test(target) || !this.approved.has(this.key(target))) {
      return { ok: false, reason: 'failed', message: "The export couldn't start: that isn't a place chosen for it." };
    }
    const uses = Array.isArray(mediaPaths) ? mediaPaths.filter((p): p is string => typeof p === 'string') : [];
    if (uses.some((p) => samePath(p, target))) {
      return { ok: false, reason: 'failed', message: "The project uses that file, so it can't be replaced. Choose another name." };
    }
    if (!existsSync(path.dirname(target))) return { ok: false, reason: 'failed', message: `That folder isn't there any more: ${path.dirname(target)}` };
    if (existsSync(target)) {
      if (statSync(target).isDirectory()) return { ok: false, reason: 'failed', message: 'There is a folder with that name. Choose another name.' };
      if (!this.approved.get(this.key(target)) && !(await this.askReplace(target))) return { ok: false, reason: 'cancelled' };
    }
    if (captions !== undefined && (typeof captions !== 'string' || captions.length > MAX_CAPTION_BYTES)) {
      return { ok: false, reason: 'failed', message: "The export couldn't start: the captions are too big to write." };
    }
    const captionTarget = typeof captions === 'string' ? captionFileFor(target) : null;
    if (captionTarget) {
      if (uses.some((p) => samePath(p, captionTarget))) return { ok: false, reason: 'failed', message: 'The project uses the file the captions would replace. Choose another name.' };
      if (existsSync(captionTarget)) {
        if (statSync(captionTarget).isDirectory()) return { ok: false, reason: 'failed', message: `There is a folder called ${path.basename(captionTarget)}. Choose another name.` };
        // Windows' Save dialog only asked about the video, so the app asks about the caption file.
        if (!(await this.askReplace(captionTarget))) return { ok: false, reason: 'cancelled' };
      }
    }
    const partial = target + PARTIAL_SUFFIX;
    let fd: number;
    try {
      fd = openSync(partial, 'w');
    } catch {
      return { ok: false, reason: 'failed', message: `The export couldn't be saved in ${path.dirname(target)}. Check you can save files there.` };
    }
    let captionFile: Job['captions'] = null;
    if (captionTarget && typeof captions === 'string') {
      captionFile = { target: captionTarget, partial: captionTarget + PARTIAL_SUFFIX };
      try {
        writeFileSync(captionFile.partial, captions, 'utf8');
      } catch {
        closeSync(fd);
        rmSync(partial, { force: true });
        rmSync(captionFile.partial, { force: true });
        return { ok: false, reason: 'failed', message: `The caption file couldn't be saved in ${path.dirname(target)}. Check you can save files there.` };
      }
    }
    const job = this.next++;
    this.jobs.set(job, { target, partial, fd, captions: captionFile });
    return { ok: true, job };
  }

  write(job: unknown, position: unknown, bytes: unknown): void {
    const j = typeof job === 'number' ? this.jobs.get(job) : undefined;
    if (!j) throw new Error('This export has stopped.');
    if (typeof position !== 'number' || !Number.isSafeInteger(position) || position < 0) throw new Error('Bad position');
    if (!(bytes instanceof Uint8Array) || bytes.length > MAX_WRITE_BYTES) throw new Error('Bad data');
    let done = 0;
    while (done < bytes.length) done += writeSync(j.fd, bytes, done, bytes.length - done, position + done);
  }

  /** Puts the finished file in place. */
  finish(job: unknown): ExportFinishResult {
    const j = typeof job === 'number' ? this.jobs.get(job) : undefined;
    if (!j) return { ok: false, message: 'This export has stopped.' };
    this.jobs.delete(job as number);
    try {
      closeSync(j.fd);
      renameSync(j.partial, j.target);
      this.finished.add(this.key(j.target));
    } catch {
      rmSync(j.partial, { force: true });
      if (j.captions) rmSync(j.captions.partial, { force: true });
      return { ok: false, message: `The finished video couldn't be saved as ${j.target}. Check it isn't open in another program.` };
    }
    const bytes = statSync(j.target).size;
    if (!j.captions) return { ok: true, path: j.target, bytes };
    try {
      renameSync(j.captions.partial, j.captions.target);
      this.finished.add(this.key(j.captions.target));
      return { ok: true, path: j.target, bytes, captions: { ok: true, path: j.captions.target } };
    } catch {
      rmSync(j.captions.partial, { force: true });
      return { ok: true, path: j.target, bytes, captions: { ok: false, message: `The caption file couldn't be saved as ${j.captions.target}. Check it isn't open in another program.` } };
    }
  }

  /** Stops an export and deletes its partial file. */
  cancel(job: unknown): void {
    const j = typeof job === 'number' ? this.jobs.get(job) : undefined;
    if (!j) return;
    this.jobs.delete(job as number);
    try {
      closeSync(j.fd);
    } catch {
      // Already closed.
    }
    rmSync(j.partial, { force: true });
    if (j.captions) rmSync(j.captions.partial, { force: true });
  }

  /** Remembers a file the app saved (Export captions, stop 3e), so it can be shown in File Explorer. */
  markFinished(p: string): void {
    this.finished.add(this.key(p));
  }

  /** Stops every export (the window is closing or has stopped). */
  cancelAll(): void {
    for (const job of [...this.jobs.keys()]) this.cancel(job);
  }

  /** Only files this run exported can be shown in File Explorer. */
  isFinished(p: unknown): p is string {
    return typeof p === 'string' && this.finished.has(this.key(p));
  }
}
