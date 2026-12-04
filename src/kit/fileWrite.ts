// BC6 app kit: writing files safely. Never over an existing file by accident, and never half a file.
import { existsSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/** The same file, ignoring letter case and the way the path is written, as Windows does. */
export const samePath = (a: string, b: string) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();

/** `dir\name.pdf`, or `dir\name 2.pdf`, `dir\name 3.pdf`… if that file already exists. */
export function uniquePath(dir: string, fileName: string): string {
  const ext = path.extname(fileName);
  const base = fileName.slice(0, fileName.length - ext.length);
  let candidate = path.join(dir, fileName);
  for (let n = 2; existsSync(candidate); n++) candidate = path.join(dir, `${base} ${n}${ext}`);
  return candidate;
}

/**
 * Writes to a temporary file first (`<target>.<tag>-saving`), then puts it in place, so a failed
 * save never leaves half a file. `tag` is the app's name, e.g. 'scribeforge'.
 */
export function writeSafely(target: string, bytes: Uint8Array, tag: string): void {
  const temp = `${target}.${tag}-saving`;
  try {
    writeFileSync(temp, bytes);
    renameSync(temp, target);
  } catch (error) {
    rmSync(temp, { force: true });
    throw error;
  }
}
