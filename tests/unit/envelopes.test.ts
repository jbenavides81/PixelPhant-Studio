// Stop 2c: envelopes (docs/Plan_Phase2.md section 2.3; docs/Plan_Mixing.md step C): points over
// time for volume and pan (sound) and opacity (pictures), and project format 5.
import { describe, expect, it } from 'vitest';
import {
  addPoint,
  clearEnvelope,
  clipEnvelopeValue,
  envelopeText,
  envelopeValue,
  movePoint,
  nextShape,
  pointShape,
  removePoint,
  sectionAt,
  sectionCurve,
  setSectionShape,
  sliceEnvelope,
  type EnvelopeKind,
} from '../../src/shared/envelopes';
import { emptyHistory, record, redo, undo } from '../../src/shared/history';
import { layerAlpha } from '../../src/shared/layers';
import { clipEnvelope, clipGainAt, dbToGain } from '../../src/shared/mix';
import { newProject, parseProject, PROJECT_VERSION, serializeProject, type Project } from '../../src/shared/project';
import { findClip, insertMedia, moveClips, rippleDelete, splitClips, timelineProblems, trimClip, type Clip } from '../../src/shared/timeline';
import { setTrackOptions, trackAt } from '../../src/shared/tracks';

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

/** A 10 s video (m1) at frame 30, with its sound; and a picture (m2) on video track 2. */
function base(): { p: Project; v: string; a: string; still: string } {
  const p0 = newProject();
  p0.media.push(media('m1', 'video', 10), media('m2', 'image', null));
  const r1 = insertMedia(p0, ['m1'], 30);
  const r2 = insertMedia(r1.project, ['m2'], 30, 2);
  return { p: r2.project, v: r1.clipIds[0], a: r1.clipIds[1], still: r2.clipIds[0] };
}

const clip = (p: Project, id: string): Clip => findClip(p, id)!.clip;
const points = (p: Project, id: string, k: EnvelopeKind) => clip(p, id).envelopes?.[k] ?? [];

/** Sound volume 0 dB at 0, −12 dB at 60, back to 0 at 120 frames into a. */
function withVolume(): ReturnType<typeof base> {
  const b = base();
  let p = addPoint(b.p, b.a, 'volume', 0, 0).project;
  p = addPoint(p, b.a, 'volume', 60, -12).project;
  p = addPoint(p, b.a, 'volume', 120, 0).project;
  return { ...b, p };
}

/** The value at each timeline frame from `from` to `to`, for a clip. */
const valuesOnTimeline = (p: Project, id: string, k: EnvelopeKind, from: number, to: number) => {
  const out: number[] = [];
  for (let t = from; t < to; t++) {
    const c = findClip(p, id);
    out.push(c ? Math.round(clipEnvelopeValue(c.clip, k, t - c.clip.at) * 1000) / 1000 : NaN);
  }
  return out;
};

function undoable(before: Project, after: Project) {
  const h = record(emptyHistory(), before);
  const back = undo(h, after)!;
  expect(back.project).toEqual(before);
  expect(redo(back.history, back.project)!.project).toEqual(after);
}

describe('envelope values', () => {
  const pts = [
    { f: 10, v: 0 },
    { f: 20, v: -10 },
    { f: 40, v: 10 },
  ];
  it('straight lines between points, level before the first and after the last; the default with none', () => {
    expect(envelopeValue(pts, 0, 99)).toBe(0);
    expect(envelopeValue(pts, 15, 99)).toBe(-5);
    expect(envelopeValue(pts, 30, 99)).toBe(0);
    expect(envelopeValue(pts, 35.5, 99)).toBeCloseTo(5.5, 10);
    expect(envelopeValue(pts, 400, 99)).toBe(10);
    expect(envelopeValue([], 5, 99)).toBe(99);
    expect(envelopeValue(undefined, 5, 100)).toBe(100);
  });

  it('a slice keeps the line\'s shape, with a point at each cut in a slope', () => {
    expect(sliceEnvelope(pts, 15, 30)).toEqual([
      { f: 0, v: -5 },
      { f: 5, v: -10 },
      { f: 15, v: 0 },
    ]);
    expect(sliceEnvelope(pts, 0, 12)).toEqual([
      { f: 10, v: 0 },
      { f: 12, v: -2 },
    ]);
    expect(sliceEnvelope(pts, 50, 60)).toEqual([{ f: 0, v: 10 }]);
  });

  it('plain words', () => {
    expect([envelopeText('volume', -6), envelopeText('volume', 3.25), envelopeText('volume', -60)]).toEqual(['−6.0 dB', '+3.3 dB', 'Silent']);
    expect([envelopeText('pan', 0), envelopeText('pan', -30), envelopeText('pan', 100)]).toEqual(['Centre', 'Left 30', 'Right 100']);
    expect(envelopeText('opacity', 45)).toBe('45%');
  });
});

describe('editing points', () => {
  it('a new point sits on the line, so nothing changes until it is dragged; one on the same frame is replaced', () => {
    const { p, a } = withVolume();
    const r = addPoint(p, a, 'volume', 30);
    expect(r.index).toBe(1);
    expect(points(r.project, a, 'volume')[1]).toEqual({ f: 30, v: -6 });
    expect(valuesOnTimeline(r.project, a, 'volume', 30, 200)).toEqual(valuesOnTimeline(p, a, 'volume', 30, 200));
    const again = addPoint(r.project, a, 'volume', 30, -3);
    expect(points(again.project, a, 'volume')).toHaveLength(4);
    expect(points(again.project, a, 'volume')[1].v).toBe(-3);
    undoable(p, r.project);
  });

  it('volume and pan only on sound, opacity only on pictures, never on a locked track; values kept in range', () => {
    const { p, a, v, still } = base();
    expect(addPoint(p, v, 'volume', 10).project).toBe(p);
    expect(addPoint(p, a, 'opacity', 10).project).toBe(p);
    expect(addPoint(setTrackOptions(p, 'a1', { lock: true }), a, 'pan', 10).index).toBe(-1);
    expect(points(addPoint(p, a, 'volume', 10, 40).project, a, 'volume')[0].v).toBe(12);
    expect(points(addPoint(p, a, 'pan', 10, -130.4).project, a, 'pan')[0].v).toBe(-100);
    expect(points(addPoint(p, still, 'opacity', 10, 33.6).project, still, 'opacity')[0].v).toBe(34);
    // A point can't be past the clip's end.
    expect(points(addPoint(p, a, 'volume', 5000, 0).project, a, 'volume')[0].f).toBe(300);
  });

  it('a dragged point stays between its neighbours, one to a frame, inside the clip', () => {
    const { p, a } = withVolume();
    const right = movePoint(p, a, 'volume', 1, 500, -6);
    expect(points(right, a, 'volume')[1]).toEqual({ f: 119, v: -6 });
    const left = movePoint(p, a, 'volume', 1, -500, 50);
    expect(points(left, a, 'volume')[1]).toEqual({ f: 1, v: 12 });
    expect(movePoint(p, a, 'volume', 1, 60, -12)).toBe(p);
    expect(movePoint(p, a, 'volume', 9, 60, 0)).toBe(p);
  });

  it('removing points, and a whole envelope; the last point gone leaves no envelope in the file', () => {
    const { p, a } = withVolume();
    let q = removePoint(p, a, 'volume', 1);
    expect(points(q, a, 'volume').map((x) => x.f)).toEqual([0, 120]);
    q = removePoint(removePoint(q, a, 'volume', 0), a, 'volume', 0);
    expect(clip(q, a).envelopes).toBeUndefined();
    expect(clip(clearEnvelope(p, a, 'volume'), a).envelopes).toBeUndefined();
    expect(clearEnvelope(q, a, 'volume')).toBe(q);
  });
});

describe('points stay with their clips', () => {
  it('moving a clip (and its picture) takes the points along', () => {
    const { p, a } = withVolume();
    const q = moveClips(p, [a], 100).project;
    expect(valuesOnTimeline(q, a, 'volume', 130, 300)).toEqual(valuesOnTimeline(p, a, 'volume', 30, 200));
  });

  it('trimming either end keeps every point where it was on the timeline, adding one at the cut', () => {
    const { p, a } = withVolume();
    // The start in to frame 30 + 40 = 70: the line there is at −8 dB.
    const start = trimClip(p, a, 'start', 70, { only: true });
    expect(timelineProblems(start)).toEqual([]);
    expect(points(start, a, 'volume')[0]).toEqual({ f: 0, v: -8 });
    expect(valuesOnTimeline(start, a, 'volume', 70, 330)).toEqual(valuesOnTimeline(p, a, 'volume', 70, 330));
    // The end in to frame 30 + 90.
    const end = trimClip(p, a, 'end', 120, { only: true });
    expect(points(end, a, 'volume').at(-1)).toEqual({ f: 90, v: -6 });
    expect(valuesOnTimeline(end, a, 'volume', 30, 120)).toEqual(valuesOnTimeline(p, a, 'volume', 30, 120));
    // Back out again: the points that were cut off are gone, but the line is level from the cut.
    const back = trimClip(end, a, 'end', 330, { only: true });
    expect(points(back, a, 'volume').at(-1)!.f).toBe(90);
    undoable(p, start);
  });

  it('splitting gives each half its part, so the sound is the same at every frame', () => {
    const { p, a } = withVolume();
    const r = splitClips(p, [a], 30 + 45);
    expect(timelineProblems(r.project)).toEqual([]);
    const right = r.newIds.find((id) => findClip(r.project, id)!.track.kind === 'audio')!;
    const before = valuesOnTimeline(p, a, 'volume', 30, 330);
    const after = [...valuesOnTimeline(r.project, a, 'volume', 30, 75), ...valuesOnTimeline(r.project, right, 'volume', 75, 330)];
    expect(after).toEqual(before);
    expect(points(r.project, a, 'volume').at(-1)).toEqual({ f: 45, v: -9 });
    expect(points(r.project, right, 'volume')[0]).toEqual({ f: 0, v: -9 });
    undoable(p, r.project);
  });

  it('deleting and closing a gap keeps the later clips\' envelopes as they were', () => {
    const b = withVolume();
    const q = rippleDelete(b.p, [b.still]);
    expect(points(q, b.a, 'volume')).toEqual(points(b.p, b.a, 'volume'));
  });
});

describe('in the mix and the picture', () => {
  it('the volume envelope multiplies the clip\'s level and fades', () => {
    const { p, a } = withVolume();
    const c = clip(p, a);
    expect(clipGainAt(c, 60 / 30, 30)).toBeCloseTo(dbToGain(-12), 6);
    expect(clipGainAt({ ...c, gain: 6 }, 30 / 30, 30)).toBeCloseTo(dbToGain(6 - 6), 6);
    // Over a stretch where it changes, a line of values; where it's level, one number.
    expect(clipEnvelope(c, 30, 0.5, 1.5)).toBeInstanceOf(Float32Array);
    expect(clipEnvelope(c, 30, 5, 6)).toBe(1);
  });

  it('the opacity envelope multiplies the clip\'s opacity and fades, on the exact frames', () => {
    const { p, still } = base();
    let q = addPoint(p, still, 'opacity', 0, 0).project;
    q = addPoint(q, still, 'opacity', 30, 100).project;
    const t = trackAt(q, 'video', 2)!;
    const c = clip(q, still);
    expect([0, 15, 30, 60].map((k) => layerAlpha(t, c, c.at + k))).toEqual([0, 0.5, 1, 1]);
  });
});

describe('project format 5', () => {
  it('a version 4 project opens unchanged, and is saved as the current version', () => {
    const v4 = JSON.parse(serializeProject(base().p)) as Record<string, unknown>;
    v4.version = 4;
    const r = parseProject(JSON.stringify(v4));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(PROJECT_VERSION).toBeGreaterThanOrEqual(5);
    expect(r.project.tracks).toEqual(v4.tracks);
  });

  it('envelopes are saved and read back exactly', () => {
    const b = withVolume();
    let p = addPoint(b.p, b.a, 'pan', 10, -40).project;
    p = addPoint(p, b.still, 'opacity', 0, 25).project;
    const back = parseProject(serializeProject(p));
    expect(back.ok && back.project).toEqual(p);
  });

  it('refuses points out of order, past the clip, out of range, or of the wrong kind', () => {
    type Raw = { tracks: { kind: string; clips: Record<string, unknown>[] }[] };
    const cases: ((p: Raw) => void)[] = [
      (p) => (p.tracks.find((t) => t.kind === 'audio')!.clips[0].envelopes = { volume: [{ f: 10, v: 0 }, { f: 10, v: 1 }] }),
      (p) => (p.tracks.find((t) => t.kind === 'audio')!.clips[0].envelopes = { volume: [{ f: 400, v: 0 }] }),
      (p) => (p.tracks.find((t) => t.kind === 'audio')!.clips[0].envelopes = { volume: [{ f: 0, v: 20 }] }),
      (p) => (p.tracks.find((t) => t.kind === 'audio')!.clips[0].envelopes = { pan: [] }),
      (p) => (p.tracks.find((t) => t.kind === 'audio')!.clips[0].envelopes = { opacity: [{ f: 0, v: 50 }] }),
      (p) => (p.tracks[0].clips[0].envelopes = { volume: [{ f: 0, v: 0 }] }),
      (p) => (p.tracks[0].clips[0].envelopes = { opacity: [{ f: 0.5, v: 50 }] }),
    ];
    for (const change of cases) {
      const raw = JSON.parse(serializeProject(base().p)) as Raw;
      change(raw);
      expect(parseProject(JSON.stringify(raw)).ok).toBe(false);
    }
  });
});

// docs/Plan_EnvelopeCurves.md: a shape for each section between two points.
describe('section shapes', () => {
  /** Volume 0 dB at 0 and −12 dB at 60 frames into a, with the section between them in `shape`. */
  function curved(shape: Parameters<typeof setSectionShape>[4]) {
    const b = base();
    let p = addPoint(b.p, b.a, 'volume', 0, 0).project;
    p = addPoint(p, b.a, 'volume', 60, -12).project;
    p = setSectionShape(p, b.a, 'volume', 0, shape);
    return { ...b, p };
  }

  it('each shape goes from one point to the next its own way; straight is the default', () => {
    expect([0, 0.25, 0.5, 0.75, 1].map((x) => sectionCurve('straight', x))).toEqual([0, 0.25, 0.5, 0.75, 1]);
    expect([0, 0.5, 1].map((x) => sectionCurve('smooth', x))).toEqual([0, 0.5, 1]);
    expect(sectionCurve('smooth', 0.25)).toBeLessThan(0.25);
    expect(sectionCurve('fast', 0.25)).toBeGreaterThan(0.25);
    expect(sectionCurve('slow', 0.25)).toBeLessThan(0.25);
    expect([0, 0.5, 0.999, 1].map((x) => sectionCurve('hold', x))).toEqual([0, 0, 0, 1]);
    const pts = [{ f: 0, v: 0 }, { f: 10, v: 100, s: 'fast' as const }, { f: 20, v: 0 }];
    expect(envelopeValue(pts, 5, 0)).toBe(50);
    expect(envelopeValue(pts, 15, 0)).toBe(100 - 100 * 0.75);
    expect(envelopeValue([{ f: 0, v: 20, s: 'hold' }, { f: 10, v: 80 }], 9.9, 0)).toBe(20);
    expect(envelopeValue([{ f: 0, v: 20, s: 'hold' }, { f: 10, v: 80 }], 10, 0)).toBe(80);
  });

  it('setting a shape is one undo step; straight leaves nothing in the file; the last point starts no section', () => {
    const { p, a } = curved('straight');
    expect(points(p, a, 'volume')).toEqual([{ f: 0, v: 0 }, { f: 60, v: -12 }]);
    const q = setSectionShape(p, a, 'volume', 0, 'smooth');
    expect(points(q, a, 'volume')[0]).toEqual({ f: 0, v: 0, s: 'smooth' });
    undoable(p, q);
    expect(setSectionShape(q, a, 'volume', 0, 'smooth')).toBe(q);
    expect(setSectionShape(q, a, 'volume', 1, 'hold')).toBe(q);
    expect(points(setSectionShape(q, a, 'volume', 0, 'straight'), a, 'volume')[0]).toEqual({ f: 0, v: 0 });
    expect(pointShape(points(q, a, 'volume'), 0)).toBe('smooth');
    expect(pointShape(points(q, a, 'volume'), 1)).toBe('straight');
  });

  it('C goes Straight, Smooth, Fast, Slow, Hold and round again; which section a frame is in', () => {
    expect(['straight', 'smooth', 'fast', 'slow', 'hold'].map((s) => nextShape(s as Parameters<typeof nextShape>[0]))).toEqual(['smooth', 'fast', 'slow', 'hold', 'straight']);
    const pts = [{ f: 10, v: 0 }, { f: 20, v: 1 }, { f: 30, v: 0 }];
    expect([5, 10, 19, 20, 29, 30].map((f) => sectionAt(pts, f))).toEqual([-1, 0, 0, 1, 1, -1]);
  });

  it('a new point in a curved section splits it into two of the same shape; moving a point keeps its shape', () => {
    const { p, a } = curved('hold');
    // In a Hold section the new point sits at the held value, so nothing changes.
    const r = addPoint(p, a, 'volume', 30);
    expect(points(r.project, a, 'volume')).toEqual([{ f: 0, v: 0, s: 'hold' }, { f: 30, v: 0, s: 'hold' }, { f: 60, v: -12 }]);
    expect(valuesOnTimeline(r.project, a, 'volume', 30, 120)).toEqual(valuesOnTimeline(p, a, 'volume', 30, 120));
    const moved = movePoint(r.project, a, 'volume', 0, 5, -3);
    expect(points(moved, a, 'volume')[0]).toEqual({ f: 5, v: -3, s: 'hold' });
    // A point added after the last one starts no section.
    expect(points(addPoint(p, a, 'volume', 90, -6).project, a, 'volume').at(-1)).toEqual({ f: 90, v: -6 });
  });

  it('a split or trim through a curved section: the value at the cut is exact, and each half keeps the shape', () => {
    const { p, a } = curved('smooth');
    const r = splitClips(p, [a], 30 + 15);
    expect(timelineProblems(r.project)).toEqual([]);
    const right = r.newIds.find((id) => findClip(r.project, id)!.track.kind === 'audio')!;
    const at = Math.round(envelopeValue(points(p, a, 'volume'), 15, 0) * 1000) / 1000;
    expect(points(r.project, a, 'volume')).toEqual([{ f: 0, v: 0, s: 'smooth' }, { f: 15, v: at }]);
    expect(points(r.project, right, 'volume')).toEqual([{ f: 0, v: at, s: 'smooth' }, { f: 45, v: -12 }]);
    // No jump at the cut.
    expect(clipEnvelopeValue(clip(r.project, a), 'volume', 15)).toBeCloseTo(clipEnvelopeValue(clip(r.project, right), 'volume', 0), 6);
    const trimmed = trimClip(p, a, 'start', 30 + 15, { only: true });
    expect(points(trimmed, a, 'volume')[0]).toEqual({ f: 0, v: at, s: 'smooth' });
    undoable(p, r.project);
  });

  it('the sound and the picture follow the shapes: a curved volume, and a Hold opacity that jumps on the exact frame', () => {
    const { p, a } = curved('fast');
    const c = clip(p, a);
    // A quarter of the way along a Fast section, 1 − 0.75² (0.4375) of the change is done, not a quarter.
    expect(clipGainAt(c, 15 / 30, 30)).toBeCloseTo(dbToGain(-12 * 0.4375), 6);
    const { still } = base();
    let q = addPoint(p, still, 'opacity', 0, 100).project;
    q = addPoint(q, still, 'opacity', 20, 0).project;
    q = setSectionShape(q, still, 'opacity', 0, 'hold');
    const t = trackAt(q, 'video', 2)!;
    const s = clip(q, still);
    expect([0, 10, 19, 20, 30].map((k) => layerAlpha(t, s, s.at + k))).toEqual([1, 1, 1, 0, 0]);
  });

  it('shapes are saved and read back; an unknown shape is refused', () => {
    const { p } = curved('slow');
    const back = parseProject(serializeProject(p));
    expect(back.ok && back.project).toEqual(p);
    type Raw = { tracks: { kind: string; clips: Record<string, unknown>[] }[] };
    const raw = JSON.parse(serializeProject(p)) as Raw;
    raw.tracks.find((t) => t.kind === 'audio')!.clips[0].envelopes = { volume: [{ f: 0, v: 0, s: 'wobbly' }, { f: 10, v: 0 }] };
    expect(parseProject(JSON.stringify(raw)).ok).toBe(false);
  });
});
