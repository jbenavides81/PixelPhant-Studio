import type { AudioBufferSink } from 'mediabunny';
import { makeStretcher } from '../../../shared/stretch';
import { keepsPitch } from '../../../shared/speed';
import { clipEnd, speedOf, type Clip } from '../../../shared/timeline';

// A clip's sound as pieces placed on the timeline, for the preview (timelinePlayer.ts) and the
// export (exporter.ts) alike. At another speed (stop 2f) the sound is stretched as it's read
// (src/shared/stretch.ts): keeping its pitch unless the clip says not to.

export interface PlacedSound {
  buffer: AudioBuffer;
  /** Where the piece starts on the timeline, in seconds. */
  tl: number;
}

/** Stretched sound is handed on in pieces about this long (seconds), not a sliver at a time. */
const PIECE_SECONDS = 0.2;

/**
 * The sound of clip `c` from timeline second `from` (or the clip's start, if later) to the clip's
 * end. `first` is the file's first timestamp; `f` the project's frame rate.
 */
export async function* clipSound(sink: AudioBufferSink, first: number, c: Clip, f: number, from: number): AsyncGenerator<PlacedSound> {
  const s = speedOf(c);
  const start = Math.max(from, c.at / f);
  const end = clipEnd(c) / f;
  if (start >= end) return;
  // Timeline second t shows the file at this second.
  const fileAt = (t: number) => first + (c.in / f + (t - c.at / f)) * s;
  if (s === 1) {
    for await (const { buffer, timestamp } of sink.buffers(fileAt(start), fileAt(end))) yield { buffer, tl: (c.at - c.in) / f + (timestamp - first) };
    return;
  }
  const srcStart = fileAt(start);
  const srcEnd = fileAt(end);
  let stretcher: ReturnType<typeof makeStretcher> | null = null;
  let rate = 0;
  let channels = 0;
  let wanted = 0;
  let fed = 0;
  let made = 0;
  let held: Float32Array[][] = [];
  let heldLength = 0;
  const piece = (parts: Float32Array[][]): AudioBuffer => {
    const length = parts.reduce((n, p) => n + p[0].length, 0);
    const buffer = new AudioBuffer({ length, numberOfChannels: channels, sampleRate: rate });
    for (let ch = 0; ch < channels; ch++) {
      const data = buffer.getChannelData(ch);
      let o = 0;
      for (const p of parts) {
        data.set(p[ch], o);
        o += p[ch].length;
      }
    }
    return buffer;
  };
  /** Takes stretched samples; hands on a piece once there's enough. */
  const keep = function* (out: Float32Array[], last: boolean): Generator<PlacedSound> {
    if (out[0].length) {
      held.push(out);
      heldLength += out[0].length;
    }
    if (heldLength && (last || heldLength >= PIECE_SECONDS * rate)) {
      const buffer = piece(held);
      yield { buffer, tl: start + made / rate };
      made += heldLength;
      held = [];
      heldLength = 0;
    }
  };
  for await (const { buffer, timestamp } of sink.buffers(srcStart, srcEnd)) {
    if (!stretcher) {
      rate = buffer.sampleRate;
      channels = buffer.numberOfChannels;
      wanted = Math.round((srcEnd - srcStart) * rate);
      stretcher = makeStretcher(channels, s, keepsPitch(c));
    }
    // Only the samples from the start point on, and no more than the clip uses.
    const skip = Math.max(0, Math.round((srcStart - timestamp) * rate));
    const take = Math.min(buffer.length - skip, wanted - fed);
    if (take <= 0) continue;
    fed += take;
    const input = Array.from({ length: channels }, (_, ch) => buffer.getChannelData(Math.min(ch, buffer.numberOfChannels - 1)).subarray(skip, skip + take));
    yield* keep(stretcher.push(input), false);
    if (fed >= wanted) break;
  }
  if (stretcher) yield* keep(stretcher.end(), true);
}
