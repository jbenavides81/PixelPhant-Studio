// BC6 app kit: checking a copy of the kit. Each app carries an exact copy in src/kit/, with
// kit.json naming the kit's version and each file's checksum. A file changed by hand, missing,
// or added is named, so the change is made in the kit instead and copied in with
// `npm run kit:update`.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

export const MANIFEST = 'kit.json';

export interface KitManifest {
  name: 'bc6-app-kit';
  version: string;
  /** Each file's SHA-256, by name. */
  files: Record<string, string>;
}

/** SHA-256 of a file, with Windows line ends read as plain ones, so Git's line-end setting doesn't matter. */
export function fileHash(bytes: Uint8Array): string {
  const text = Buffer.from(bytes).toString('utf8').replace(/\r\n/g, '\n');
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

/** The files a kit folder holds, other than kit.json, sorted. */
export function kitFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile() && e.name !== MANIFEST)
    .map((e) => e.name)
    .sort();
}

/** A manifest for the files in `dir`, as they are now. */
export function makeManifest(dir: string, version: string): KitManifest {
  const files: Record<string, string> = {};
  for (const f of kitFiles(dir)) files[f] = fileHash(readFileSync(path.join(dir, f)));
  return { name: 'bc6-app-kit', version, files };
}

export function readManifest(dir: string): KitManifest {
  return JSON.parse(readFileSync(path.join(dir, MANIFEST), 'utf8')) as KitManifest;
}

/** What doesn't match kit.json, one plain sentence each; empty when the copy is exact. */
export function kitProblems(dir: string): string[] {
  const where = (f: string) => path.join(path.basename(dir), f);
  if (!existsSync(path.join(dir, MANIFEST))) return [`${where(MANIFEST)} is missing, so the kit's files can't be checked.`];
  const manifest = readManifest(dir);
  const fix = 'Make the change in bc6-app-kit, then run npm run kit:update.';
  const problems: string[] = [];
  for (const [f, hash] of Object.entries(manifest.files)) {
    const file = path.join(dir, f);
    if (!existsSync(file)) problems.push(`${where(f)} is missing. ${fix}`);
    else if (fileHash(readFileSync(file)) !== hash) problems.push(`${where(f)} isn't the same as in kit ${manifest.version}: it was changed by hand. ${fix}`);
  }
  for (const f of kitFiles(dir)) {
    if (!(f in manifest.files)) problems.push(`${where(f)} isn't part of kit ${manifest.version}. Keep the app's own files outside the kit's folder.`);
  }
  return problems;
}
