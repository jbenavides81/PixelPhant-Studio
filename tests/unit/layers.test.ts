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

describe('project format 4 (and later)', () => {
  it('a version 3 project opens unchanged, and is saved as the current version', () => {
    const v3 = JSON.parse(serializeProject(base().p)) as Record<string, unknown>;
    v3.version = 3;
    const r = parseProject(JSON.stringify(v3));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(PROJECT_VERSION).toBeGreaterThanOrEqual(4);
    expect(r.project.tracks).toEqual(v3.tracks);
    expect(JSON.parse(serializeProject(r.project)).version).toBe(PROJECT_VERSION);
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

// ---- stop 2b2: slide-to-change numbers, and the Position and crop view (docs/Plan_PanCrop.md) ----

import { centredOnCrop, cropToRect, dragCrop, fillSize, fitCropSize, frameShapedCrop, hasShape, NO_CROP, rectToCrop, slideStep, slideValue } from '../../src/shared/layers';

describe('sliding numbers', () => {
  it('a pixel of sliding is a pixel, half a percent of size, or a percent; Shift 10 times, Alt a tenth', () => {
    expect([slideStep('pixels'), slideStep('size'), slideStep('percent')]).toEqual([1, 0.5, 1]);
    expect(slideStep('pixels', { shift: true })).toBe(10);
    expect(slideStep('size', { alt: true })).toBeCloseTo(0.05, 10);
  });

  it('keeps to the limits and the field\'s precision', () => {
    expect(slideValue(960, 40, 'pixels', -100_000, 100_000)).toBe(1000);
    expect(slideValue(100, -60, 'size', 1, 1000)).toBe(70);
    expect(slideValue(100, 3, 'size', 1, 1000, { alt: true })).toBe(100.2); // 100.15, to a tenth
    expect(slideValue(50, 500, 'percent', 0, 100)).toBe(100);
    expect(slideValue(5, -100, 'percent', 0, 100)).toBe(0);
    expect(slideValue(10, 0.4, 'pixels', 0, 100)).toBe(10);
  });
});

describe('Fill, Fit, Centre and Zoom to the crop', () => {
  const W = 1920;
  const H = 1080;
  it('a picture the frame\'s shape: fill and fit are both 100%', () => {
    expect(fillSize(1920, 1080, NO_CROP, W, H)).toBe(100);
    expect(fitCropSize(1920, 1080, NO_CROP, W, H)).toBe(100);
    expect(fillSize(3840, 2160, NO_CROP, W, H)).toBe(100);
  });

  it('a taller picture (portrait, 1080 × 1920): fit leaves bars at the sides, fill covers the width', () => {
    expect(fitCropSize(1080, 1920, NO_CROP, W, H)).toBe(100);
    // Fitted, it's 607.5 × 1080; covering 1920 wide needs 1920 / 607.5 = 316%.
    expect(fillSize(1080, 1920, NO_CROP, W, H)).toBe(316);
  });

  it('a wider picture (2:1, 2000 × 1000): fill covers the height', () => {
    expect(fitCropSize(2000, 1000, NO_CROP, W, H)).toBe(100);
    expect(fillSize(2000, 1000, NO_CROP, W, H)).toBe(112.5);
  });

  it('half of a 16:9 picture cropped off: fill is 200%, fit 100%, and centring puts the kept part in the middle', () => {
    const crop = { left: 0, top: 0, right: 960, bottom: 0 };
    expect(fillSize(1920, 1080, crop, W, H)).toBe(200);
    expect(fitCropSize(1920, 1080, crop, W, H)).toBe(100);
    expect(centredOnCrop(1920, 1080, crop, 200, W, H)).toEqual({ x: 1920, y: 540 });
    expect(centredOnCrop(1920, 1080, crop, 100, W, H)).toEqual({ x: 1440, y: 540 });
    // Checked through placement: the kept part (960 × 1080, taller than the frame's shape) covers
    // the frame's width exactly, centred, running over the top and bottom, which are cut off.
    const { p, v } = base();
    const q = setLayer(p, [v], { crop, size: 200, ...centredOnCrop(1920, 1080, crop, 200, W, H) });
    const pl = placement(clip(q, v), 1920, 1080, W, H);
    expect([pl.dx, pl.dy, pl.dw, pl.dh]).toEqual([0, -540, 1920, 2160]);
  });
});

describe('crop rectangles', () => {
  const r0 = cropToRect(NO_CROP, 1920, 1080);
  const aspect = 16 / 9;

  it('converts between a crop and a rectangle', () => {
    const c = { left: 10, top: 20, right: 30, bottom: 40 };
    expect(cropToRect(c, 1920, 1080)).toEqual({ x0: 10, y0: 20, x1: 1890, y1: 1040 });
    expect(rectToCrop(cropToRect(c, 1920, 1080), 1920, 1080)).toEqual(c);
  });

  it('without the frame\'s shape: only the dragged edges move, inside the picture, never under 8 pixels', () => {
    expect(dragCrop(r0, 'e', -100, 50, 1920, 1080, null)).toEqual({ x0: 0, y0: 0, x1: 1820, y1: 1080 });
    expect(dragCrop(r0, 'nw', 100, 200, 1920, 1080, null)).toEqual({ x0: 100, y0: 200, x1: 1920, y1: 1080 });
    expect(dragCrop(r0, 'w', -50, 0, 1920, 1080, null).x0).toBe(0);
    expect(dragCrop(r0, 'w', 5000, 0, 1920, 1080, null)).toMatchObject({ x0: 1912, x1: 1920 });
  });

  it('moving the kept part keeps it inside the picture', () => {
    const r = { x0: 100, y0: 100, x1: 1060, y1: 640 };
    expect(dragCrop(r, 'move', 5000, -5000, 1920, 1080, null)).toEqual({ x0: 960, y0: 0, x1: 1920, y1: 540 });
  });

  it('with the frame\'s shape, at every handle: an edge keeps the middle of the other two, a corner its opposite corner', () => {
    for (const handle of ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const) {
      for (const [dx, dy] of [
        [-300, -100],
        [200, 150],
        [-50, 400],
      ]) {
        const start = { x0: 400, y0: 200, x1: 1360, y1: 740 };
        const r = dragCrop(start, handle, dx, dy, 1920, 1080, aspect);
        expect(hasShape(r, aspect), `${handle} ${dx},${dy}`).toBe(true);
        expect(r.x0).toBeGreaterThanOrEqual(-1e-9);
        expect(r.y0).toBeGreaterThanOrEqual(-1e-9);
        expect(r.x1).toBeLessThanOrEqual(1920 + 1e-9);
        expect(r.y1).toBeLessThanOrEqual(1080 + 1e-9);
        if (handle === 'se') expect([r.x0, r.y0]).toEqual([400, 200]);
        if (handle === 'nw') expect([r.x1, r.y1]).toEqual([1360, 740]);
        if (handle === 'e') expect((r.y0 + r.y1) / 2).toBeCloseTo(470, 6);
        if (handle === 'n') expect((r.x0 + r.x1) / 2).toBeCloseTo(880, 6);
      }
    }
  });

  it('a crop of the frame\'s shape, as large as fits, in the middle of any picture', () => {
    expect(frameShapedCrop(1920, 1080, aspect)).toEqual({ left: 0, top: 0, right: 0, bottom: 0 });
    const c = frameShapedCrop(1080, 1920, aspect);
    expect(c.left).toBe(0);
    expect(c.top).toBe(c.bottom);
    expect(hasShape(cropToRect(c, 1080, 1920), aspect)).toBe(true);
  });
});
