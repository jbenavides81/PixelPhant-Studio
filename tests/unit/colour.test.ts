// Stop 3a: colour adjustments (docs/Plan_Phase3.md, section 2.1) and project format 9.
import { describe, expect, it } from 'vitest';
import {
  applyColour,
  applyUniforms,
  changeColour,
  colourSummary,
  colourUniforms,
  hueSwatch,
  hueVector,
  isNeutral,
  LOOKS,
  setColour,
  setTrackColour,
  tidyColour,
  type ColourSettings,
} from '../../src/shared/colour';
import { emptyHistory, record, undo } from '../../src/shared/history';
import { onlyMixerChanged } from '../../src/shared/mix';
import { newProject, parseProject, PROJECT_VERSION, serializeProject, type Project } from '../../src/shared/project';
import { findClip, insertMedia, splitClips } from '../../src/shared/timeline';
import { setTrackOptions } from '../../src/shared/tracks';
import { insertTitle } from '../../src/shared/titles';

type Media = Project['media'][number];
const video = (id: string): Media => ({
  id,
  kind: 'video',
  duration: 10,
  path: `D:\\Footage\\${id}`,
  relativePath: '',
  size: 1,
  modified: '',
  fingerprint: id,
  video: { codec: 'avc1', width: 1920, height: 1080, frameRate: { num: 30, den: 1 } },
  audio: { codec: 'mp4a.40.2', channels: 2, sampleRate: 48000 },
});

function base() {
  const p0 = newProject();
  p0.media.push(video('m1'));
  const r = insertMedia(p0, ['m1'], 0);
  return { p: r.project, v: r.clipIds[0], a: r.clipIds[1] };
}
const clip = (p: Project, id: string) => findClip(p, id)!.clip;
const near = (a: readonly number[], b: readonly number[], d = 1e-6) => a.forEach((x, i) => expect(x).toBeCloseTo(b[i], -Math.log10(d)));

describe('the colour maths', () => {
  it('leaves a pixel exactly as it is with no settings', () => {
    for (const rgb of [
      [0, 0, 0],
      [1, 1, 1],
      [0.2, 0.5, 0.9],
    ] as const)
      expect(applyColour(rgb, undefined, {})).toEqual([...rgb]);
    near(applyUniforms([0.2, 0.5, 0.9], colourUniforms({})), [0.2, 0.5, 0.9]);
  });

  it('exposure works on the light: one stop up is twice the light', () => {
    const [r] = applyColour([0.5, 0.5, 0.5], { exposure: 1 });
    expect(r).toBeCloseTo(0.5 * 2 ** (1 / 2.2), 6);
    const [d] = applyColour([0.5, 0.5, 0.5], { exposure: -1 });
    expect(d).toBeCloseTo(0.5 * 2 ** (-1 / 2.2), 6);
    expect(applyColour([0.9, 0.9, 0.9], { exposure: 4 })).toEqual([1, 1, 1]);
  });

  it('saturation 0 is black and white, by Rec. 709 brightness; 200 doubles the colour', () => {
    const [r, g, b] = applyColour([1, 0, 0], { saturation: 0 });
    expect(r).toBeCloseTo(0.2126, 6);
    expect(g).toBeCloseTo(0.2126, 6);
    expect(b).toBeCloseTo(0.2126, 6);
    const s = applyColour([0.6, 0.4, 0.4], { saturation: 200 });
    const l = 0.6 * 0.2126 + 0.4 * 0.7152 + 0.4 * 0.0722;
    expect(s[0]).toBeCloseTo(l + 2 * (0.6 - l), 6);
  });

  it('contrast spreads values from the middle grey; −100 is flat grey', () => {
    expect(applyColour([0.75, 0.25, 0.5], { contrast: -100 })).toEqual([0.5, 0.5, 0.5]);
    near(applyColour([0.75, 0.25, 0.5], { contrast: 100 }), [1, 0, 0.5]);
  });

  it('warmer adds red and takes blue; more magenta takes green', () => {
    const [r, g, b] = applyColour([0.5, 0.5, 0.5], { temperature: 50 });
    expect(r).toBeGreaterThan(0.5);
    expect(b).toBeLessThan(0.5);
    expect(g).toBeCloseTo(0.5, 6);
    const m = applyColour([0.5, 0.5, 0.5], { tint: 50 });
    expect(m[1]).toBeLessThan(0.5);
    expect(m[0]).toBeGreaterThan(0.5);
  });

  it('shadows lift the dark end most, highlights the bright end, midtones the middle', () => {
    const lift = (v: number) => applyColour([v, v, v], { shadows: { level: 50 } })[0] - v;
    expect(lift(0)).toBeCloseTo(0.1, 6);
    expect(lift(1)).toBeCloseTo(0, 6);
    const gain = (v: number) => applyColour([v, v, v], { highlights: { level: -50 } })[0] - v;
    expect(gain(1)).toBeCloseTo(-0.25, 6);
    expect(gain(0)).toBeCloseTo(0, 6);
    const mid = (v: number) => applyColour([v, v, v], { midtones: { level: 50 } })[0] - v;
    expect(mid(0.5)).toBeGreaterThan(0.05);
    expect(mid(0)).toBeCloseTo(0, 6);
    expect(mid(1)).toBeCloseTo(0, 6);
  });

  it('a wheel pushes towards its colour: red, green and blue at 0, 120 and 240 degrees', () => {
    for (const [hue, i] of [
      [0, 0],
      [120, 1],
      [240, 2],
    ] as const) {
      const c = applyColour([0.5, 0.5, 0.5], { midtones: { hue, amount: 100 } });
      expect(c.indexOf(Math.max(...c))).toBe(i);
    }
    for (const h of [0, 37, 120, 299]) expect(hueVector(h).reduce((a, b) => a + b, 0)).toBeCloseTo(0, 9);
  });

  it('a clip then its track: the track goes second', () => {
    const both = applyColour([0.4, 0.4, 0.4], { exposure: 1 }, { contrast: 50 });
    const byHand = applyColour(applyColour([0.4, 0.4, 0.4], { exposure: 1 }), { contrast: 50 });
    expect(both).toEqual(byHand);
  });

  it('every result is held between 0 and 1', () => {
    for (const s of LOOKS.map((l) => l.colour).concat([{ exposure: 4, contrast: 100, saturation: 200 }, { exposure: -4, contrast: -100 }]))
      for (const rgb of [
        [0, 0, 0],
        [1, 1, 1],
        [1, 0, 0.5],
      ] as const)
        for (const v of applyColour(rgb, s)) {
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThanOrEqual(1);
        }
  });
});

describe('colour settings', () => {
  it('leave out defaults, hold values inside their limits and round them as saved', () => {
    expect(tidyColour({ exposure: 0, saturation: 100, shadows: { level: 0, hue: 0, amount: 0 } })).toBeUndefined();
    // A wheel's colour is kept before its amount is set, but changes nothing on its own.
    expect(tidyColour({ shadows: { hue: 90 } })).toEqual({ shadows: { hue: 90 } });
    expect(isNeutral({ shadows: { hue: 90 } })).toBe(true);
    expect(isNeutral({ shadows: { hue: 90, amount: 1 } })).toBe(false);
    expect(isNeutral(undefined)).toBe(true);
    expect(tidyColour({ exposure: 9, contrast: -400, saturation: 12.6, temperature: 3.4, shadows: { hue: 365, amount: 20 } })).toEqual({
      exposure: 4,
      contrast: -100,
      saturation: 13,
      temperature: 3,
      shadows: { hue: 5, amount: 20 },
    });
    expect(tidyColour({ exposure: 0.123 })).toEqual({ exposure: 0.12 });
  });

  it('a change keeps the rest; a wheel change keeps the wheel\'s other parts', () => {
    const c: ColourSettings = { contrast: 20, midtones: { level: 10, hue: 40, amount: 30 } };
    expect(changeColour(c, { saturation: 50 })).toEqual({ contrast: 20, saturation: 50, midtones: { level: 10, hue: 40, amount: 30 } });
    expect(changeColour(c, { midtones: { amount: 0 } })).toEqual({ contrast: 20, midtones: { level: 10, hue: 40 } });
  });

  it('every look is a set of numbers within their limits', () => {
    expect(LOOKS.map((l) => l.label)).toEqual(['Black and white', 'Warm', 'Cool', 'Faded', 'Punchy']);
    for (const l of LOOKS) expect(tidyColour(l.colour)).toEqual(l.colour);
  });

  it('a summary for messages, and a swatch for the wheel', () => {
    expect(colourSummary({ exposure: 0.5, saturation: 0, shadows: { level: 5 } })).toBe('Exposure +0.5 stops, Saturation 0%, Shadows');
    expect(colourSummary(undefined)).toBe('no colour changes');
    expect(hueSwatch(0)).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe('setting colour on clips and tracks', () => {
  it('changes pictures and titles only, as one undo step', () => {
    const { p, v, a } = base();
    const next = setColour(p, [v, a], { saturation: 0 });
    expect(clip(next, v).colour).toEqual({ saturation: 0 });
    expect(clip(next, a).colour).toBeUndefined();
    const t = insertTitle(next, 'plain', 0);
    const titled = setColour(t.project, [t.clipId!], { exposure: 1 });
    expect(clip(titled, t.clipId!).colour).toEqual({ exposure: 1 });
    const h = record(emptyHistory(), p);
    expect(undo(h, next)!.project).toBe(p);
  });

  it('replace puts settings in place of the old ones; Put back removes them', () => {
    const { p, v } = base();
    const one = setColour(p, [v], { contrast: 30, tint: 10 });
    expect(clip(setColour(one, [v], LOOKS[0].colour, true), v).colour).toEqual(LOOKS[0].colour);
    const back = setColour(one, [v], {}, true);
    expect(clip(back, v).colour).toBeUndefined();
    expect('colour' in clip(back, v)).toBe(false);
  });

  it('nothing changes on a locked track, or when the settings are the same', () => {
    const { p, v } = base();
    const locked = setTrackOptions(p, 'v1', { lock: true });
    expect(setColour(locked, [v], { exposure: 1 })).toBe(locked);
    const one = setColour(p, [v], { exposure: 1 });
    expect(setColour(one, [v], { exposure: 1 })).toBe(one);
    expect(setTrackColour(locked, 'v1', { exposure: 1 })).toBe(locked);
  });

  it('a video track has its own colour; a sound track has none', () => {
    const { p } = base();
    const next = setTrackColour(p, 'v1', { temperature: -20 });
    expect(next.tracks.find((t) => t.id === 'v1')!.colour).toEqual({ temperature: -20 });
    expect(setTrackColour(p, 'a1', { temperature: -20 })).toBe(p);
    expect(setTrackColour(next, 'v1', {}, true).tracks.find((t) => t.id === 'v1')!.colour).toBeUndefined();
  });

  it("a track's colour changes the picture, not only the mixer, so the preview draws it again", () => {
    const { p } = base();
    expect(onlyMixerChanged(p, setTrackColour(p, 'v1', { contrast: 30 }))).toBe(false);
  });

  it('a split keeps the colour on both halves', () => {
    const { p, v } = base();
    const one = setColour(p, [v], { saturation: 40 });
    const r = splitClips(one, [v], 100);
    const pics = r.project.tracks.find((t) => t.id === 'v1')!.clips;
    expect(pics).toHaveLength(2);
    for (const c of pics) expect(c.colour).toEqual({ saturation: 40 });
  });
});

describe('project format 9', () => {
  it('saves and reads colour on clips and tracks', () => {
    const { p, v } = base();
    const next = setTrackColour(setColour(p, [v], { exposure: -0.5, highlights: { level: 10, hue: 200, amount: 40 } }), 'v1', { contrast: 15 });
    const text = serializeProject(next);
    expect(JSON.parse(text).version).toBe(PROJECT_VERSION);
    expect(PROJECT_VERSION).toBeGreaterThanOrEqual(9);
    const r = parseProject(text);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.project).toEqual(next);
  });

  it('opens version 8 projects unchanged', () => {
    const { p } = base();
    const old = JSON.parse(serializeProject(p));
    old.version = 8;
    const r = parseProject(JSON.stringify(old));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.project.tracks).toEqual(p.tracks);
  });

  it('refuses colour on sound, and values outside their limits', () => {
    const { p, a } = base();
    const bad1 = JSON.parse(serializeProject(p));
    bad1.tracks[1].clips.find((c: { id: string }) => c.id === a).colour = { exposure: 1 };
    expect(parseProject(JSON.stringify(bad1)).ok).toBe(false);
    const bad2 = JSON.parse(serializeProject(p));
    bad2.tracks[1].colour = { exposure: 1 };
    expect(parseProject(JSON.stringify(bad2)).ok).toBe(false);
    const bad3 = JSON.parse(serializeProject(p));
    bad3.tracks[0].colour = { saturation: 300 };
    expect(parseProject(JSON.stringify(bad3)).ok).toBe(false);
    const bad4 = JSON.parse(serializeProject(p));
    bad4.tracks[0].colour = { brightness: 3 };
    expect(parseProject(JSON.stringify(bad4)).ok).toBe(false);
  });
});
