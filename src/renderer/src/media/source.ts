import { ALL_FORMATS, CustomSource, Input } from 'mediabunny';

// Opens a media file through the app's file bridge: the main process reads the byte ranges
// Mediabunny asks for, so even a 20 GB file is never loaded whole.

const api = window.pixelphant;

export interface OpenedInput {
  input: Input;
  size: number;
  close: () => Promise<void>;
}

export class MediaOpenError extends Error {}

export async function openInput(path: string): Promise<OpenedInput> {
  const opened = await api.openMedia(path);
  if (!opened.ok) throw new MediaOpenError(opened.message);
  const { handle, size } = opened;
  let closed = false;
  const close = async () => {
    if (closed) return;
    closed = true;
    await api.closeMedia(handle);
  };
  const source = new CustomSource({
    getSize: () => size,
    read: (start, end) => api.readMedia(handle, start, end),
    prefetchProfile: 'fileSystem',
    maxCacheSize: 32 * 1024 * 1024,
  });
  const input = new Input({ source, formats: ALL_FORMATS });
  return {
    input,
    size,
    close: async () => {
      try {
        input.dispose();
      } catch {
        // Already disposed.
      }
      await close();
    },
  };
}

/** Reads a whole small file (a picture) through the bridge. */
export async function readWhole(path: string, maxBytes: number, tooBig = 'This picture is too big to use.'): Promise<Uint8Array<ArrayBuffer>> {
  const opened = await api.openMedia(path);
  if (!opened.ok) throw new MediaOpenError(opened.message);
  try {
    if (opened.size > maxBytes) throw new MediaOpenError(tooBig);
    const out = new Uint8Array(opened.size);
    const step = 32 * 1024 * 1024;
    for (let at = 0; at < opened.size; at += step) out.set(await api.readMedia(opened.handle, at, Math.min(opened.size, at + step)), at);
    return out;
  } finally {
    await api.closeMedia(opened.handle);
  }
}

/** How many background jobs (thumbnails, waveforms) run at once: a quarter of the processor's threads, 2 to 6. */
export const BACKGROUND_JOBS = Math.max(2, Math.min(6, Math.floor((navigator.hardwareConcurrency || 8) / 4)));

/** Runs jobs a few at a time, so background work never crowds out playback. */
export function limiter(concurrency: number) {
  let running = 0;
  const queue: (() => void)[] = [];
  const next = () => {
    if (running >= concurrency || queue.length === 0) return;
    running++;
    queue.shift()!();
  };
  return <T>(job: () => Promise<T>): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      queue.push(() => {
        job()
          .then(resolve, reject)
          .finally(() => {
            running--;
            next();
          });
      });
      next();
    });
}
