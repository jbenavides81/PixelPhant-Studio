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
  { name: '@huggingface/transformers', what: 'Speech to text, for captions from speech (its browser part only)' },
  { name: '@huggingface/tokenizers', what: "Used by Transformers.js: turning the speech model's output into words" },
  { name: '@huggingface/jinja', what: 'Used by Transformers.js' },
  { name: 'onnxruntime-web', what: 'Runs the speech model on the processor (its ready-made WebAssembly build)', text: () => ORT_LICENCE },
  { name: 'onnxruntime-common', what: 'Used by ONNX Runtime Web', text: () => ORT_LICENCE },
];

const MIT_BODY = `Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`;

/** ONNX Runtime's licence: its packages carry none, so this is the MIT licence of github.com/microsoft/onnxruntime. */
const ORT_LICENCE = `MIT License\n\nCopyright (c) Microsoft Corporation\n\n${MIT_BODY}`;

/** The speech model (stop 3f), shipped from models/ (scripts/get-models.mjs), not from node_modules. */
export const MODELS = [
  {
    title: 'Whisper base (onnx-community/whisper-base_timestamped, version 608c49e)',
    what: "The speech-to-text model, for captions from speech: OpenAI's Whisper base, converted to ONNX for Transformers.js. Licence: MIT",
    text: `MIT License\n\nCopyright (c) 2022 OpenAI\n\n${MIT_BODY}`,
  },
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
  for (const { name, dir: where, what, text } of SHIPPED) {
    const dir = path.resolve(root, 'node_modules', where ?? name);
    const pkg = JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8'));
    out += `\n---\n\n## ${pkg.name} ${pkg.version}\n\n${what}. Licence: ${pkg.license}.\n\n${text ? text() : licenceText(dir)}\n`;
  }
  for (const m of MODELS) out += `\n---\n\n## ${m.title}\n\n${m.what}.\n\n${m.text}\n`;
  return out.replace(/\r\n/g, '\n');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  writeFileSync('THIRD-PARTY-NOTICES.md', noticesText());
  console.log(`Wrote THIRD-PARTY-NOTICES.md (${SHIPPED.length} packages)`);
}
