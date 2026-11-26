import { describe, expect, it } from 'vitest';
import {
  clampDb,
  clipEnvelope,
  dbText,
  dbToGain,
  FADE_SHAPES,
  fadeCurve,
  gainToDb,
  masterGain,
  normalizeLevel,
  onlyMixerChanged,
  pictureFade,
  setClipGain,
  setFade,
  setFadeShape,
  matchFades,
  setMasterLevel,
  setTrackMix,
  soundFade,
  trackGain,
} from '../../src/shared/mix';
import { newProject, parseProject, PROJECT_VERSION, serializeProject, type Project } from '../../src/shared/project';
import { findClip, insertMedia, linkClips, splitClips, timelineProblems, trimClip, unlinkClips, type Clip } from '../../src/shared/timeline';

type Media = Project['media'][number];

const video: Media = {
  id: 'm1',
  kind: 'video',
  duration: 10,
  path: 'D:\\Footage\\a.mp4',
  relativePath: '',
  size: 1,
  modified: '',
  fingerprint: 'a',
  video: { codec: 'avc1', width: 1920, height: 1080, frameRate: { num: 30, den: 1 } },
  audio: { codec: 'mp4a.40.2', channels: 2, sampleRate: 48000 },
};

/** A 1080p30 project with a 10-second video (c1) and its linked sound (c2) at frame 0. */
function project(): Project {
  const p = newProject();
  p.media.push(video);
  return insertMedia(p, ['m1'], 0).project;
}

const clip = (p: Project, id: string) => findClip(p, id)!.clip;
const db = (gain: number) => gainToDb(gain);

describe('levels', () => {
  it('converts between dB and multipliers: 0 dB is 1, -6 dB about a half, -60 dB and below silent', () => {
    expect(dbToGain(0)).toBe(1);
    expect(dbToGain(-6)).toBeCloseTo(0.501, 3);
    expect(dbToGain(12)).toBeCloseTo(3.981, 3);
    expect(dbToGain(-60)).toBe(0);
    expect(gainToDb(0.5)).toBeCloseTo(-6.02, 2);
    expect(gainToDb(0)).toBe(-Infinity);
  });

  it('keeps levels between silent and +12 dB, to a tenth of a dB, and writes them plainly', () => {
    expect(clampDb(20)).toBe(12);
    expect(clampDb(-100)).toBe(-60);
    expect(clampDb(-3.14159)).toBe(-3.1);
    expect(clampDb(Infinity)).toBe(12);
    expect(clampDb(-Infinity)).toBe(-60);
    expect(dbText(0)).toBe('0.0 dB');
    expect(dbText(3.5)).toBe('+3.5 dB');
    expect(dbText(-6)).toBe('\u22126.0 dB');
    expect(dbText(-60)).toBe('Silent');
  });

  it('normalize: the level that puts the loudest point at -1 dB; nothing for silence', () => {
    expect(normalizeLevel(1)).toBe(-1);
    expect(normalizeLevel(0.5)).toBeCloseTo(5, 1);
    expect(normalizeLevel(0.001)).toBe(12);
    expect(normalizeLevel(0)).toBeNull();
  });
});

describe('fade shapes', () => {
  it('every shape starts at 0 and ends at 1, and only ever rises', () => {
    for (const { id } of FADE_SHAPES) {
      expect(fadeCurve(id, 0)).toBe(0);
      expect(fadeCurve(id, 1)).toBe(1);
      let last = 0;
      for (let i = 1; i <= 100; i++) {
        const v = fadeCurve(id, i / 100);
        expect(v).toBeGreaterThanOrEqual(last);
        last = v;
      }
    }
  });

  it('smooth is half way at the middle; fast is ahead of linear and slow behind it', () => {
    expect(fadeCurve('smooth', 0.5)).toBe(0.5);
    expect(fadeCurve('linear', 0.25)).toBe(0.25);
    expect(fadeCurve('fast', 0.25)).toBeGreaterThan(0.25);
    expect(fadeCurve('slow', 0.25)).toBeLessThan(0.25);
  });
});

describe('picture fades, frame by frame', () => {
  const c: Clip = { id: 'c1', media: 'm1', in: 0, out: 100, at: 50, fadeIn: { frames: 10, shape: 'linear' }, fadeOut: { frames: 20, shape: 'linear' } };

  it('a fade-in shows the first frame black and is at full brightness on frame n', () => {
    expect(pictureFade(c, 50)).toBe(0);
    expect(pictureFade(c, 55)).toBe(0.5);
    expect(pictureFade(c, 59)).toBeCloseTo(0.9);
    expect(pictureFade(c, 60)).toBe(1);
  });

  it('a fade-out shows the last frame black, and is full brightness n frames before it', () => {
    expect(pictureFade(c, 149)).toBe(0);
    expect(pictureFade(c, 139)).toBe(0.5);
    expect(pictureFade(c, 129)).toBe(1);
    expect(pictureFade(c, 100)).toBe(1);
  });

  it('with no fades, every frame is as it is', () => {
    expect(pictureFade({ ...c, fadeIn: undefined, fadeOut: undefined }, 50)).toBe(1);
  });
});

describe('sound fades and clip levels, to the sample', () => {
  const c: Clip = { id: 'c2', media: 'm1', in: 0, out: 300, at: 0, gain: -6, fadeIn: { frames: 30, shape: 'smooth' }, fadeOut: { frames: 15, shape: 'linear' } };

  it('a fade-in starts silent at the clip start and reaches full level n frames later', () => {
    expect(soundFade(c, 0, 30)).toBe(0);
    expect(soundFade(c, 0.5, 30)).toBe(0.5);
    expect(soundFade(c, 1, 30)).toBe(1);
  });

  it('a fade-out is silent exactly at the clip end', () => {
    expect(soundFade(c, 10, 30)).toBe(0);
    expect(soundFade(c, 9.75, 30)).toBeCloseTo(0.5);
    expect(soundFade(c, 9.5, 30)).toBe(1);
  });

  it('between the fades the level is one number: the clip level, exactly', () => {
    const env = clipEnvelope(c, 30, 2, 3);
    expect(typeof env).toBe('number');
    expect(db(env as number)).toBeCloseTo(-6, 6);
  });

  it('in a fade, a smooth line of values at least every 2 ms, from the exact start to the exact end', () => {
    const env = clipEnvelope(c, 30, 0, 1) as Float32Array;
    expect(env.length).toBeGreaterThanOrEqual(501);
    expect(env[0]).toBe(0);
    expect(db(env[env.length - 1])).toBeCloseTo(-6, 4);
    expect(env[(env.length - 1) / 2]).toBeCloseTo(dbToGain(-6) * 0.5, 6);
    // A piece starting in the middle of the fade starts at the right value.
    const piece = clipEnvelope(c, 30, 0.25, 0.3) as Float32Array;
    expect(piece[0]).toBeCloseTo(dbToGain(-6) * fadeCurve('smooth', 0.25), 6);
  });
});

describe('the mixer: faders, mute, solo, master', () => {
  it('a track plays at its fader level; mute silences it; with any track solo, only solo tracks play', () => {
    let p = project();
    const a1 = () => p.tracks.find((t) => t.id === 'a1')!;
    expect(trackGain(p, a1())).toBe(1);
    p = setTrackMix(p, 'a1', { level: -6 });
    expect(db(trackGain(p, a1()))).toBeCloseTo(-6, 6);
    p = setTrackMix(p, 'a1', { mute: true });
    expect(trackGain(p, a1())).toBe(0);
    p = setTrackMix(p, 'a1', { mute: false });
    p = { ...p, tracks: [...p.tracks, { id: 'a2', kind: 'audio', clips: [] }] };
    p = setTrackMix(p, 'a2', { solo: true });
    expect(trackGain(p, a1())).toBe(0);
    expect(trackGain(p, p.tracks.find((t) => t.id === 'a2')!)).toBe(1);
  });

  it('default values are left out of the file, so an untouched project is unchanged', () => {
    const p = project();
    const q = setTrackMix(setTrackMix(p, 'a1', { level: -3, mute: true }), 'a1', { level: 0, mute: false });
    expect(q.tracks.find((t) => t.id === 'a1')).toEqual(p.tracks.find((t) => t.id === 'a1'));
    expect(setTrackMix(p, 'a1', { level: 0 })).toBe(p);
    expect(setMasterLevel(setMasterLevel(p, -2), 0)).toEqual(p);
    expect(db(masterGain(setMasterLevel(p, -2)))).toBeCloseTo(-2, 6);
  });

  it('moving a fader is a mixer-only change (playback carries on); a fade is not', () => {
    const p = project();
    expect(onlyMixerChanged(p, setTrackMix(p, 'a1', { level: -3 }))).toBe(true);
    expect(onlyMixerChanged(p, setMasterLevel(p, -3))).toBe(true);
    expect(onlyMixerChanged(p, setFade(p, ['c1'], 'in', 10))).toBe(false);
    expect(onlyMixerChanged(p, setClipGain(p, ['c2'], -3))).toBe(false);
  });
});

describe('clip levels and fades as edits', () => {
  it("a level set on a video clip goes to its own sound; 0 dB is left out of the file", () => {
    const p = project();
    const q = setClipGain(p, ['c1'], -4.04);
    expect(clip(q, 'c2').gain).toBe(-4);
    expect(clip(q, 'c1').gain).toBeUndefined();
    expect('gain' in clip(setClipGain(q, ['c2'], 0), 'c2')).toBe(false);
    expect(setClipGain(p, ['c2'], 0)).toBe(p);
  });

  it('a fade goes on the clip asked for (with its partner only when asked), keeps its shape, and never overlaps the other fade', () => {
    let p = project();
    p = setFade(p, ['c1'], 'in', 30);
    expect(clip(p, 'c1').fadeIn).toEqual({ frames: 30, shape: 'smooth' });
    // The sound has its own fades (docs/Plan_SplitEdits.md).
    expect(clip(p, 'c2').fadeIn).toBeUndefined();
    p = setFade(p, ['c1'], 'in', 30, undefined, { withPartners: true });
    expect(clip(p, 'c2').fadeIn).toEqual({ frames: 30, shape: 'smooth' });
    p = setFadeShape(p, ['c2'], 'in', 'fast');
    expect(clip(p, 'c2').fadeIn!.shape).toBe('fast');
    expect(clip(p, 'c1').fadeIn!.shape).toBe('smooth');
    p = setFadeShape(p, ['c2'], 'in', 'fast', { withPartners: true });
    expect(clip(p, 'c1').fadeIn!.shape).toBe('fast');
    p = setFade(p, ['c1'], 'in', 60);
    expect(clip(p, 'c1').fadeIn).toEqual({ frames: 60, shape: 'fast' });
    p = setFade(p, ['c1'], 'out', 1000);
    expect(clip(p, 'c1').fadeOut!.frames).toBe(300 - 60);
    expect(setFadeShape(project(), ['c1'], 'out', 'slow')).toEqual(project());
    p = setFade(p, ['c1'], 'in', 0);
    expect(clip(p, 'c1').fadeIn).toBeUndefined();
    expect(clip(p, 'c2').fadeIn).toEqual({ frames: 30, shape: 'fast' });
    expect(timelineProblems(p)).toEqual([]);
  });

  it('trimming keeps the fades, shortened if the clip gets too short for them', () => {
    const both = { withPartners: true };
    let p = setFade(setFade(project(), ['c1'], 'in', 30, undefined, both), ['c1'], 'out', 30, undefined, both);
    p = trimClip(p, 'c1', 'start', 100);
    expect(clip(p, 'c1').fadeIn!.frames).toBe(30);
    p = trimClip(p, 'c1', 'end', 140);
    expect(clip(p, 'c1').fadeIn!.frames).toBe(30);
    expect(clip(p, 'c1').fadeOut!.frames).toBe(10);
    expect(clip(p, 'c2').fadeOut!.frames).toBe(10);
    expect(timelineProblems(p)).toEqual([]);
  });

  it('a split gives the fade-in to the first half and the fade-out to the second; both keep the level', () => {
    let p = setClipGain(setFade(setFade(project(), ['c2'], 'in', 30), ['c2'], 'out', 45), ['c2'], -3);
    const r = splitClips(p, null, 150);
    p = r.project;
    const halves = p.tracks.find((t) => t.kind === 'audio')!.clips;
    expect(halves.map((c) => [c.fadeIn?.frames ?? 0, c.fadeOut?.frames ?? 0, c.gain])).toEqual([
      [30, 0, -3],
      [0, 45, -3],
    ]);
    expect(timelineProblems(p)).toEqual([]);
  });

  it('linking a picture and its sound keeps each one\u2019s fades; Match fades copies them across', () => {
    let p = unlinkClips(setFade(project(), ['c1'], 'in', 20), ['c1']);
    p = setFade(p, ['c2'], 'out', 12);
    p = linkClips(p, ['c1', 'c2']);
    expect(clip(p, 'c1').linkedTo).toBe('c2');
    expect(clip(p, 'c2').fadeIn).toBeUndefined();
    expect(clip(p, 'c2').fadeOut).toEqual({ frames: 12, shape: 'smooth' });
    p = matchFades(p, 'c1');
    expect(clip(p, 'c2').fadeIn).toEqual({ frames: 20, shape: 'smooth' });
    expect(clip(p, 'c2').fadeOut).toBeUndefined();
    expect(matchFades(p, 'c1')).toBe(p);
    // From the sound's side, onto the picture.
    p = matchFades(setFade(p, ['c2'], 'out', 40, 'slow'), 'c2');
    expect(clip(p, 'c1').fadeOut).toEqual({ frames: 40, shape: 'slow' });
    expect(timelineProblems(p)).toEqual([]);
  });
});

describe('project format 2', () => {
  it('a version 1 project opens unchanged, as the current version with everything at its default', () => {
    const v1 = { ...project(), version: 1 };
    const r = parseProject(JSON.stringify(v1));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.project.version).toBe(PROJECT_VERSION);
    expect(r.project.tracks).toEqual(v1.tracks);
    expect(r.project.master).toBeUndefined();
    expect(JSON.parse(serializeProject(r.project)).version).toBe(PROJECT_VERSION);
  });

  it('levels, fades, the mixer and the master are saved and read back exactly', () => {
    let p = setFade(setFade(project(), ['c1'], 'in', 15), ['c1'], 'out', 20, 'slow');
    p = setClipGain(p, ['c2'], -7.5);
    p = setTrackMix(p, 'a1', { level: 3, solo: true });
    p = setMasterLevel(p, -1.5);
    const r = parseProject(serializeProject(p));
    expect(r.ok && r.project).toEqual(p);
  });

  it('damaged levels and fades are refused, not guessed', () => {
    const p = project();
    const bad = (f: (x: Record<string, any>) => void) => {
      const raw = JSON.parse(serializeProject(p));
      f(raw);
      return parseProject(JSON.stringify(raw)).ok;
    };
    expect(bad((x) => (x.tracks[1].clips[0].gain = 40))).toBe(false);
    expect(bad((x) => (x.tracks[1].clips[0].fadeIn = { frames: 200, shape: 'smooth' }))).toBe(true);
    expect(bad((x) => (x.tracks[1].clips[0].fadeIn = { frames: 200, shape: 'wobbly' }))).toBe(false);
    expect(
      bad((x) => {
        x.tracks[1].clips[0].fadeIn = { frames: 200, shape: 'smooth' };
        x.tracks[1].clips[0].fadeOut = { frames: 200, shape: 'smooth' };
      }),
    ).toBe(false);
    expect(bad((x) => (x.master = { level: 'loud' }))).toBe(false);
    expect(bad((x) => (x.tracks[1].mute = 'yes'))).toBe(false);
  });
});
