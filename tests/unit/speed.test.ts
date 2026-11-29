import { describe, expect, it } from 'vitest';
import { newProject, parseProject, PROJECT_VERSION, serializeProject, type Project } from '../../src/shared/project';
import { clipEnd, findClip, insertMedia, sourceSeconds, splitClips, timelineProblems, trimRange } from '../../src/shared/timeline';
import { canChangeSpeed, clampSpeed, keepsPitch, setKeepPitch, setSpeed, speedText, stretchSpeed } from '../../src/shared/speed';
import { makeStretcher } from '../../src/shared/stretch';
import { setFade } from '../../src/shared/mix';
import { addPoint } from '../../src/shared/envelopes';
import { setTrackOptions } from '../../src/shared/tracks';
import { insertTitle } from '../../src/shared/titles';

type Media = Project['media'][number];

function media(id: string, kind: Media['kind'], seconds: number | null): Media {
  return {
    id,
    kind,
    duration: seconds,
    path: `D:\\Footage\\${id}`,
    relativePath: '',
    size: 1,
    modified: '',
    fingerprint: id,
    ...(kind !== 'audio' ? { video: { codec: 'avc1', width: 1920, height: 1080, frameRate: { num: 30, den: 1 } } } : {}),
    ...(kind !== 'image' ? { audio: { codec: 'mp4a.40.2', channels: 2, sampleRate: 48000 } } : {}),
  };
}

/** A 30 fps project: m1 a 10 s video with sound (300 frames) at 0, m2 a 4 s video after it, and a picture m3. */
function base(): Project {
  let p = newProject();
  p.media.push(media('m1', 'video', 10), media('m2', 'video', 4), media('m3', 'image', null));
  p = insertMedia(p, ['m1'], 0).project; // c1 picture, c2 sound
  p = insertMedia(p, ['m2'], 300).project; // c3, c4
  return p;
}

const ok = (p: Project) => {
  expect(timelineProblems(p)).toEqual([]);
  return p;
};
const clip = (p: Project, id: string) => findClip(p, id)!.clip;

describe('speed', () => {
  it('half speed: twice as long, the same part of the file, the sound with it, later clips moving along', () => {
    const p = ok(setSpeed(base(), ['c1'], 50));
    expect(clip(p, 'c1')).toMatchObject({ at: 0, in: 0, out: 600, speed: 50 });
    expect(clip(p, 'c2')).toMatchObject({ at: 0, in: 0, out: 600, speed: 50 });
    expect(clip(p, 'c3').at).toBe(600);
    expect(speedText(clip(p, 'c1'))).toBe('50%');
    // Frame 100 of the timeline shows the file's frame 50 (half a frame on, for the closest).
    expect(sourceSeconds(p, clip(p, 'c1'), 100, 30)).toBeCloseTo(50 / 30 + 0.5 / 30 - 1e-6, 9);
  });

  it('double speed: half as long, leaving a gap; 33%; back to 100% is as it was', () => {
    const b = base();
    const fast = ok(setSpeed(b, ['c3'], 200));
    expect(clipEnd(clip(fast, 'c3'))).toBe(360);
    const third = ok(setSpeed(b, ['c3'], 33));
    // 120 frames of file at 33% would be 364 timeline frames, but only 363 fit before the file ends.
    expect(clip(third, 'c3').out - clip(third, 'c3').in).toBe(363);
    const back = ok(setSpeed(setSpeed(b, ['c3'], 50), ['c3'], 100));
    expect(clip(back, 'c3')).toEqual(clip(b, 'c3'));
    expect(setSpeed(b, ['c3'], 100)).toBe(b);
  });

  it('limits: 25% to 400%, to a tenth; never past the end of the file; not for pictures or titles; not on locked tracks', () => {
    expect([clampSpeed(10), clampSpeed(1000), clampSpeed(33.333)]).toEqual([25, 400, 33.3]);
    // Trimmed to start halfway into its file, a slower clip can only run to the file's end.
    let p = base();
    p = { ...p, tracks: p.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => (c.id === 'c1' || c.id === 'c2' ? { ...c, in: 150, at: 150 } : c)) })) };
    ok(p);
    const slow = ok(setSpeed(p, ['c1'], 50));
    expect(clip(slow, 'c1').in * 0.5 + (clip(slow, 'c1').out - clip(slow, 'c1').in) * 0.5).toBeLessThanOrEqual(300);
    const pic = insertMedia(newProject(), [], 0).project;
    void pic;
    let q = newProject();
    q.media.push(media('m3', 'image', null));
    q = insertMedia(q, ['m3'], 0).project;
    expect(canChangeSpeed(q, clip(q, 'c1'))).toBe(false);
    expect(setSpeed(q, ['c1'], 50)).toBe(q);
    const t = insertTitle(newProject(), 'plain', 0);
    expect(setSpeed(t.project, [t.clipId!], 50)).toBe(t.project);
    const locked = setTrackOptions(base(), 'a1', { lock: true });
    expect(setSpeed(locked, ['c1'], 50)).toBe(locked);
  });

  it("trimming at another speed is limited by the file's length, in timeline frames", () => {
    const p = setSpeed(base(), ['c3'], 50);
    // 4 s of file at half speed is 240 timeline frames, which it already uses (from 300).
    expect(trimRange(p, 'c3', 'end')!.max).toBe(300 + 240);
  });

  it('fades and envelope points stretch with the clip; splitting keeps the speed and the sync', () => {
    let p = setFade(base(), ['c1'], 'in', 30);
    p = addPoint(p, 'c2', 'volume', 100, -6).project;
    const slow = ok(setSpeed(p, ['c1'], 50));
    expect(clip(slow, 'c1').fadeIn!.frames).toBe(60);
    expect(clip(slow, 'c2').envelopes!.volume!.map((x) => x.f)).toEqual([200]);
    const s = splitClips(slow, ['c1'], 301);
    ok(s.project);
    for (const id of s.newIds) expect(clip(s.project, id).speed).toBe(50);
  });

  it('Ctrl+Alt-dragging the end: the speed that ends the clip there', () => {
    const p = base();
    expect(stretchSpeed(p, 'c3', 300 + 240)).toBe(50);
    expect(stretchSpeed(p, 'c3', 300 + 60)).toBe(200);
    expect(stretchSpeed(p, 'c3', 300 + 2000)).toBe(25);
    expect(stretchSpeed(p, 'c3', 301)).toBe(400);
  });

  it('keeping the pitch is the default, and is set on the sound', () => {
    const p = base();
    expect(keepsPitch(clip(p, 'c2'))).toBe(true);
    const off = setKeepPitch(p, ['c1'], false);
    expect(clip(off, 'c2').keepPitch).toBe(false);
    expect(clip(off, 'c1').keepPitch).toBeUndefined();
    expect(setKeepPitch(off, ['c2'], true)).toEqual(p);
  });

  it('project format 8: speeds are saved and read back; partners at different speeds, or a picture with one, are damaged', () => {
    const p = setKeepPitch(setSpeed(base(), ['c1'], 33.3), ['c2'], false);
    const text = serializeProject(p);
    expect(PROJECT_VERSION).toBeGreaterThanOrEqual(8);
    const r = parseProject(text);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.project.tracks).toEqual(p.tracks);
    const odd = structuredClone(p);
    odd.tracks[1].clips[0].speed = 60;
    expect(parseProject(JSON.stringify(odd)).ok).toBe(false);
    expect(parseProject(JSON.stringify({ ...base(), version: 7 })).ok).toBe(true);
  });
});

/** A sine wave, `seconds` long. */
function sine(freq: number, seconds: number, sr = 48000, level = 0.5): Float32Array {
  const n = Math.round(seconds * sr);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = level * Math.sin((2 * Math.PI * freq * i) / sr);
  return out;
}

/** Stretches mono samples, fed in pieces as a file is read. */
function stretch(x: Float32Array, tempo: number, keep: boolean, piece = 4096): Float32Array {
  const s = makeStretcher(1, tempo, keep);
  const parts: Float32Array[] = [];
  for (let i = 0; i < x.length; i += piece) parts.push(s.push([x.subarray(i, i + piece)])[0]);
  parts.push(s.end()[0]);
  const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/** The pitch, from how often it crosses zero going up, between two places (fractions of the length). */
function pitch(x: Float32Array, from = 0.2, to = 0.8, sr = 48000): number {
  const a = Math.floor(x.length * from);
  const b = Math.floor(x.length * to);
  let n = 0;
  for (let i = a + 1; i < b; i++) if (x[i - 1] < 0 && x[i] >= 0) n++;
  return (n * sr) / (b - a);
}

const rms = (x: Float32Array, from: number, to: number) => {
  const a = Math.floor(x.length * from);
  const b = Math.floor(x.length * to);
  let s = 0;
  for (let i = a; i < b; i++) s += x[i] * x[i];
  return Math.sqrt(s / (b - a));
};

describe('stretching sound', () => {
  it('keeping the pitch: a 1 kHz tone at half, double and a third of the speed is still 1 kHz, as loud, and the right length', () => {
    const tone = sine(1000, 2);
    for (const tempo of [0.5, 2, 0.333, 0.25, 4]) {
      const out = stretch(tone, tempo, true);
      expect(out.length).toBe(Math.round(tone.length / tempo));
      expect(Math.abs(pitch(out) - 1000)).toBeLessThan(5);
      // As loud as the tone (0.5 / √2), within half a dB.
      expect(Math.abs(20 * Math.log10(rms(out, 0.2, 0.8) / (0.5 / Math.SQRT2)))).toBeLessThan(0.5);
    }
  });

  it('without keeping the pitch: half speed is an octave down, double speed an octave up', () => {
    const tone = sine(1000, 2);
    const slow = stretch(tone, 0.5, false);
    expect(slow.length).toBe(tone.length * 2);
    expect(Math.abs(pitch(slow) - 500)).toBeLessThan(3);
    expect(Math.abs(pitch(stretch(tone, 2, false)) - 2000)).toBeLessThan(5);
  });

  it('timing: a click in the source lands where it should in the stretched sound, within a few milliseconds', () => {
    const sr = 48000;
    const x = new Float32Array(sr * 3);
    // A 50 ms burst at 1 second (at double speed, half the sound is left out, so a click shorter
    // than a slice could fall in a part that's skipped), the rest quiet tone.
    for (let i = 0; i < x.length; i++) x[i] = 0.05 * Math.sin((2 * Math.PI * 300 * i) / sr);
    for (let i = sr; i < sr + 2400; i++) x[i] = 0.9 * Math.sin((2 * Math.PI * 1000 * i) / sr);
    for (const tempo of [0.5, 2]) {
      const out = stretch(x, tempo, true);
      const onset = out.findIndex((v) => Math.abs(v) > 0.4);
      // Within 20 ms: well inside one frame (33 ms at 30 frames a second).
      expect(Math.abs(onset / sr - 1 / tempo)).toBeLessThan(0.02);
    }
  });

  it('the same sound in any size of pieces', () => {
    const tone = sine(440, 1);
    const a = stretch(tone, 0.5, true, 1000);
    const b = stretch(tone, 0.5, true, 9999);
    expect(a.length).toBe(b.length);
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff = Math.max(diff, Math.abs(a[i] - b[i]));
    expect(diff).toBeLessThan(1e-6);
  });
});
