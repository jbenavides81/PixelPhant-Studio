// Stop 2b: picture layers (docs/Plan_Phase2.md, section 2.2): position, size, crop, opacity and
// blend modes, and project format 4.
import { describe, expect, it } from 'vitest';
import { emptyHistory, record, redo, undo } from '../../src/shared/history';
import { blendOf, isFitted, layerAlpha, layerOf, placement, resetLayer, setLayer, setTrackLayer, snapPlacement } from '../../src/shared/layers';
import { onlyMixerChanged, setFade } from '../../src/shared/mix';
import { newProject, parseProject, PROJECT_VERSION, serializeProject, type Project } from '../../src/shared/project';
import { findClip, insertMedia, moveClips, splitClips, timelineProblems } from '../../src/shared/timeline';
import { setTrackOptions, trackAt } from '../../src/shared/tracks';

type Media = Project['media'][number];

function media(id: string, kind: Media['kind'], seconds: number | null, w = 1920, h = 1080): Media {
  return {
    id,
    kind,
    duration: seconds,
    path: `D:\\Footage\\${id}`,
    relativePath: '',
    size: 1,
    modified: '',
    fingerprint: id,
    ...(kind !== 'audio' ? { video: { codec: 'avc1', width: w, height: h, frameRate: { num: 30, den: 1 } } } : {}),
    ...(kind === 'video' ? { audio: { codec: 'mp4a.40.2', channels: 2, sampleRate: 48000 } } : {}),
  };
}

/** A 1080p30 project: a 10 s video (m1) on track 1, and a picture (m2) on video track 2. */
function base(): { p: Project; v: string; a: string; still: string } {
  const p0 = newProject();
  p0.media.push(media('m1', 'video', 10), media('m2', 'image', null, 1000, 1000));
  const r1 = insertMedia(p0, ['m1'], 0);
  const r2 = insertMedia(r1.project, ['m2'], 0, 2);
  return { p: r2.project, v: r1.clipIds[0], a: r1.clipIds[1], still: r2.clipIds[0] };
}

const clip = (p: Project, id: string) => findClip(p, id)!.clip;

function undoable(before: Project, after: Project) {
  const h = record(emptyHistory(), before);
  const back = undo(h, after)!;
  expect(back.project).toEqual(before);
  expect(redo(back.history, back.project)!.project).toEqual(after);
}

describe('placement', () => {
  it('without settings, a picture fills the frame as large as fits, in the middle', () => {
    const { p, v, still } = base();
    expect(isFitted(clip(p, v))).toBe(true);
    expect(placement(clip(p, v), 1920, 1080, 1920, 1080)).toEqual({ sx: 0, sy: 0, sw: 1920, sh: 1080, dx: 0, dy: 0, dw: 1920, dh: 1080 });
    // A square picture fits the height, with the frame showing at each side.
    expect(placement(clip(p, still), 1000, 1000, 1920, 1080)).toEqual({ sx: 0, sy: 0, sw: 1000, sh: 1000, dx: 420, dy: 0, dw: 1080, dh: 1080 });
  });

  it('half size in the top left corner: exactly a quarter of the frame', () => {
    const { p, v } = base();
    const q = setLayer(p, [v], { x: 480, y: 270, size: 50 });
    expect(placement(clip(q, v), 1920, 1080, 1920, 1080)).toEqual({ sx: 0, sy: 0, sw: 1920, sh: 1080, dx: 0, dy: 0, dw: 960, dh: 540 });
  });

  it("crop cuts edges off without moving or resizing what's left; it always leaves a pixel", () => {
    const { p, v } = base();
    const q = setLayer(p, [v], { size: 50, crop: { left: 100, top: 50, right: 200, bottom: 0 } });
    // At 50%, a source pixel is half a frame pixel; the uncropped picture would be 480–1440 × 270–810.
    expect(placement(clip(q, v), 1920, 1080, 1920, 1080)).toEqual({ sx: 100, sy: 50, sw: 1620, sh: 1030, dx: 530, dy: 295, dw: 810, dh: 515 });
    const all = setLayer(p, [v], { crop: { left: 5000, right: 5000 } });
    const pl = placement(clip(all, v), 1920, 1080, 1920, 1080);
    expect(pl.sw).toBe(1);
    expect(pl.sx).toBe(1919);
  });

  it('snaps the edges and middle to the frame within reach, and not beyond it', () => {
    const pl = { sx: 0, sy: 0, sw: 1, sh: 1, dx: 5, dy: 300, dw: 960, dh: 540 };
    expect(snapPlacement(pl, 1920, 1080, 8)).toEqual({ dx: -5, dy: 0 });
    expect(snapPlacement({ ...pl, dx: 475 }, 1920, 1080, 8)).toEqual({ dx: 5, dy: 0 }); // its middle onto the frame's middle
    expect(snapPlacement({ ...pl, dx: 975, dy: 538 }, 1920, 1080, 8)).toEqual({ dx: 0, dy: 2 }); // its bottom onto the frame's bottom; its right edge is too far
    expect(snapPlacement({ ...pl, dx: 20 }, 1920, 1080, 8)).toEqual({ dx: 0, dy: 0 });
  });
});

describe('editing picture settings', () => {
  it('defaults are left out of the file: back in the middle at 100% is the same as never moved', () => {
    const { p, v } = base();
    const moved = setLayer(p, [v], { x: 100, y: 200, size: 40, opacity: 70, crop: { top: 10 } });
    expect(clip(moved, v)).toMatchObject({ position: { x: 100, y: 200 }, size: 40, opacity: 70, crop: { left: 0, top: 10, right: 0, bottom: 0 } });
    const back = resetLayer(moved, [v]);
    expect(clip(back, v)).toEqual(clip(p, v));
    expect(setLayer(p, [v], { x: 960, y: 540, size: 100 })).toBe(p);
    undoable(p, moved);
  });

  it('keeps values in range: size 1% to 1000% in tenths, opacity 0 to 100, whole pixels', () => {
    const { p, v } = base();
    const q = setLayer(p, [v], { size: 5000, opacity: 130, x: 10.6, crop: { left: -5 } });
    expect(layerOf(clip(q, v), 1920, 1080)).toMatchObject({ size: 1000, opacity: 100, x: 11, crop: { left: 0 } });
    expect(clip(setLayer(p, [v], { size: 0.04 }), v).size).toBe(1);
    expect(clip(setLayer(p, [v], { size: 33.333 }), v).size).toBe(33.3);
  });

  it('only pictures: a sound clip, or a clip on a locked track, is left as it is', () => {
    const { p, a, v } = base();
    expect(setLayer(p, [a], { size: 50 })).toBe(p);
    expect(setLayer(setTrackOptions(p, 'v1', { lock: true }), [v], { size: 50 }).tracks).toEqual(setTrackOptions(p, 'v1', { lock: true }).tracks);
  });

  it('settings stay with the clip when it is split, trimmed or moved to another track', () => {
    const { p, v } = base();
    const q = setLayer(p, [v], { x: 300, size: 30, opacity: 50 });
    const split = splitClips(q, [v], 100);
    expect(timelineProblems(split.project)).toEqual([]);
    for (const id of [v, ...split.newIds.filter((id) => findClip(split.project, id)!.track.kind === 'video')]) {
      expect(clip(split.project, id)).toMatchObject({ position: { x: 300, y: 540 }, size: 30, opacity: 50 });
    }
    const moved = moveClips(q, [v], 0, 2).project;
    expect(findClip(moved, v)!.track.id).not.toBe('v1');
    expect(clip(moved, v)).toMatchObject({ size: 30, opacity: 50 });
  });
});

describe('how solid a layer is, and blend modes', () => {
  it("is its fades, times its opacity, times its track's opacity", () => {
    const { p, v } = base();
    let q = setFade(p, [v], 'in', 30, 'linear');
    q = setLayer(q, [v], { opacity: 50 });
    q = setTrackLayer(q, 'v1', { opacity: 80 });
    const t = trackAt(q, 'video', 1)!;
    expect(layerAlpha(t, clip(q, v), 15)).toBeCloseTo(0.5 * 0.5 * 0.8, 6);
    expect(layerAlpha(t, clip(q, v), 60)).toBeCloseTo(0.4, 6);
  });

  it('track opacity and blend mode: picture tracks only, defaults left out of the file', () => {
    const { p } = base();
    let q = setTrackLayer(p, 'v2', { blend: 'multiply', opacity: 60 });
    expect(trackAt(q, 'video', 2)).toMatchObject({ blend: 'multiply', opacity: 60 });
    expect(blendOf(trackAt(q, 'video', 2)!)).toBe('multiply');
    expect(setTrackLayer(p, 'a1', { blend: 'screen' })).toBe(p);
    q = setTrackLayer(q, 'v2', { blend: 'normal', opacity: 100 });
    expect(Object.keys(trackAt(q, 'video', 2)!)).toEqual(['id', 'kind', 'clips']);
    expect(setTrackLayer(q, 'v2', { blend: 'normal' })).toBe(q);
  });

  it('changing a track\'s opacity or blend mode redraws the picture (it is not "only the mixer")', () => {
    const { p } = base();
    expect(onlyMixerChanged(p, setTrackLayer(p, 'v2', { opacity: 50 }))).toBe(false);
    expect(onlyMixerChanged(p, setTrackLayer(p, 'v2', { blend: 'add' }))).toBe(false);
  });
});

describe('project format 4', () => {
  it('a version 3 project opens unchanged, and is saved as version 4', () => {
    const v3 = JSON.parse(serializeProject(base().p)) as Record<string, unknown>;
    v3.version = 3;
    const r = parseProject(JSON.stringify(v3));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(PROJECT_VERSION).toBe(4);
    expect(r.project.tracks).toEqual(v3.tracks);
    expect(JSON.parse(serializeProject(r.project)).version).toBe(4);
  });

  it('picture settings and track opacity and blend are saved and read back exactly', () => {
    const { p, v, still } = base();
    let q = setLayer(p, [v], { x: -40, y: 1200, size: 12.5, opacity: 0, crop: { left: 1, top: 2, right: 3, bottom: 4 } });
    q = setLayer(q, [still], { size: 250 });
    q = setTrackLayer(setTrackLayer(q, 'v2', { blend: 'screen', opacity: 35 }), 'v1', { blend: 'add' });
    const back = parseProject(serializeProject(q));
    expect(back.ok && back.project).toEqual(q);
  });

  it('refuses picture settings on a sound clip, and values out of range', () => {
    const cases: ((p: { tracks: { kind: string; clips: Record<string, unknown>[] }[] }) => void)[] = [
      (p) => (p.tracks.find((t) => t.kind === 'audio')!.clips[0].size = 50),
      (p) => (p.tracks[0].clips[0].size = 0.5),
      (p) => (p.tracks[0].clips[0].opacity = 101),
      (p) => (p.tracks[0].clips[0].opacity = 50.5),
      (p) => (p.tracks[0].clips[0].crop = { left: -1, top: 0, right: 0, bottom: 0 }),
      (p) => (p.tracks[0].clips[0].position = { x: 1.5, y: 0 }),
      (p) => ((p.tracks[0] as Record<string, unknown>).blend = 'overlay'),
    ];
    for (const change of cases) {
      const p = JSON.parse(serializeProject(base().p));
      change(p);
      expect(parseProject(JSON.stringify(p)).ok).toBe(false);
    }
  });
});
