import { app } from 'electron';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';

// The speech-to-text model (stop 3f), shipped with the app in its resources folder (from models/,
// filled by `npm run models`). The window asks for its files by name; only the names below are
// ever read, so nothing else on the PC can be reached this way.

export const SPEECH_MODEL_FILES = [
  'config.json',
  'generation_config.json',
  'preprocessor_config.json',
  'tokenizer.json',
  'tokenizer_config.json',
  'onnx/encoder_model_quantized.onnx',
  'onnx/decoder_model_merged_quantized.onnx',
] as const;

/** The folder holding the model: next to the app when installed, the repo's models/ otherwise. */
export function speechModelDir(): string {
  return app.isPackaged ? path.join(process.resourcesPath, 'models', 'whisper-base') : path.join(app.getAppPath(), 'models', 'whisper-base');
}

/** Whether every file of the model is there. */
export async function speechModelReady(): Promise<boolean> {
  for (const f of SPEECH_MODEL_FILES) {
    try {
      if (!(await stat(path.join(speechModelDir(), f))).isFile()) return false;
    } catch {
      return false;
    }
  }
  return true;
}

/** One of the model's files, or null if it isn't one of them or can't be read. */
export async function speechModelFile(name: unknown): Promise<ArrayBuffer | null> {
  if (typeof name !== 'string' || !(SPEECH_MODEL_FILES as readonly string[]).includes(name)) return null;
  try {
    const b = await readFile(path.join(speechModelDir(), name));
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  } catch {
    return null;
  }
}
