/// <reference lib="webworker" />
// Speech to text (stop 3f, docs/Plan_Phase3.md section 4.2): Whisper base, run by Transformers.js
// and ONNX Runtime Web on the processor, in a worker so the preview never waits for it. Every file
// it uses is handed over by the window (the model, read from the app's own folder through the
// bridge) or comes with the app (ONNX Runtime's program, the .wasm file): nothing is fetched from
// anywhere else. Cancelling ends the worker outright.
import { env, pipeline, Tensor, type AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers';
import type { Piece, Word } from '../../../shared/speech';

export type SpeechRequest = {
  type: 'start';
  /** The model's files, by name (such as "onnx/encoder_model_quantized.onnx"). */
  files: Record<string, ArrayBuffer>;
  /** ONNX Runtime's own files, from the app. */
  runtime: { mjs: string; wasm: string };
  /** The sound, 16,000 samples a second, one channel. */
  audio: Float32Array;
  pieces: Piece[];
  /** A Whisper language code, or null to find it from the first speech. */
  language: string | null;
  threads: number;
};

export type SpeechReply =
  | { type: 'ready'; loadMs: number }
  | { type: 'language'; language: string }
  | { type: 'progress'; done: number; total: number; words: Word[] }
  | { type: 'done'; language: string }
  | { type: 'error'; message: string };

const post = (m: SpeechReply) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m);

const MODEL = 'whisper-base';

async function start(r: SpeechRequest) {
  const t0 = performance.now();
  // Only the files handed over: the model never comes from the internet or a cache.
  env.allowRemoteModels = false;
  env.allowLocalModels = true;
  env.localModelPath = '/models/';
  env.useBrowserCache = false;
  env.useWasmCache = false;
  env.fetch = async (input: RequestInfo | URL) => {
    const url = String(input instanceof Request ? input.url : input);
    const name = url.split(`/models/${MODEL}/`)[1];
    const bytes = name ? r.files[decodeURIComponent(name)] : undefined;
    if (!bytes) return new Response(null, { status: 404, statusText: 'Not found' });
    return new Response(bytes, { status: 200, headers: { 'Content-Length': String(bytes.byteLength) } });
  };
  const wasm = env.backends.onnx.wasm!;
  wasm.wasmPaths = { mjs: r.runtime.mjs, wasm: r.runtime.wasm };
  wasm.numThreads = r.threads;
  wasm.proxy = false;
  const asr = (await pipeline('automatic-speech-recognition', MODEL, {
    device: 'wasm',
    dtype: { encoder_model: 'q8', decoder_model_merged: 'q8' },
  })) as AutomaticSpeechRecognitionPipeline;
  post({ type: 'ready', loadMs: performance.now() - t0 });

  const piece = (p: Piece) => r.audio.subarray(Math.round(p.start * 16000), Math.round(p.end * 16000));
  let language = r.language;
  if (!language) {
    language = (await detectLanguage(asr, r.pieces.length ? piece(r.pieces[0]) : r.audio)) ?? 'en';
    post({ type: 'language', language });
  }
  const total = r.pieces.reduce((n, p) => n + (p.end - p.start), 0);
  let done = 0;
  for (const p of r.pieces) {
    const out = (await asr(piece(p), { language, task: 'transcribe', return_timestamps: 'word' })) as { chunks?: { text: string; timestamp: [number, number | null] }[] };
    const words: Word[] = (out.chunks ?? []).map((c) => ({ text: c.text, start: p.start + c.timestamp[0], end: p.start + (c.timestamp[1] ?? c.timestamp[0]) }));
    done += p.end - p.start;
    post({ type: 'progress', done, total, words });
  }
  post({ type: 'done', language });
}

/** The language Whisper thinks the speech is in: the likeliest language mark after "start of transcript". */
async function detectLanguage(asr: AutomaticSpeechRecognitionPipeline, audio: Float32Array): Promise<string | null> {
  const config = asr.model.generation_config as unknown as { lang_to_id?: Record<string, number>; decoder_start_token_id: number };
  const ids = config.lang_to_id;
  if (!ids) return null;
  const { input_features } = await asr.processor(audio);
  const out = (await asr.model({ input_features, decoder_input_ids: new Tensor('int64', BigInt64Array.from([BigInt(config.decoder_start_token_id)]), [1, 1]) })) as { logits: Tensor };
  const logits = out.logits.data as Float32Array;
  const vocab = out.logits.dims.at(-1)!;
  const row = logits.subarray(logits.length - vocab);
  let best: string | null = null;
  let bestScore = -Infinity;
  for (const [token, id] of Object.entries(ids)) {
    if (row[id] > bestScore) {
      bestScore = row[id];
      best = token.replace(/^<\|/, '').replace(/\|>$/, '');
    }
  }
  return best;
}

self.onmessage = (e: MessageEvent<SpeechRequest>) => {
  if (e.data?.type !== 'start') return;
  start(e.data).catch((err: unknown) => post({ type: 'error', message: err instanceof Error ? err.message : String(err) }));
};
