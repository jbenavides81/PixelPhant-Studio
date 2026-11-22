import { describe, expect, it } from 'vitest';
import { emptyHistory, record, redo, undo, UNDO_LIMIT } from '../../src/shared/history';
import { newProject, PROJECT_PRESETS, type Project } from '../../src/shared/project';
import {
  allClips,
  canLink,
  clipAt,
  clipEnd,
  deleteClips,
  findClip,
  insertMedia,
  landingFrame,
  linkClips,
  mediaFrames,
  moveClips,
  rippleDelete,
  sourceSeconds,
  splitClips,
  timelineEnd,
  timelineProblems,
  trimClip,
  trimRange,
  unlinkClips,
  withLinked,
} from '../../src/shared/timeline';

type Media = Project['media'][number];

function media(id: string, kind: Media['kind'], seconds: number | null, audio = true): Media {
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
    ...(kind !== 'image' && audio ? { audio: { codec: 'mp4a.40.2', channels: 2, sampleRate: 48000 } } : {}),
  };
}

/** A 30 fps project with a 10 s video (m1), a 2 s video (m2), a 3 s sound (m3), a picture (m4) and a silent 1 s video (m5). */
function base(): Project {
  const p = newProject();
  p.media.push(media('m1', 'video', 10), media('m2', 'video', 2), media('m3', 'audio', 3), media('m4', 'image', null), media('m5', 'video', 1, false));
  return p;
}

const video = (p: Project) => p.tracks[0].clips;
const audio = (p: Project) => p.tracks[1].clips;
const spans = (clips: { at: number; in: number; out: number }[]) => clips.map((c) => [c.at, c.in, c.out]);

/** Every result must have no overlaps and linked clips in step. */
function ok(p: Project): Project {
  expect(timelineProblems(p)).toEqual([]);
  return p;
}

/** Undo gives back exactly the project before the edit, and redo the one after. */
function undoable(before: Project, after: Project) {
  const h = record(emptyHistory(), before);
  const back = undo(h, after)!;
  expect(back.project).toEqual(before);
  const again = redo(back.history, back.project)!;
  expect(again.project).toEqual(after);
}

/** m1 at 0 (300 frames) then m2 at 300 (60 frames), each with linked sound. */
function twoClips(): Project {
  return ok(insertMedia(base(), ['m1', 'm2'], 0).project);
}

describe('media lengths', () => {
  it('counts frames at the project rate, for any source rate', () => {
    const p = base();
    expect(mediaFrames(p, p.media[0])).toBe(300);
    expect(mediaFrames(p, { ...p.media[0], duration: 10.005 })).toBe(300);
    const p60 = newProject(PROJECT_PRESETS.find((x) => x.id === '1080p60'));
    expect(mediaFrames(p60, p.media[0])).toBe(600);
    const p2997 = newProject(PROJECT_PRESETS.find((x) => x.id === '1080p2997'));
    expect(mediaFrames(p2997, { ...p.media[0], duration: 3.003 })).toBe(90);
  });
});

describe('adding clips', () => {
  it('a video goes on both tracks, linked; its length is the whole file', () => {
    const before = base();
    const { project: p, clipIds } = insertMedia(before, ['m1'], 0);
    ok(p);
    expect(clipIds).toEqual(['c1', 'c2']);
    expect(video(p)).toEqual([{ id: 'c1', media: 'm1', in: 0, out: 300, at: 0, linkedTo: 'c2' }]);
    expect(audio(p)).toEqual([{ id: 'c2', media: 'm1', in: 0, out: 300, at: 0, linkedTo: 'c1' }]);
    undoable(before, p);
  });

  it('sound only goes on the audio track, a picture and a silent video only on the video track', () => {
    let p = ok(insertMedia(base(), ['m3'], 0).project);
    expect(video(p)).toHaveLength(0);
    expect(spans(audio(p))).toEqual([[0, 0, 90]]);
    p = ok(insertMedia(base(), ['m4', 'm5'], 0).project);
    expect(spans(video(p))).toEqual([
      [0, 0, 150],
      [150, 0, 30],
    ]);
    expect(audio(p)).toHaveLength(0);
  });

  it('several files go one after another', () => {
    const p = twoClips();
    expect(spans(video(p))).toEqual([
      [0, 0, 300],
      [300, 0, 60],
    ]);
    expect(timelineEnd(p)).toBe(360);
  });

  it('dropped on a clip, it lands at the nearer edge and pushes later clips along on every track', () => {
    const p0 = twoClips();
    // Frame 100 is nearer m1's start: lands at 0, everything moves 60 along.
    const a = insertMedia(p0, ['m2'], 100);
    ok(a.project);
    expect(a.at).toBe(0);
    expect(spans(video(a.project))).toEqual([
      [0, 0, 60],
      [60, 0, 300],
      [360, 0, 60],
    ]);
    // Frame 200 is nearer m1's end: lands at 300, and the m2 already there moves along.
    const b = insertMedia(p0, ['m2'], 200);
    ok(b.project);
    expect(b.at).toBe(300);
    expect(spans(video(b.project)).map((s) => s[0])).toEqual([0, 300, 360]);
    expect(spans(audio(b.project)).map((s) => s[0])).toEqual([0, 300, 360]);
    undoable(p0, b.project);
  });

  it('nothing is pushed when there is room in a gap', () => {
    const p0 = ok(moveClips(twoClips(), ['c3'], 200).project); // m2 now at 500.
    const p = ok(insertMedia(p0, ['m5'], 400).project); // 30 frames fit in 300–500.
    expect(spans(video(p)).map((s) => s[0])).toEqual([0, 400, 500]);
  });

  it('a sound makes room on the sound track; the video track moves by the same amount, so nothing drifts', () => {
    let p = ok(insertMedia(base(), ['m5', 'm1'], 0).project); // silent m5 0–30, then m1 30–330 with sound.
    p = ok(insertMedia(p, ['m3'], 0).project); // 90 frames of sound at 0: m1's sound moves 60 along.
    expect(spans(audio(p)).map((s) => s[0])).toEqual([0, 90]);
    expect(spans(video(p)).map((s) => s[0])).toEqual([60, 90]);
  });

  it('a sound dropped inside a picture-only clip lands where it was dropped', () => {
    const p0 = ok(insertMedia(base(), ['m4'], 0).project); // picture 0–150, no sound
    const r = insertMedia(p0, ['m3'], 40);
    expect(r.at).toBe(40);
    expect(spans(audio(ok(r.project)))).toEqual([[40, 0, 90]]);
    expect(spans(video(r.project))).toEqual([[0, 0, 150]]);
  });
});

describe('moving clips', () => {
  it('moves a clip and its sound together', () => {
    const p0 = twoClips();
    const { project: p, at } = moveClips(p0, ['c3'], 100);
    ok(p);
    expect(at).toBe(400);
    expect(findClip(p, 'c3')!.clip.at).toBe(400);
    expect(findClip(p, 'c4')!.clip.at).toBe(400);
    undoable(p0, p);
  });

  it('never goes before frame 0', () => {
    const p = ok(moveClips(twoClips(), ['c1'], -50).project);
    expect(findClip(p, 'c1')!.clip.at).toBe(0);
  });

  it('dropped onto another clip, it goes to the nearer edge and pushes the rest along', () => {
    // Move m2 (300–360) to frame 50: inside m1, nearer its start, so it lands at 0 and m1 moves to 60.
    const p = ok(moveClips(twoClips(), ['c3'], 50 - 300).project);
    expect(spans(video(p))).toEqual([
      [0, 0, 60],
      [60, 0, 300],
    ]);
    expect(video(p)[0].id).toBe('c3');
    expect(spans(audio(p))).toEqual(spans(video(p)));
  });

  it('several clips move together and keep their spacing', () => {
    // m2 0–60 (c1, c2), m5 60–90 (c3, silent), m2 90–150 (c4, c5).
    const p0 = ok(insertMedia(base(), ['m2', 'm5', 'm2'], 0).project);
    const p = ok(moveClips(p0, ['c1', 'c4'], 500).project);
    expect(['c1', 'c2', 'c4', 'c5'].map((id) => findClip(p, id)!.clip.at)).toEqual([500, 500, 590, 590]);
    expect(findClip(p, 'c3')!.clip.at).toBe(60);
  });

  it('a clip moved onto itself or by nothing changes nothing', () => {
    const p0 = twoClips();
    expect(moveClips(p0, ['c1'], 0).moved).toBe(false);
    expect(moveClips(p0, ['nope'], 10).project).toBe(p0);
  });

  it('an unlinked picture can be moved over its old sound, which stays where it was', () => {
    const p0 = ok(unlinkClips(twoClips(), ['c1']));
    const p = ok(moveClips(p0, ['c1'], 150).project);
    // Frame 150 is inside the sound c2 (0–300), but that's another track: it lands at 150.
    expect(findClip(p, 'c1')!.clip.at).toBe(150);
    expect(findClip(p, 'c2')!.clip.at).toBe(0);
    // m2 (300–360) is pushed to make room on the video track, and its sound moves with it.
    expect(findClip(p, 'c3')!.clip.at).toBe(450);
    expect(findClip(p, 'c4')!.clip.at).toBe(450);
  });

  it('an unlinked sound moves on its own, pushing later clips on both tracks', () => {
    const p0 = ok(unlinkClips(twoClips(), ['c2']));
    const p = ok(moveClips(p0, ['c2'], 500).project);
    expect(findClip(p, 'c1')!.clip.at).toBe(0);
    expect(findClip(p, 'c2')!.clip.at).toBe(500);
  });
});

describe('trimming', () => {
  it('trims either edge of a clip and its sound together', () => {
    const p0 = twoClips();
    const start = ok(trimClip(p0, 'c1', 'start', 30));
    expect(spans([findClip(start, 'c1')!.clip, findClip(start, 'c2')!.clip])).toEqual([
      [30, 30, 300],
      [30, 30, 300],
    ]);
    undoable(p0, start);
    const end = ok(trimClip(p0, 'c2', 'end', 200));
    expect(spans([findClip(end, 'c1')!.clip])).toEqual([[0, 0, 200]]);
    expect(spans([findClip(end, 'c2')!.clip])).toEqual([[0, 0, 200]]);
    undoable(p0, end);
  });

  it('stops at the first and last frame of the media', () => {
    let p = ok(trimClip(twoClips(), 'c1', 'start', 30));
    // Back past the first frame: stops at frame 0 of the media.
    p = ok(trimClip(p, 'c1', 'start', -100));
    expect(spans([findClip(p, 'c1')!.clip])).toEqual([[0, 0, 300]]);
    // A clip trimmed to its very first frame and its very last.
    const first = ok(trimClip(p, 'c1', 'end', 1));
    expect(spans([findClip(first, 'c1')!.clip])).toEqual([[0, 0, 1]]);
    const last = ok(trimClip(p, 'c1', 'start', 299));
    expect(spans([findClip(last, 'c1')!.clip])).toEqual([[299, 299, 300]]);
    // Never shorter than one frame.
    expect(spans([findClip(trimClip(last, 'c1', 'start', 400), 'c1')!.clip])).toEqual([[299, 299, 300]]);
    // Past the last frame: it can't, even with room after it.
    const moved = ok(moveClips(twoClips(), ['c3'], 100).project);
    const longer = ok(trimClip(ok(trimClip(moved, 'c1', 'end', 250)), 'c1', 'end', 390));
    expect(spans([findClip(longer, 'c1')!.clip])).toEqual([[0, 0, 300]]);
  });

  it('never covers the next or previous clip', () => {
    const p0 = ok(trimClip(twoClips(), 'c1', 'end', 250)); // gap 250–300
    expect(trimRange(p0, 'c1', 'end')).toEqual({ min: 1, max: 300 });
    const p = ok(trimClip(p0, 'c3', 'start', 200));
    // m2 starts at its frame 0, so it can't stretch back at all.
    expect(spans([findClip(p, 'c3')!.clip])).toEqual([[300, 0, 60]]);
    const trimmed = ok(trimClip(p0, 'c3', 'start', 320));
    expect(spans([findClip(ok(trimClip(trimmed, 'c3', 'start', 0)), 'c3')!.clip])).toEqual([[300, 0, 60]]);
  });

  it('a picture can be stretched at either end', () => {
    let p = ok(insertMedia(base(), ['m4'], 100).project);
    p = ok(trimClip(p, 'c1', 'end', 400));
    expect(spans(video(p))).toEqual([[100, 0, 300]]);
    p = ok(trimClip(p, 'c1', 'start', 0));
    expect(spans(video(p))).toEqual([[0, 0, 400]]);
  });

  it('unlinked, only the one clip is trimmed', () => {
    const p = ok(trimClip(unlinkClips(twoClips(), ['c1']), 'c2', 'end', 100));
    expect(findClip(p, 'c1')!.clip.out).toBe(300);
    expect(findClip(p, 'c2')!.clip.out).toBe(100);
  });
});

describe('splitting', () => {
  it('splits a clip and its sound at a frame; the halves stay linked in pairs', () => {
    const p0 = twoClips();
    const { project: p, newIds } = splitClips(p0, ['c1'], 100);
    ok(p);
    expect(newIds).toEqual(['c5', 'c6']);
    expect(video(p)).toEqual([
      { id: 'c1', media: 'm1', in: 0, out: 100, at: 0, linkedTo: 'c2' },
      { id: 'c5', media: 'm1', in: 100, out: 300, at: 100, linkedTo: 'c6' },
      { id: 'c3', media: 'm2', in: 0, out: 60, at: 300, linkedTo: 'c4' },
    ]);
    expect(findClip(p, 'c6')!.clip).toEqual({ id: 'c6', media: 'm1', in: 100, out: 300, at: 100, linkedTo: 'c5' });
    undoable(p0, p);
  });

  it('with nothing chosen, splits everything under the frame; at a clip edge, nothing', () => {
    const p0 = twoClips();
    expect(allClips(splitClips(p0, null, 320).project)).toHaveLength(6);
    expect(splitClips(p0, null, 300).project).toBe(p0);
    expect(splitClips(p0, null, 0).project).toBe(p0);
  });

  it('splits at the first and last frame inside a clip', () => {
    const first = ok(splitClips(twoClips(), ['c1'], 1).project);
    expect(spans(video(first)).slice(0, 2)).toEqual([
      [0, 0, 1],
      [1, 1, 300],
    ]);
    const last = ok(splitClips(twoClips(), ['c1'], 299).project);
    expect(spans(video(last)).slice(0, 2)).toEqual([
      [0, 0, 299],
      [299, 299, 300],
    ]);
  });
});

describe('deleting', () => {
  it('delete leaves a gap; the sound goes too', () => {
    const p0 = twoClips();
    const p = ok(deleteClips(p0, ['c1']));
    expect(spans(video(p))).toEqual([[300, 0, 60]]);
    expect(spans(audio(p))).toEqual([[300, 0, 60]]);
    undoable(p0, p);
  });

  it('ripple delete closes the gap on every track', () => {
    const p0 = twoClips();
    const p = ok(rippleDelete(p0, ['c1']));
    expect(spans(video(p))).toEqual([[0, 0, 60]]);
    expect(spans(audio(p))).toEqual([[0, 0, 60]]);
    undoable(p0, p);
  });

  it('ripple delete only closes as far as the other track has room, so nothing drifts', () => {
    // m1's picture unlinked and deleted alone: its sound stays.
    const p0 = ok(unlinkClips(twoClips(), ['c1']));
    const p = ok(rippleDelete(p0, ['c1']));
    // The sound is still 0–300, so m2 can't move back.
    expect(spans(video(p))).toEqual([[300, 0, 60]]);
    expect(findClip(p, 'c4')!.clip.at).toBe(300);
  });

  it('ripple delete of several clips closes each gap', () => {
    const p0 = ok(insertMedia(base(), ['m2', 'm5', 'm2', 'm5'], 0).project); // m2 0–60, m5 60–90, m2 90–150, m5 150–180
    const p = ok(rippleDelete(p0, ['c1', 'c5']));
    expect(spans(video(p))).toEqual([
      [0, 0, 30],
      [30, 0, 30],
    ]);
  });
});

describe('linking', () => {
  it('unlinks and links again', () => {
    const p0 = twoClips();
    const p = ok(unlinkClips(p0, ['c1']));
    expect(findClip(p, 'c1')!.clip.linkedTo).toBeUndefined();
    expect(findClip(p, 'c2')!.clip.linkedTo).toBeUndefined();
    expect([...withLinked(p, ['c1'])]).toEqual(['c1']);
    undoable(p0, p);
    expect(canLink(p, ['c1', 'c2'])).not.toBeNull();
    expect(canLink(p, ['c1', 'c4'])).toBeNull(); // different files
    const again = ok(linkClips(p, ['c1', 'c2']));
    expect(again).toEqual(p0);
  });
});

describe('where drops land, and what plays', () => {
  it('a drop inside a clip goes to the nearer edge; in a gap, where it was dropped', () => {
    const p = ok(moveClips(twoClips(), ['c3'], 100).project); // m1 0–300, m2 400–460
    expect(landingFrame(p, 140)).toBe(0);
    expect(landingFrame(p, 160)).toBe(300);
    expect(landingFrame(p, 350)).toBe(350);
    expect(landingFrame(p, -20)).toBe(0);
  });

  it('finds the clip at a frame, and the source time for a frame', () => {
    const p = ok(trimClip(twoClips(), 'c1', 'start', 30)); // m1 from its frame 30, at 30
    expect(clipAt(p, 'video', 29)).toBeUndefined();
    expect(clipAt(p, 'video', 30)!.id).toBe('c1');
    expect(clipAt(p, 'video', 299)!.id).toBe('c1');
    expect(clipAt(p, 'video', 300)!.id).toBe('c3');
    expect(clipAt(p, 'audio', 359)!.id).toBe('c4');
    expect(clipAt(p, 'audio', 360)).toBeUndefined();
    const c = clipAt(p, 'video', 45)!;
    // Timeline frame 45 is source frame 45; asked for half a frame on, so frame 45 is found.
    expect(sourceSeconds(p, c, 45, 30)).toBeCloseTo(45 / 30 + 1 / 60, 5);
    expect(Math.floor(sourceSeconds(p, c, 45, 30) * 30)).toBe(45);
    // A 60 fps source in a 30 fps project: frame 45 of the timeline is source frame 90.
    expect(Math.floor(sourceSeconds(p, c, 45, 60) * 60)).toBe(90);
    expect(clipEnd(c)).toBe(300);
  });
});

describe('undo history', () => {
  it('undoes and redoes in order, and a new edit clears redo', () => {
    const a = base();
    const b = insertMedia(a, ['m1'], 0).project;
    const c = trimClip(b, 'c1', 'end', 100);
    let h = record(record(emptyHistory(), a), b);
    const u1 = undo(h, c)!;
    expect(u1.project).toBe(b);
    const u2 = undo(u1.history, u1.project)!;
    expect(u2.project).toBe(a);
    expect(undo(u2.history, u2.project)).toBeNull();
    const r1 = redo(u2.history, u2.project)!;
    expect(r1.project).toBe(b);
    h = record(r1.history, r1.project);
    expect(h.future).toEqual([]);
  });

  it(`keeps at most ${UNDO_LIMIT} steps`, () => {
    let h = emptyHistory();
    for (let i = 0; i < UNDO_LIMIT + 20; i++) h = record(h, base());
    expect(h.past).toHaveLength(UNDO_LIMIT);
  });
});
