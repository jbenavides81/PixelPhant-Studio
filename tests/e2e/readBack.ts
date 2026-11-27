import { execFileSync } from 'node:child_process';
import path from 'node:path';
import electronPath from 'electron';
import { ROOT } from './helpers';

export interface ReadBack {
  duration: number;
  video: { width: number; height: number; codec: string; frames: number; rate: number; ids: number[]; light: number[]; times: number[]; colours?: number[][][]; boxes?: (number[] | null)[] } | null;
  audio: { codec: string; sampleRate: number; channels: number; duration: number; onset: number | null; peaks: number[]; peaksRight: number[]; rms?: number[]; crossings?: number[] } | null;
}

/**
 * Reads an exported file back with Mediabunny (tests/e2e/read-back.cjs), decoding every frame unless
 * quick. points (fractions of the width and height) are read as colours in every frame.
 */
export function readBack(file: string, quick = false, points: [number, number][] = [], box = false): ReadBack {
  const env: NodeJS.ProcessEnv = { ...process.env, READBACK_QUICK: quick ? '1' : '0', READBACK_POINTS: points.map((p) => p.join(',')).join(';'), READBACK_BOX: box ? '1' : '0' };
  delete env.ELECTRON_RUN_AS_NODE;
  const out = execFileSync(electronPath as unknown as string, [path.join(ROOT, 'tests/e2e/read-back.cjs'), file], { env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 300_000 });
  const line = out.split(/\r?\n/).find((l) => l.startsWith('READBACK'));
  if (!line || line.startsWith('READBACK-ERROR')) throw new Error(`Couldn't read ${file} back: ${line ?? out}`);
  return JSON.parse(line.slice('READBACK '.length)) as ReadBack;
}
