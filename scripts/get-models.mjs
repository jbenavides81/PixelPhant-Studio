// Gets the speech-to-text model (stop 3f, docs/Plan_Phase3.md section 4.2) into models/, which
// git ignores. Run once before building: the installer carries the model, and the app itself
// never downloads anything.
//   npm run models
// Each file comes from a fixed version of the model and is checked against its SHA-256, so the
// model shipped is always exactly the one measured and tested. A file already there and correct
// isn't fetched again.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Whisper base, converted for Transformers.js with word times, at a fixed version. */
export const MODEL = {
  id: 'onnx-community/whisper-base_timestamped',
  folder: 'whisper-base',
  revision: '608c49e61301901684bc36cac8f74b95ff6b5a8e',
  files: [
    { name: 'config.json', bytes: 2243, sha256: 'f4d0608f7d918166da7edb3e188de5ef1bfe70d9802e785d271fd88111e9cf4b' },
    { name: 'generation_config.json', bytes: 3832, sha256: '61070cf8de25b1e9256e8e102ded49d8d24a8369ed36ef84fdf21549e68125a0' },
    { name: 'preprocessor_config.json', bytes: 339, sha256: 'a6a76d28c93edb273669eb9e0b0636a2bddbb1272c3261e47b7ca6dfdbac1b8d' },
    { name: 'tokenizer.json', bytes: 2480466, sha256: '27fc476bfe7f17299480be2273fc0608e4d5a99aba2ab5dec5374b4482d1a566' },
    { name: 'tokenizer_config.json', bytes: 282682, sha256: '2e036e4dbacfdeb7242c7d4ec4149f4a16e86026048f94d1637e3a8ee9c6a573' },
    { name: 'onnx/encoder_model_quantized.onnx', bytes: 23159167, sha256: '2714484ebe1bae7c1646e8eadb768bb9d415cf11763466d21f23039a29c62e6f' },
    { name: 'onnx/decoder_model_merged_quantized.onnx', bytes: 53712708, sha256: 'cf9a8d5bcddc0917a0078135b484cedcaf44f28909cd91910abd29dced9171db' },
  ],
};

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

/** Which of the model's files are missing or wrong in `root`/models. */
export function modelProblems(root = process.cwd()) {
  const dir = path.join(root, 'models', MODEL.folder);
  return MODEL.files.filter((f) => {
    const p = path.join(dir, f.name);
    if (!existsSync(p)) return true;
    const bytes = readFileSync(p);
    return bytes.length !== f.bytes || sha256(bytes) !== f.sha256;
  });
}

async function main() {
  const dir = path.join(process.cwd(), 'models', MODEL.folder);
  const wanted = modelProblems();
  if (!wanted.length) {
    console.log(`The speech model is already in models/${MODEL.folder}, and correct.`);
    return;
  }
  for (const f of wanted) {
    const url = `https://huggingface.co/${MODEL.id}/resolve/${MODEL.revision}/${f.name}`;
    process.stdout.write(`Getting ${f.name} (${(f.bytes / 1e6).toFixed(1)} MB)… `);
    const res = await fetch(url, { headers: { 'User-Agent': 'pixelphant-studio-build' } });
    if (!res.ok) throw new Error(`Couldn't get ${f.name}: ${res.status} ${res.statusText}`);
    const bytes = Buffer.from(await res.arrayBuffer());
    if (bytes.length !== f.bytes || sha256(bytes) !== f.sha256) throw new Error(`${f.name} isn't the file expected (its size or checksum is different), so it wasn't kept.`);
    const p = path.join(dir, f.name);
    mkdirSync(path.dirname(p), { recursive: true });
    writeFileSync(`${p}.partial`, bytes);
    rmSync(p, { force: true });
    renameSync(`${p}.partial`, p);
    console.log('done');
  }
  console.log(`The speech model is in models/${MODEL.folder}.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
