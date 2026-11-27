import type { Project } from '../../../shared/project';
import { clipEnvelope, masterGain, panGains, trackGain } from '../../../shared/mix';
import { envelopeChanges, envelopeValue } from '../../../shared/envelopes';
import type { Clip } from '../../../shared/timeline';
import { clipCrossfades } from '../../../shared/transitions';

// The mixer as sound-engine nodes (docs/Plan_Mixing.md): each piece of a clip plays through its
// own level and fades, then its track's fader (with mute and solo) and pan, then the master fader. It
// works on any BaseAudioContext, so the export (stop 1e) builds the same graph on an
// OfflineAudioContext and gets exactly the mix heard in the preview.

const METER_SIZE = 2048;

/** A peak meter: each side read on its own, so a sound panned to one side reads as loud as it is. */
interface Meter {
  input: AudioNode;
  sides: AnalyserNode[];
}

interface TrackNodes {
  gain: GainNode;
  left: GainNode;
  right: GainNode;
  meter: Meter;
}

export class MixGraph {
  readonly master: GainNode;
  private readonly masterMeter: Meter;
  private readonly tracks = new Map<string, TrackNodes>();
  private readonly scratch = new Float32Array(METER_SIZE);
  /** The pan nodes a clip's piece plays through, to let go of with it. */
  private readonly extra = new WeakMap<GainNode, AudioNode[]>();

  constructor(
    readonly ctx: BaseAudioContext,
    destination: AudioNode,
  ) {
    this.master = ctx.createGain();
    this.masterMeter = this.meter();
    this.master.connect(destination);
    this.master.connect(this.masterMeter.input);
  }

  private meter(): Meter {
    const split = this.ctx.createChannelSplitter(2);
    const sides = [0, 1].map((i) => {
      const a = this.ctx.createAnalyser();
      a.fftSize = METER_SIZE;
      split.connect(a, i);
      return a;
    });
    return { input: split, sides };
  }

  private track(id: string): TrackNodes {
    let t = this.tracks.get(id);
    if (!t) {
      // The fader, then the pan: the two sides apart, each with its own level, then together again.
      // A one-channel (mono) sound is heard on both sides first.
      const gain = this.ctx.createGain();
      // Always two channels out of the fader, mixed the usual way: mono to both sides, and 5.1
      // down to stereo, as the speakers would. (A splitter alone would put mono on the left only.)
      gain.channelCount = 2;
      gain.channelCountMode = 'explicit';
      gain.channelInterpretation = 'speakers';
      const split = this.ctx.createChannelSplitter(2);
      const join = this.ctx.createChannelMerger(2);
      t = { gain, left: this.ctx.createGain(), right: this.ctx.createGain(), meter: this.meter() };
      gain.connect(split);
      split.connect(t.left, 0);
      split.connect(t.right, 1);
      t.left.connect(join, 0, 0);
      t.right.connect(join, 0, 1);
      join.connect(this.master);
      join.connect(t.meter.input);
      this.tracks.set(id, t);
    }
    return t;
  }

  /** Sets every fader, mute and solo from the project: smoothly while sound plays, at once otherwise. */
  apply(project: Project): void {
    const set = (param: AudioParam, value: number) => {
      if (this.ctx.state === 'running') param.setTargetAtTime(value, this.ctx.currentTime, 0.01);
      else {
        param.cancelScheduledValues(0);
        param.value = value;
      }
    };
    set(this.master.gain, masterGain(project));
    for (const t of project.tracks) {
      if (t.kind !== 'audio') continue;
      const nodes = this.track(t.id);
      const pan = panGains(t.pan ?? 0);
      set(nodes.gain.gain, trackGain(project, t));
      set(nodes.left.gain, pan.left);
      set(nodes.right.gain, pan.right);
    }
  }

  /**
   * The node a piece of a clip's sound plays into: its level and fades from `t0` to `t0 + dur`
   * seconds after the clip's start, played from `when` (sound-engine time).
   */
  clipInput(project: Project, trackId: string, clip: Clip, when: number, t0: number, dur: number): GainNode {
    const rate = project.settings.frameRate.num / project.settings.frameRate.den;
    const g = this.ctx.createGain();
    // Crossfades with the clips it overlaps on its track (stop 2d) are part of its level.
    const env = clipEnvelope(clip, rate, t0, t0 + dur, clipCrossfades(project.tracks.find((t) => t.id === trackId), clip));
    if (typeof env === 'number') g.gain.value = env;
    else {
      g.gain.value = env[0];
      g.gain.setValueCurveAtTime(env, when, dur);
    }
    const pan = clip.envelopes?.pan;
    if (!pan?.length) {
      g.connect(this.track(trackId).gain);
      return g;
    }
    // A pan envelope: the clip's two sides, each with its own level over time (the same pan law
    // as the track's), then together again into the track.
    g.channelCount = 2;
    g.channelCountMode = 'explicit';
    g.channelInterpretation = 'speakers';
    const split = this.ctx.createChannelSplitter(2);
    const join = this.ctx.createChannelMerger(2);
    const left = this.ctx.createGain();
    const right = this.ctx.createGain();
    g.connect(split);
    split.connect(left, 0);
    split.connect(right, 1);
    left.connect(join, 0, 0);
    right.connect(join, 0, 1);
    join.connect(this.track(trackId).gain);
    const n = Math.max(2, Math.ceil(dur * 500) + 1);
    const lc = new Float32Array(n);
    const rc = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const p = panGains(envelopeValue(pan, (t0 + (dur * i) / (n - 1)) * rate, 0));
      lc[i] = p.left;
      rc[i] = p.right;
    }
    left.gain.value = lc[0];
    right.gain.value = rc[0];
    if (envelopeChanges(pan, t0 * rate, (t0 + dur) * rate)) {
      left.gain.setValueCurveAtTime(lc, when, dur);
      right.gain.setValueCurveAtTime(rc, when, dur);
    }
    this.extra.set(g, [split, left, right, join]);
    return g;
  }

  /** Lets go of a piece's nodes once it has played (the preview; the export's go with its context). */
  release(input: GainNode): void {
    input.disconnect();
    for (const node of this.extra.get(input) ?? []) node.disconnect();
    this.extra.delete(input);
  }

  /** The loudest sample in the last moment (as a multiplier) for each sound track and the master. */
  peaks(): { master: number; tracks: Record<string, number> } {
    const tracks: Record<string, number> = {};
    for (const [id, t] of this.tracks) tracks[id] = this.peak(t.meter);
    return { master: this.peak(this.masterMeter), tracks };
  }

  private peak(meter: Meter): number {
    let m = 0;
    for (const a of meter.sides) {
      a.getFloatTimeDomainData(this.scratch);
      for (let i = 0; i < this.scratch.length; i++) {
        const v = Math.abs(this.scratch[i]);
        if (v > m) m = v;
      }
    }
    return m;
  }
}
