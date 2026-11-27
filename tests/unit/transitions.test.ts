import { describe, expect, it } from 'vitest';
import { newProject, overlapProblem, parseProject, PROJECT_VERSION, serializeProject, type Project } from '../../src/shared/project';
import {
  clipEnd,
  clipsOn,
  deleteClips,
  findClip,
  insertMedia,
  landingFrame,
  laneClips,
  moveClips,
  rippleDelete,
  splitClips,
  timelineProblems,
  trimClip,
  trimRange,
} from '../../src/shared/timeline';
import {
  addTransition,
  clipCrossfades,
  crossfadeAt,
  crossfadeGain,
  crossfadeOf,
  crossfades,
  setCrossfadeLength,
  setTransition,
  transitionName,
  transitionNearPlayhead,
  transitionOf,
  transitionProgress,
} from '../../src/shared/transitions';
import { clipGainAt } from '../../src/shared/mix';
import { setTrackOptions } from '../../src/shared/tracks';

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

/** A 30 fps project: m1 a 10 s video with sound, m2 a 2 s one, m3 a picture. */
function base(): Project {
  const p = newProject();
  p.media.push(media('m1', 'video', 10), media('m2', 'video', 2), media('m3', 'image', null));
  return p;
}

/** Three videos (with their sound) side by side: c1/c2 at 0-300, c3/c4 at 300-600, c5/c6 at 600-900. */
function three(): Project {
  let p = base();
  p = insertMedia(p, ['m1'], 0).project;
  p = insertMedia(p, ['m1'], 300).project;
  p = insertMedia(p, ['m1'], 600).project;
  return p;
}

const at = (p: Project, id: string) => findClip(p, id)!.clip.at;

function ok(p: Project): Project {
  expect(timelineProblems(p)).toEqual([]);
  return p;
}

describe('the overlap rules', () => {
  const c = (id: string, at: number, len: number) => ({ id, at, in: 0, out: len });

  it('two clips may overlap, the later carrying on after the earlier', () => {
    expect(overlapProblem([c('a', 0, 100), c('b', 70, 100)])).toBeNull();
    expect(overlapProblem([c('a', 0, 100), c('b', 100, 100)])).toBeNull();
  });

  it('never one inside another, never two starting together, never three at once', () => {
    expect(overlapProblem([c('a', 0, 100), c('b', 20, 50)])).toMatch(/inside/);
    expect(overlapProblem([c('a', 0, 100), c('b', 0, 150)])).toMatch(/inside/);
    expect(overlapProblem([c('a', 0, 100), c('b', 80, 100), c('c', 90, 100)])).toMatch(/at once/);
    // Two crossfades on one clip are fine if they don't meet.
    expect(overlapProblem([c('a', 0, 100), c('b', 80, 100), c('c', 170, 100)])).toBeNull();
  });

  it('a track plays in two lanes: every other clip, never two at once in a lane', () => {
    const p = ok(setCrossfadeLength(three(), 'c3', 30).project);
    const v = p.tracks[0];
    expect(laneClips(v, 0).map((x) => x.id)).toEqual(['c1', 'c5']);
    expect(laneClips(v, 1).map((x) => x.id)).toEqual(['c3']);
    expect(clipsOn(v, 285).map((x) => x.id)).toEqual(['c1', 'c3']);
  });
});

describe('making a crossfade with Ctrl', () => {
  it('without Ctrl, moving a clip onto another still never covers it', () => {
    const p = three();
    const r = moveClips(p, ['c3'], -30);
    ok(r.project);
    expect(crossfades(r.project)).toEqual([]);
  });

  it('with Ctrl, the clip overlaps the one before, and its sound crossfades over the same frames', () => {
    const p = three();
    const r = moveClips(p, ['c3'], -30, 0, true);
    ok(r.project);
    expect(r.overlapped).toBe(true);
    expect(at(r.project, 'c3')).toBe(270);
    expect(at(r.project, 'c4')).toBe(270);
    const xs = crossfades(r.project);
    expect(xs.map((x) => [x.earlier.id, x.later.id, x.start, x.frames])).toEqual([
      ['c1', 'c3', 270, 30],
      ['c2', 'c4', 270, 30],
      // The clip it left now overlaps nothing: a gap opened after it.
    ]);
    // The clips after it don't move.
    expect(at(r.project, 'c5')).toBe(600);
  });

  it("with Ctrl, a drop that would put a clip inside another goes to the nearest place that doesn't", () => {
    let p = base();
    p = insertMedia(p, ['m1'], 0).project; // c1/c2: 0-300
    p = insertMedia(p, ['m2'], 300).project; // c3/c4: 300-360
    // Dropped at 100 it'd be inside the long clip; the nearest allowed place ends just after it.
    const r = moveClips(p, ['c3'], -200, 0, true);
    ok(r.project);
    expect(at(r.project, 'c3')).toBe(241);
    expect(crossfadeOf(r.project, 'c3')!.frames).toBe(59);
  });

  it('a Ctrl-drop of new media overlaps too, or makes room when it can’t', () => {
    let p = base();
    p = insertMedia(p, ['m1'], 0).project;
    const r = insertMedia(p, ['m2'], 280, 1, true);
    ok(r.project);
    expect(r.overlapped).toBe(true);
    expect(crossfadeOf(r.project, r.clipIds[0])!.frames).toBe(20);
    // Inside the long clip, a 2 s clip can't overlap: it makes room as usual.
    const r2 = insertMedia(p, ['m2'], 100, 1, true);
    ok(r2.project);
    expect(crossfades(r2.project)).toEqual([]);
  });
});

describe('transitions at a cut', () => {
  it('a transition at a cut makes a one-second overlap, moving the later clips back', () => {
    const r = addTransition(three(), 'c3', 'wipe', 'up');
    ok(r.project);
    expect(r.frames).toBe(30);
    expect([at(r.project, 'c3'), at(r.project, 'c4'), at(r.project, 'c5'), at(r.project, 'c6')]).toEqual([270, 270, 570, 570]);
    expect(transitionOf(findClip(r.project, 'c3')!.clip)).toEqual({ kind: 'wipe', dir: 'up', curve: 'equal' });
    expect(transitionName(findClip(r.project, 'c3')!.clip)).toBe('Wipe up');
    // The sound crossfades too; it has no picture transition.
    expect(crossfadeOf(r.project, 'c4')!.frames).toBe(30);
    expect(findClip(r.project, 'c4')!.clip.transition).toBeUndefined();
  });

  it('shorter clips get as long an overlap as they allow', () => {
    let p = base();
    p = insertMedia(p, ['m2'], 0).project;
    p = insertMedia(p, ['m2'], 60).project;
    p = { ...p, settings: { ...p.settings, frameRate: { num: 60, den: 1 } } };
    // At 60 fps one second is 60 frames, but each clip is only 60 frames (2 s at 30 fps media, here 1 s).
    const r = addTransition(p, 'c3');
    ok(r.project);
    expect(r.frames).toBe(59);
  });

  it('dropping a transition onto a crossfade changes its type, not its length', () => {
    const one = addTransition(three(), 'c3').project;
    const r = addTransition(one, 'c3', 'dip-white');
    expect(r.frames).toBe(30);
    expect(at(r.project, 'c3')).toBe(270);
    expect(transitionName(findClip(r.project, 'c3')!.clip)).toBe('Dip to white');
  });

  it('Ctrl+T: at the cut nearest the playhead, or the crossfade under it', () => {
    const p = three();
    const r = transitionNearPlayhead(p, 620);
    ok(r.project);
    expect(r.laterId).toBe('c5');
    expect(crossfadeOf(r.project, 'c5')!.frames).toBe(30);
    expect(r.message).toMatch(/Dissolve/);
    const r2 = transitionNearPlayhead(r.project, 580, 'push', 'right');
    expect(r2.laterId).toBe('c5');
    expect(transitionName(findClip(r2.project, 'c5')!.clip)).toBe('Push right');
    expect(at(r2.project, 'c5')).toBe(570);
    expect(transitionNearPlayhead(insertMedia(base(), ['m1'], 0).project, 0).message).toMatch(/no two clips/);
  });

  it('defaults are left out of the file', () => {
    const one = addTransition(three(), 'c3', 'push', 'down').project;
    const back = setTransition(one, ['c3'], { kind: 'dissolve', dir: 'left' });
    expect(findClip(back, 'c3')!.clip.transition).toBeUndefined();
    expect(setTransition(back, ['c3'], { kind: 'dissolve' })).toBe(back);
    const sound = setTransition(one, ['c4'], { curve: 'straight', kind: 'wipe' });
    expect(findClip(sound, 'c4')!.clip.transition).toEqual({ curve: 'straight' });
  });
});

describe('changing a crossfade', () => {
  it('longer, shorter and removed, moving the later clips and keeping everything in sync', () => {
    const one = addTransition(three(), 'c3').project;
    const longer = setCrossfadeLength(one, 'c3', 45);
    ok(longer.project);
    expect(longer.frames).toBe(45);
    expect([at(longer.project, 'c3'), at(longer.project, 'c5')]).toEqual([255, 555]);
    const gone = setCrossfadeLength(longer.project, 'c3', 0);
    ok(gone.project);
    expect(gone.frames).toBe(0);
    expect([at(gone.project, 'c3'), at(gone.project, 'c4'), at(gone.project, 'c5')]).toEqual([300, 300, 600]);
  });

  it('never longer than the clips allow', () => {
    const r = setCrossfadeLength(three(), 'c3', 1000);
    ok(r.project);
    expect(r.frames).toBe(299);
  });

  it('nothing changes on a locked track', () => {
    const one = addTransition(three(), 'c3').project;
    const locked = setTrackOptions(one, one.tracks[1].id, { lock: true });
    expect(setCrossfadeLength(locked, 'c3', 40).project).toBe(locked);
    expect(addTransition(setTrackOptions(three(), 'a1', { lock: true }), 'c3').frames).toBe(0);
  });

  it('something on a partner track in the way limits it', () => {
    // The first video's sound is trimmed short (an L-cut the other way), and a sound clip sits after it.
    let p = three();
    p = trimClip(p, 'c2', 'end', 250, { only: true });
    p = insertMedia(p, ['m2'], 250, 2).project; // on picture and sound track 2: not in the way
    const r = setCrossfadeLength(p, 'c3', 30);
    ok(r.project);
    expect(r.frames).toBe(30);
  });
});

describe('other edits around a crossfade', () => {
  const one = () => addTransition(three(), 'c3').project; // c1 0-300, c3 270-570

  it('trimming inside a crossfade stops before one clip would be inside the other', () => {
    const p = one();
    // The later clip's start: back as far as the earlier clip's start (+1), on as far as its own end.
    const r = trimRange(p, 'c3', 'start', { only: true })!;
    expect(r.max).toBe(569);
    // The earlier clip's end: on to just before the later clip's end, back to its own start.
    const e = trimRange(p, 'c1', 'end', { only: true })!;
    expect(e.min).toBe(1);
    expect(e.max).toBe(300); // its media ends at 300
    ok(trimClip(p, 'c1', 'end', 200, { only: true }));
    ok(trimClip(p, 'c3', 'start', 290));
  });

  it('a plain trim never makes an overlap', () => {
    const p = three();
    const r = trimRange(p, 'c1', 'end')!;
    expect(r.max).toBe(300);
  });

  it("splitting inside a crossfade doesn't, outside it does, and the second piece has no transition", () => {
    const p = setTransition(one(), ['c3'], { kind: 'dip-black' });
    expect(splitClips(p, null, 280).newIds.filter((id) => ['c1', 'c3'].includes(findClip(splitClips(p, null, 280).project, id)?.clip.id ?? ''))).toEqual([]);
    const inside = splitClips(p, ['c3'], 280);
    expect(inside.newIds).toEqual([]);
    const outside = splitClips(p, ['c3'], 400);
    ok(outside.project);
    const right = findClip(outside.project, outside.newIds[0])!.clip;
    expect(right.transition).toBeUndefined();
    expect(findClip(outside.project, 'c3')!.clip.transition).toEqual({ kind: 'dip-black' });
  });

  it('deleting keeps the rules, and a drop never lands inside a crossfade', () => {
    const p = one();
    ok(deleteClips(p, ['c3']));
    ok(rippleDelete(p, ['c3']));
    ok(rippleDelete(p, ['c1']));
    expect(landingFrame(p, 280)).toBe(0);
    expect(landingFrame(p, 500)).toBe(570);
  });

  it('a plain move of one clip of a crossfade takes it out, and moving both keeps it', () => {
    const p = one();
    ok(moveClips(p, ['c3'], 400).project);
    const both = moveClips(p, ['c1', 'c3'], 100);
    ok(both.project);
    expect(crossfadeOf(both.project, 'c3')!.frames).toBe(30);
  });
});

describe('how a crossfade plays', () => {
  it('pictures: halfway through the first and last frames, exactly half and half in the middle', () => {
    const x = { start: 270, frames: 30 };
    expect(transitionProgress(x, 270)).toBeCloseTo(0.5 / 30, 10);
    expect(transitionProgress(x, 299)).toBeCloseTo(1 - 0.5 / 30, 10);
    expect(transitionProgress({ start: 0, frames: 31 }, 15)).toBe(0.5);
  });

  it('sound: an equal-power crossfade keeps the level steady; a straight one adds up to the whole', () => {
    for (const x of [0, 0.1, 0.25, 0.5, 0.75, 1]) {
      expect(crossfadeGain('equal', x) ** 2 + crossfadeGain('equal', 1 - x) ** 2).toBeCloseTo(1, 10);
      expect(crossfadeGain('straight', x) + crossfadeGain('straight', 1 - x)).toBeCloseTo(1, 10);
    }
    expect(crossfadeGain('equal', 0.5)).toBeCloseTo(Math.SQRT1_2, 10);
  });

  it("each clip's level fades over the overlap, on top of its own level and fades", () => {
    const p = addTransition(three(), 'c3').project;
    const a = p.tracks[1];
    const early = findClip(p, 'c2')!.clip;
    const late = findClip(p, 'c4')!.clip;
    const xe = clipCrossfades(a, early);
    const xl = clipCrossfades(a, late);
    expect(xe).toEqual({ out: { frames: 30, curve: 'equal' } });
    expect(xl).toEqual({ in: { frames: 30, curve: 'equal' } });
    // Half a second into the one-second crossfade (285 on the timeline): both at -3 dB.
    expect(clipGainAt(early, 285 / 30, 30, xe)).toBeCloseTo(Math.SQRT1_2, 6);
    expect(clipGainAt(late, 15 / 30, 30, xl)).toBeCloseTo(Math.SQRT1_2, 6);
    expect(crossfadeAt(xl, late, 2, 30)).toBe(1);
    // A straight crossfade on the later sound clip.
    const s = setTransition(p, ['c4'], { curve: 'straight' });
    expect(clipCrossfades(s.tracks[1], findClip(s, 'c2')!.clip).out!.curve).toBe('straight');
  });
});

describe('project format 6', () => {
  it('saves and reads crossfades and their transitions exactly', () => {
    const p = setTransition(addTransition(three(), 'c3', 'push', 'right').project, ['c4'], { curve: 'straight' });
    const text = serializeProject(p);
    expect(JSON.parse(text).version).toBe(PROJECT_VERSION);
    expect(PROJECT_VERSION).toBeGreaterThanOrEqual(6);
    const r = parseProject(text);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.project.tracks).toEqual(p.tracks);
  });

  it('a version 5 project opens unchanged', () => {
    const p = three();
    const r = parseProject(JSON.stringify({ ...p, version: 5 }));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.project.tracks).toEqual(p.tracks);
  });

  it('a file with clips breaking the overlap rules, or a transition on the wrong kind of clip, is damaged', () => {
    const p = three();
    const inside = structuredClone(p);
    inside.tracks[0].clips[1] = { ...inside.tracks[0].clips[1], at: 10, out: 20, in: 0 };
    expect(parseProject(JSON.stringify(inside)).ok).toBe(false);
    const wrong = structuredClone(p);
    wrong.tracks[1].clips[1] = { ...wrong.tracks[1].clips[1], transition: { kind: 'wipe' } };
    expect(parseProject(JSON.stringify(wrong)).ok).toBe(false);
    const wrong2 = structuredClone(p);
    wrong2.tracks[0].clips[1] = { ...wrong2.tracks[0].clips[1], transition: { curve: 'straight' } };
    expect(parseProject(JSON.stringify(wrong2)).ok).toBe(false);
    expect(clipEnd(p.tracks[0].clips[0])).toBe(300);
  });
});
