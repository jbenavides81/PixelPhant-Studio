import type { Project } from '../../../shared/project';
import { clipEnvelope, masterGain, trackGain } from '../../../shared/mix';
import type { Clip } from '../../../shared/timeline';

// The mixer as sound-engine nodes (docs/Plan_Mixing.md): each piece of a clip plays through its
// own level and fades, then its track's fader (with mute and solo), then the master fader. It
// works on any BaseAudioContext, so the export (stop 1e) builds the same graph on an
// OfflineAudioContext and gets exactly the mix heard in the preview.

const METER_SIZE = 2048;

interface TrackNodes {
  gain: GainNode;
  meter: AnalyserNode;
}

export class MixGraph {
  readonly master: GainNode;
  private readonly masterMeter: AnalyserNode;
  private readonly tracks = new Map<string, TrackNodes>();
  private readonly scratch = new Float32Array(METER_SIZE);

  constructor(
    readonly ctx: BaseAudioContext,
    destination: AudioNode,
  ) {
    this.master = ctx.createGain();
    this.masterMeter = this.meter();
    this.master.connect(destination);
    this.master.connect(this.masterMeter);
  }

  private meter(): AnalyserNode {
    const a = this.ctx.createAnalyser();
    a.fftSize = METER_SIZE;
    return a;
  }

  private track(id: string): TrackNodes {
    let t = this.tracks.get(id);
    if (!t) {
      t = { gain: this.ctx.createGain(), meter: this.meter() };
      t.gain.connect(this.master);
      t.gain.connect(t.meter);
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
    for (const t of project.tracks) if (t.kind === 'audio') set(this.track(t.id).gain.gain, trackGain(project, t));
  }

  /**
   * The node a piece of a clip's sound plays into: its level and fades from `t0` to `t0 + dur`
   * seconds after the clip's start, played from `when` (sound-engine time).
   */
  clipInput(project: Project, trackId: string, clip: Clip, when: number, t0: number, dur: number): GainNode {
    const rate = project.settings.frameRate.num / project.settings.frameRate.den;
    const g = this.ctx.createGain();
    const env = clipEnvelope(clip, rate, t0, t0 + dur);
    if (typeof env === 'number') g.gain.value = env;
    else {
      g.gain.value = env[0];
      g.gain.setValueCurveAtTime(env, when, dur);
    }
    g.connect(this.track(trackId).gain);
    return g;
  }

  /** The loudest sample in the last moment (as a multiplier) for each sound track and the master. */
  peaks(): { master: number; tracks: Record<string, number> } {
    const tracks: Record<string, number> = {};
    for (const [id, t] of this.tracks) tracks[id] = this.peak(t.meter);
    return { master: this.peak(this.masterMeter), tracks };
  }

  private peak(a: AnalyserNode): number {
    a.getFloatTimeDomainData(this.scratch);
    let m = 0;
    for (let i = 0; i < this.scratch.length; i++) {
      const v = Math.abs(this.scratch[i]);
      if (v > m) m = v;
    }
    return m;
  }
}
