import { describe, expect, it } from 'vitest';
import { emptyHistory, record, redo, undo } from '../../src/shared/history';
import { newProject, type Project } from '../../src/shared/project';
import {
  canLink,
  clipEnd,
  edgeOffset,
  findClip,
  insertMedia,
  linkClips,
  moveClips,
  rippleDelete,
  rollEdit,
  rollRange,
  splitClips,
  timelineProblems,
  touchingClip,
  trimClip,
  trimRange,
  unlinkClips,
  type Clip,
} from '../../src/shared/timeline';

// Separate picture and sound edits (docs/Plan_SplitEdits.md): J-cuts, L-cuts and rolls.

type Media = Project['media'][number];

function media(id: string, seconds: number): Media {
  return {
    id,
    kind: 'video',
    duration: seconds,
    path: `D:\\Footage\\${id}`,
    relativePath: '',
    size: 1,
    modified: '',
    fingerprint: id,
    video: { codec: 'avc1', width: 1920, height: 1080, frameRate: { num: 30, den: 1 } },
    audio: { codec: 'mp4a.40.2', channels: 2, sampleRate: 48000 },
  };
}

/** No overlaps, and linked clips in sync and sharing some time. */
function ok(p: Project): Project {
  expect(timelineProblems(p)).toEqual([]);
  return p;
}

const clip = (p: Project, id: string): Clip => findClip(p, id)!.clip;
const span = (c: Clip) => [c.at, c.in, c.out];

function undoable(before: Project, after: Project) {
  const back = undo(record(emptyHistory(), before), after)!;
  expect(back.project).toEqual(before);
  expect(redo(back.history, back.project)!.project).toEqual(after);
}

/**
 * Two 10 s videos (m1, m2), 30 fps, each with linked sound: c1 (picture) and c2 (sound) at 0,
 * c3 and c4 from 300.
 */
function twoClips(): Project {
  const p = newProject();
  p.media.push(media('m1', 10), media('m2', 10));
  return ok(insertMedia(p, ['m1', 'm2'], 0).project);
}

/** The first clip's picture and sound cut down to 200 frames, so its sound has room to run on. */
function shortened(): Project {
  return ok(trimClip(twoClips(), 'c1', 'end', 200));
}

/** The second clip starting 30 frames into its file, right after the first: room to roll back. */
function withHandles(): Project {
  let p = trimClip(twoClips(), 'c3', 'start', 330);
  p = moveClips(p, ['c3'], -30).project;
  expect(span(clip(p, 'c4'))).toEqual([300, 30, 300]);
  return ok(p);
}

describe('trimming the sound or the picture alone (Alt)', () => {
  it("an L-cut: the sound carries on after its picture, and they stay linked and in sync", () => {
    const before = shortened();
    const p = ok(trimClip(before, 'c2', 'end', 260, { only: true }));
    expect(span(clip(p, 'c1'))).toEqual([0, 0, 200]);
    expect(span(clip(p, 'c2'))).toEqual([0, 0, 260]);
    expect(clip(p, 'c2').linkedTo).toBe('c1');
    expect(edgeOffset(p, clip(p, 'c2'), 'end')).toBe(-60);
    expect(edgeOffset(p, clip(p, 'c1'), 'end')).toBe(60);
    undoable(before, p);
  });

  it('stops at a neighbour, the end of the file, and one frame of shared time with its partner', () => {
    const p = shortened();
    // Not over the next sound clip at 300.
    expect(clipEnd(clip(trimClip(p, 'c2', 'end', 999, { only: true }), 'c2'))).toBe(300);
    expect(trimRange(p, 'c2', 'end', { only: true })).toEqual({ min: 1, max: 300 });
    // The start can't go past the picture's last frame, nor before the file's first.
    expect(trimRange(p, 'c2', 'start', { only: true })).toEqual({ min: 0, max: 199 });
    // Without Alt, both move, and the picture's limit holds too.
    expect(trimRange(p, 'c1', 'end')).toEqual({ min: 1, max: 300 });
  });

  it('a J-cut at the start: the picture starts later than its sound', () => {
    const p = ok(trimClip(shortened(), 'c1', 'start', 45, { only: true }));
    expect(span(clip(p, 'c1'))).toEqual([45, 45, 200]);
    expect(span(clip(p, 'c2'))).toEqual([0, 0, 200]);
    expect(edgeOffset(p, clip(p, 'c2'), 'start')).toBe(45);
  });

  it('plain trims and moves keep the J or L offset', () => {
    let p = ok(trimClip(shortened(), 'c2', 'end', 260, { only: true }));
    // A plain trim of the picture's end moves both ends by the same amount; the sound's limit holds.
    expect(trimRange(p, 'c1', 'end')!.max).toBe(240);
    p = ok(trimClip(p, 'c1', 'end', 150));
    expect([clipEnd(clip(p, 'c1')), clipEnd(clip(p, 'c2'))]).toEqual([150, 210]);
    // Moving keeps them together.
    p = ok(moveClips(rippleDelete(p, ['c3']), ['c1'], 50).project);
    expect([clip(p, 'c1').at, clipEnd(clip(p, 'c1')), clip(p, 'c2').at, clipEnd(clip(p, 'c2'))]).toEqual([50, 200, 50, 260]);
  });
});

describe('rolling the cut between two clips (Alt on an edge another clip touches)', () => {
  it('a J-cut in one drag: the next sound starts earlier and the one before ends earlier', () => {
    const before = withHandles();
    expect(touchingClip(before, 'c4', 'start')?.id).toBe('c2');
    expect(rollRange(before, 'c4', 'start')).toEqual({ min: 270, max: 300, other: 'c2' });
    const p = ok(rollEdit(before, 'c4', 'start', 280));
    expect(span(clip(p, 'c4'))).toEqual([280, 10, 300]);
    expect(span(clip(p, 'c2'))).toEqual([0, 0, 280]);
    // The pictures haven't moved.
    expect(span(clip(p, 'c1'))).toEqual(span(clip(before, 'c1')));
    expect(span(clip(p, 'c3'))).toEqual(span(clip(before, 'c3')));
    expect(edgeOffset(p, clip(p, 'c4'), 'start')).toBe(20);
    undoable(before, p);
  });

  it('stops at either clip’s limits, and needs a touching clip', () => {
    const p = withHandles();
    // c4 has only 30 frames before its start; c2 can't go past its file's end (300).
    expect(span(clip(rollEdit(p, 'c4', 'start', 100), 'c4'))).toEqual([270, 0, 300]);
    expect(rollEdit(p, 'c4', 'start', 400)).toBe(p);
    expect(rollRange(shortened(), 'c2', 'end')).toBeUndefined();
    const s = shortened();
    expect(rollEdit(s, 'c2', 'end', 250)).toBe(s);
  });
});

describe('the other edits with a J-cut or L-cut', () => {
  it('splitting where only the sound runs on: the piece over its picture stays linked', () => {
    const p0 = ok(trimClip(shortened(), 'c2', 'end', 260, { only: true }));
    const r = splitClips(p0, null, 230);
    const p = ok(r.project);
    expect(r.newIds).toHaveLength(1);
    expect(clip(p, 'c2').linkedTo).toBe('c1');
    expect(clipEnd(clip(p, 'c2'))).toBe(230);
    expect(clip(p, r.newIds[0]).linkedTo).toBeUndefined();
    expect(clip(p, 'c1').linkedTo).toBe('c2');
  });

  it('splitting where the next sound starts early: the later piece keeps its picture', () => {
    const p0 = ok(rollEdit(withHandles(), 'c4', 'start', 280));
    const r = splitClips(p0, null, 290);
    const p = ok(r.project);
    // The first picture (c1) and the early sound (c4) are under 290; c1's sound isn't.
    const right = r.newIds.find((id) => findClip(p, id)!.clip.media === 'm2')!;
    expect(clip(p, right).linkedTo).toBe('c3');
    expect(clip(p, 'c3').linkedTo).toBe(right);
    expect(clip(p, 'c4').linkedTo).toBeUndefined();
    expect(span(clip(p, 'c4'))).toEqual([280, 10, 20]);
  });

  it('splitting through both keeps each side linked, as before', () => {
    const p0 = ok(trimClip(shortened(), 'c2', 'end', 260, { only: true }));
    const p = ok(splitClips(p0, null, 100).project);
    expect(clip(p, 'c1').linkedTo).toBe('c2');
  });

  it('delete and close the gap take the picture and its sound together', () => {
    const p0 = ok(trimClip(shortened(), 'c2', 'end', 260, { only: true }));
    const p = ok(rippleDelete(p0, ['c1']));
    expect(findClip(p, 'c2')).toBeUndefined();
    // The 260 frames the sound took are closed; the 40 empty frames that were there before stay.
    expect(clip(p, 'c3').at).toBe(40);
    expect(clip(p, 'c4').at).toBe(40);
  });

  it('linking needs the picture and sound in sync; their edges can differ', () => {
    let p = unlinkClips(withHandles(), ['c3']);
    p = moveClips(p, ['c4'], 10).project;
    expect(canLink(p, ['c3', 'c4'])).toBeNull();
    p = ok(moveClips(p, ['c4'], -10).project);
    p = ok(trimClip(p, 'c4', 'end', 340));
    expect(canLink(p, ['c3', 'c4'])).not.toBeNull();
    p = ok(linkClips(p, ['c3', 'c4']));
    expect(clip(p, 'c4').linkedTo).toBe('c3');
  });

  it('the checks find linked clips out of sync', () => {
    const p = twoClips();
    const bad = { ...p, tracks: p.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => (c.id === 'c2' ? { ...c, at: c.at + 5 } : c)) })) };
    expect(timelineProblems(bad)).toContain('c1 and c2 are out of sync');
  });
});
