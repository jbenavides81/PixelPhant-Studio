// BC6 app kit: copies the kit into an app. Run from the app's folder:
//   npm run kit:update                     from ../bc6-app-kit, next to the app's folder
//   npm run kit:update -- "D:\bc6-app-kit"  from another copy of the kit
// The app's copy is replaced as a whole, with the kit's kit.json, so it's always an exact copy.
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fileHash, kitFiles, kitProblems, MANIFEST, readManifest } from './kitCheck.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const appKit = path.resolve(here);
const kitRepo = path.resolve(process.argv[2] ?? path.join(here, '..', '..', '..', 'bc6-app-kit'));
const from = path.join(kitRepo, 'kit');

if (!existsSync(path.join(from, MANIFEST))) {
  console.error(`There's no kit at ${kitRepo}. Put bc6-app-kit next to this app's folder, or name its folder: npm run kit:update -- "D:\\bc6-app-kit"`);
  process.exit(1);
}
const problems = kitProblems(from);
if (problems.length > 0) {
  console.error(`The kit at ${kitRepo} doesn't match its own kit.json, so nothing was copied:`);
  for (const p of problems) console.error(`  ${p}`);
  console.error('In bc6-app-kit, run npm run manifest after changing a file, then npm test.');
  process.exit(1);
}

const before = existsSync(path.join(appKit, MANIFEST)) ? readManifest(appKit) : null;
const after = readManifest(from);
mkdirSync(appKit, { recursive: true });
// What's different in the app's copy as it is now, before it's replaced.
const changed = Object.keys(after.files).filter((f) => {
  const file = path.join(appKit, f);
  return !existsSync(file) || fileHash(readFileSync(file)) !== after.files[f];
});
const removed = kitFiles(appKit).filter((f) => !(f in after.files));
for (const f of removed) rmSync(path.join(appKit, f));
for (const f of [...kitFiles(from), MANIFEST]) copyFileSync(path.join(from, f), path.join(appKit, f));
console.log(`Kit ${before?.version ?? '(none)'} → ${after.version}.`);
console.log(changed.length ? `Changed or added: ${changed.join(', ')}.` : 'No file changed.');
if (removed.length) console.log(`Removed: ${removed.join(', ')}.`);
console.log('Now run npm run typecheck and npm test.');
