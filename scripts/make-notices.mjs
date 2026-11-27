// Writes THIRD-PARTY-NOTICES.md: every package whose code or files ship inside the app, with its
// version, licence and full licence text, read from node_modules.
//   node scripts/make-notices.mjs
// tests/unit/notices.test.ts uses noticesText() to check the file is up to date.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SHIPPED = [
  { name: 'electron', what: "The app runtime (Chromium and Node.js). Chromium's own notices ship as LICENSES.chromium.html next to the app." },
  { name: 'react', what: 'Screens' },
  { name: 'react-dom', what: 'Screens' },
  { name: 'scheduler', what: 'Used by React' },
  { name: 'zod', what: 'Checking project and settings files' },
  { name: 'mediabunny', what: 'Reading and writing video files (MP4, MOV, WebM and others). Shipped unchanged; its source is at https://github.com/Vanilagy/mediabunny' },
  { name: 'inter-ui', what: 'The Inter and Inter Display fonts (the app, and titles)' },
];

function licenceText(dir) {
  for (const f of ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'license', 'LICENCE']) {
    const p = path.join(dir, f);
    if (existsSync(p)) return readFileSync(p, 'utf8').trim();
  }
  throw new Error(`No licence file in ${dir}`);
}

/** What THIRD-PARTY-NOTICES.md should say, from the packages installed now. */
export function noticesText(root = process.cwd()) {
  let out = '# Third-party notices\n\nPixelPhantΩ Studio includes the following open-source software. Thank you to everyone who made it.\n';
  for (const { name, dir: where, what } of SHIPPED) {
    const dir = path.resolve(root, 'node_modules', where ?? name);
    const pkg = JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8'));
    out += `\n---\n\n## ${pkg.name} ${pkg.version}\n\n${what}. Licence: ${pkg.license}.\n\n${licenceText(dir)}\n`;
  }
  return out.replace(/\r\n/g, '\n');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  writeFileSync('THIRD-PARTY-NOTICES.md', noticesText());
  console.log(`Wrote THIRD-PARTY-NOTICES.md (${SHIPPED.length} packages)`);
}
