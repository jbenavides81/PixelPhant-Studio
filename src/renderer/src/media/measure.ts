import { AudioBufferSink } from 'mediabunny';
import { openInput } from './source';

/**
 * The loudest sample (as a multiplier, 1 is full scale) of a file's sound between two times in
 * seconds from its start, for Normalize. Null if the file has no sound that can be played.
 */
export async function measurePeak(path: string, from: number, to: number): Promise<number | null> {
  const opened = await openInput(path);
  try {
    const track = await opened.input.getPrimaryAudioTrack();
    if (!track || !(await track.canDecode())) return null;
    const first = await opened.input.getFirstTimestamp();
    const start = first + from;
    const end = first + to;
    let peak = 0;
    for await (const { buffer, timestamp } of new AudioBufferSink(track).buffers(start, end)) {
      // Only the samples inside the range count.
      const a = Math.max(0, Math.floor((start - timestamp) * buffer.sampleRate));
      const b = Math.min(buffer.length, Math.ceil((end - timestamp) * buffer.sampleRate));
      for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
        const data = buffer.getChannelData(ch);
        for (let i = a; i < b; i++) {
          const v = Math.abs(data[i]);
          if (v > peak) peak = v;
        }
      }
    }
    return peak;
  } finally {
    await opened.close();
  }
}
