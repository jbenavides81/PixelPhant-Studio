// Changing sound's speed (stop 2f, docs/Plan_Phase2.md sections 2.6 and 4.3), shared by the preview
// and the export so they sound the same. Plain code, no packages.
//
// Keeping the pitch uses WSOLA (waveform-similarity overlap-add): the sound is cut into short,
// overlapping slices (about 21 ms: short, so a sharp start like a clap stays in its place within
// a frame) taken `tempo` times as far apart as they're laid down, and each slice is nudged (by up
// to about 5 ms) to where it lines up best with the one before, so the joins don't click or
// warble. Voices and music keep their pitch; only the timing changes.
//
// Without keeping the pitch, the sound is simply played faster or slower (resampled), so it goes
// up or down in pitch, as a tape would.
//
// Both work as a stream: push the source's samples in as they're read, and take the stretched
// samples out, so a long clip never has to be held in memory. Output sample n lines up with
// source sample n × tempo.

const FRAME = 1024;
const HOP = FRAME / 2;
const SEEK = 256;
/** The search compares every few samples, which finds the same best place for much less work. */
const STEP = 2;

const WINDOW = (() => {
  const w = new Float32Array(FRAME);
  // A Hann window: at half overlap, neighbouring slices add up to exactly one.
  for (let i = 0; i < FRAME; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / FRAME);
  return w;
})();

export interface Stretcher {
  /** Takes source samples (one array a channel, the same length) and gives back the stretched samples ready so far. */
  push(input: readonly Float32Array[]): Float32Array[];
  /** No more source: gives back the rest. */
  end(): Float32Array[];
}

/** A stretcher for `channels` channels: `tempo` source seconds a second (0.5 is half speed, longer). */
export function makeStretcher(channels: number, tempo: number, keepPitch: boolean): Stretcher {
  return keepPitch && tempo !== 1 ? new Wsola(channels, tempo) : new Resampler(channels, tempo);
}

/** A growing buffer of samples, one array a channel, with an absolute position for its first sample. */
class Store {
  data: Float32Array[];
  start = 0;
  length = 0;
  constructor(channels: number) {
    this.data = Array.from({ length: channels }, () => new Float32Array(16384));
  }
  push(input: readonly Float32Array[]) {
    const n = input[0]?.length ?? 0;
    if (this.length + n > this.data[0].length) {
      const size = Math.max(this.data[0].length * 2, this.length + n);
      this.data = this.data.map((d) => {
        const next = new Float32Array(size);
        next.set(d.subarray(0, this.length));
        return next;
      });
    }
    for (let c = 0; c < this.data.length; c++) this.data[c].set(input[c] ?? input[0], this.length);
    this.length += n;
  }
  /** Lets go of everything before absolute position `pos`. */
  drop(pos: number) {
    const k = Math.min(this.length, Math.max(0, Math.floor(pos) - this.start));
    if (k <= 0) return;
    for (const d of this.data) d.copyWithin(0, k, this.length);
    this.start += k;
    this.length -= k;
  }
  /** The sample at absolute position `pos` of channel `c` (0 outside). */
  at(c: number, pos: number): number {
    const i = pos - this.start;
    return i >= 0 && i < this.length ? this.data[c][i] : 0;
  }
  get end() {
    return this.start + this.length;
  }
}

class Wsola implements Stretcher {
  private readonly src: Store;
  /** Where the next slice is taken from, in source samples (counting the half slice of silence before the source). */
  private next = 0;
  /** Where the last slice was taken from, after nudging; the next one should carry on from there. */
  private prev = -1;
  private readonly tail: Float32Array[];
  /** The first half slice of output is the silence before the source, and isn't given out. */
  private skip = HOP;
  /** Source samples pushed, and stretched samples given out: at the end, exactly source ÷ tempo. */
  private pushed = 0;
  private given = 0;

  constructor(
    private readonly channels: number,
    private readonly tempo: number,
  ) {
    this.src = new Store(channels);
    this.tail = Array.from({ length: channels }, () => new Float32Array(HOP));
    // Half a slice of silence first, so the first slice's fade-in falls before the sound.
    this.src.push(Array.from({ length: channels }, () => new Float32Array(HOP)));
  }

  push(input: readonly Float32Array[]): Float32Array[] {
    this.src.push(input);
    this.pushed += input[0]?.length ?? 0;
    return this.run();
  }

  end(): Float32Array[] {
    // Silence after, so the last of the sound is laid down too (enough for the fastest speed).
    this.src.push(Array.from({ length: this.channels }, () => new Float32Array(4 * FRAME + SEEK)));
    return this.run();
  }

  /**
   * How well a slice from `pos` lines up with the natural carry-on of the last one (the first
   * channel), by shape, not by loudness: a loud part isn't a better match just for being loud.
   */
  private score(pos: number, want: number): number {
    let s = 0;
    let e = 0;
    for (let i = 0; i < FRAME; i += STEP) {
      const a = this.src.at(0, pos + i);
      s += a * this.src.at(0, want + i);
      e += a * a;
    }
    return e > 1e-12 ? s / Math.sqrt(e) : 0;
  }

  private run(): Float32Array[] {
    const out: number[][] = Array.from({ length: this.channels }, () => []);
    // A slice is laid down once everything it might be taken from, and the carry-on it's matched
    // against, has been read.
    const ready = () => Math.max(Math.round(this.next) + SEEK, this.prev + HOP) + FRAME <= this.src.end;
    while (ready()) {
      const target = Math.round(this.next);
      let pos = target;
      if (this.prev >= 0) {
        const want = this.prev + HOP;
        // Staying where it is wins unless somewhere lines up clearly better (in silence, nowhere does).
        let best = this.score(target, want) + 1e-9;
        for (let d = -SEEK; d <= SEEK; d += STEP) {
          const p = target + d;
          if (p < this.src.start || d === 0) continue;
          const sc = this.score(p, want);
          if (sc > best) {
            best = sc;
            pos = p;
          }
        }
      }
      for (let c = 0; c < this.channels; c++) {
        const tail = this.tail[c];
        const o = out[c];
        for (let i = 0; i < HOP; i++) o.push(tail[i] + this.src.at(c, pos + i) * WINDOW[i]);
        for (let i = 0; i < HOP; i++) tail[i] = this.src.at(c, pos + HOP + i) * WINDOW[HOP + i];
      }
      this.prev = pos;
      this.next += HOP * this.tempo;
      this.src.drop(Math.min(this.prev + HOP, Math.round(this.next) - SEEK) - 1);
    }
    return this.take(out);
  }

  private take(out: number[][]): Float32Array[] {
    let arrays = out.map((o) => Float32Array.from(o));
    if (this.skip > 0) {
      const k = Math.min(this.skip, arrays[0].length);
      arrays = arrays.map((a) => a.subarray(k));
      this.skip -= k;
    }
    // Never more than the whole source makes, stretched.
    const room = Math.max(0, Math.round(this.pushed / this.tempo) - this.given);
    if (arrays[0].length > room) arrays = arrays.map((a) => a.subarray(0, room));
    this.given += arrays[0].length;
    return arrays;
  }
}

/** Plays the sound faster or slower, changing its pitch too: each output sample read between source samples. */
class Resampler implements Stretcher {
  private readonly src: Store;
  /** The source position of the next output sample. */
  private pos = 0;
  constructor(
    private readonly channels: number,
    private readonly tempo: number,
  ) {
    this.src = new Store(channels);
  }
  push(input: readonly Float32Array[]): Float32Array[] {
    this.src.push(input);
    return this.run(this.src.end - 1);
  }
  end(): Float32Array[] {
    return this.run(this.src.end);
  }
  private run(until: number): Float32Array[] {
    const out: number[][] = Array.from({ length: this.channels }, () => []);
    while (this.pos < until) {
      const i = Math.floor(this.pos);
      const f = this.pos - i;
      for (let c = 0; c < this.channels; c++) out[c].push(this.src.at(c, i) * (1 - f) + this.src.at(c, i + 1) * f);
      this.pos += this.tempo;
    }
    this.src.drop(Math.floor(this.pos) - 1);
    return out.map((o) => Float32Array.from(o));
  }
}
