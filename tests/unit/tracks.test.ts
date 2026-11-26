// Stop 2a: several tracks (docs/Plan_Phase2.md, section 2.1). The edit model with many tracks,
// moving clips between them, locked tracks, pan, and project format 3.
import { describe, expect, it } from 'vitest';
import { emptyHistory, record, redo, undo } from '../../src/shared/history';
import { onlyMixerChanged, panGains, panText, setClipGain, setFade, setTrackMix } from '../../src/shared/mix';
import { MAX_TRACKS, newProject, parseProject, PROJECT_VERSION, serializeProject, type Project } from '../../src/shared/project';
import {
  allClips,
  clipEnd,
  deleteClips,
  editable,
  findClip,
  insertMedia,
  layersAt,
  linkClips,
  moveClips,
  rippleDelete,
  splitClips,
  timelineProblems,
  trackShiftFor,
  trimClip,
  unlinkClips,
  type Clip,
} from '../../src/shared/timeline';
import {
  addTrack,
  defaultTrackName,
  ensureTrack,
  moveTrack,
  removeTrack,
  renameTrack,
  setTrackOptions,
  trackAt,
  trackName,
  trackNumber,
  trackOfClip,
  tracksOf,
} from '../../src/shared/tracks';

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

/** 30 fps: a 10 s video (m1), a 2 s video (m2), a 3 s sound (m3), a picture (m4). */
function base(): Project {
  const p = newProject();
  p.media.push(media('m1', 'video', 10), media('m2', 'video', 2), media('m3', 'audio', 3), media('m4', 'image', null));
  return p;
}

function ok(p: Project): Project {
  expect(timelineProblems(p)).toEqual([]);
  return p;
}

const clipsOn = (p: Project, kind: 'video' | 'audio', n: number) => trackAt(p, kind, n)?.clips ?? [];
const trackOf = (p: Project, id: string) => {
  const t = trackOfClip(p, id)!;
  return `${t.kind === 'video' ? 'V' : 'A'}${trackNumber(p, t)}`;
};

/** m1 on tracks 1 (0–300) and m2 on tracks 2 (0–60), each with its sound. */
function layered(): Project {
  let p = insertMedia(base(), ['m1'], 0).project;
  p = insertMedia(p, ['m2'], 0, 2).project;
  return ok(p);
}

function undoable(before: Project, after: Project) {
  const h = record(emptyHistory(), before);
  const back = undo(h, after)!;
  expect(back.project).toEqual(before);
  expect(redo(back.history, back.project)!.project).toEqual(after);
}

describe('tracks', () => {
  it('a new project has video 1 and sound 1, named by their place', () => {
    const p = newProject();
    expect(tracksOf(p, 'video').map((t) => trackName(p, t))).toEqual(['Video 1']);
    expect(tracksOf(p, 'audio').map((t) => trackName(p, t))).toEqual(['Sound 1']);
    expect(defaultTrackName('video', 3)).toBe('Video 3');
  });

  it('adds tracks with the next number, up to 10 of each kind', () => {
    let p = newProject();
    for (let i = 2; i <= MAX_TRACKS; i++) {
      const r = addTrack(p, 'video')!;
      p = r.project;
      expect(trackNumber(p, p.tracks.find((t) => t.id === r.id)!)).toBe(i);
    }
    expect(addTrack(p, 'video')).toBeNull();
    expect(tracksOf(p, 'video')).toHaveLength(MAX_TRACKS);
    // Sound tracks are separate, and picture tracks stay before them in the file.
    p = addTrack(p, 'audio')!.project;
    expect(tracksOf(p, 'audio').map((t) => t.id)).toEqual(['a1', 'a2']);
    expect(p.tracks.findIndex((t) => t.kind === 'audio')).toBe(MAX_TRACKS);
    expect(new Set(p.tracks.map((t) => t.id)).size).toBe(p.tracks.length);
  });

  it('ensureTrack adds empty tracks up to the number asked for, and no further than 10', () => {
    const r = ensureTrack(newProject(), 'audio', 3)!;
    expect(tracksOf(r.project, 'audio').map((t) => t.clips.length)).toEqual([0, 0, 0]);
    expect(trackNumber(r.project, r.track)).toBe(3);
    expect(ensureTrack(newProject(), 'video', MAX_TRACKS + 1)).toBeNull();
    expect(ensureTrack(newProject(), 'video', 0)).toBeNull();
  });

  it('renames: spaces tidied, at most 40 characters, and an empty name goes back to "Video 2"', () => {
    let p = addTrack(newProject(), 'video')!.project;
    p = renameTrack(p, 'v2', '  Titles   and   logos ');
    expect(trackName(p, trackAt(p, 'video', 2)!)).toBe('Titles and logos');
    expect(renameTrack(p, 'v2', 'Titles and logos')).toBe(p);
    p = renameTrack(p, 'v2', 'x'.repeat(60));
    expect(trackAt(p, 'video', 2)!.name).toHaveLength(40);
    p = renameTrack(p, 'v2', '   ');
    expect(trackAt(p, 'video', 2)!.name).toBeUndefined();
    expect(trackName(p, trackAt(p, 'video', 2)!)).toBe('Video 2');
  });

  it('reorders tracks within their kind; numbers follow the order, and clips go with their track', () => {
    const p0 = layered();
    const p = moveTrack(p0, 'v2', -1);
    expect(tracksOf(p, 'video').map((t) => t.id)).toEqual(['v2', 'v1']);
    expect(trackOf(p, findClip(p0, clipsOn(p0, 'video', 2)[0].id)!.clip.id)).toBe('V1');
    expect(moveTrack(p, 'v2', -1)).toBe(p);
    expect(moveTrack(p, 'v1', 5)).toBe(p);
    // Sound tracks are untouched.
    expect(tracksOf(p, 'audio')).toEqual(tracksOf(p0, 'audio'));
    ok(p);
    undoable(p0, p);
  });

  it('removes a track with its clips, unlinking their partners; never the last of a kind', () => {
    const p0 = layered();
    const picture = clipsOn(p0, 'video', 2)[0];
    const p = ok(removeTrack(p0, 'v2'));
    expect(tracksOf(p, 'video')).toHaveLength(1);
    expect(findClip(p, picture.id)).toBeUndefined();
    // Its sound stays, unlinked.
    const sound = findClip(p, picture.linkedTo!)!.clip;
    expect(sound.linkedTo).toBeUndefined();
    expect(removeTrack(p, 'v1')).toBe(p);
    undoable(p0, p);
  });

  it('lock is on any track; show or hide only on picture tracks; defaults stay out of the file', () => {
    let p = newProject();
    p = setTrackOptions(p, 'v1', { hidden: true, lock: true });
    expect(trackAt(p, 'video', 1)).toMatchObject({ hidden: true, lock: true });
    expect(setTrackOptions(p, 'a1', { hidden: true })).toBe(p);
    p = setTrackOptions(p, 'v1', { hidden: false, lock: false });
    expect(Object.keys(trackAt(p, 'video', 1)!)).toEqual(['id', 'kind', 'clips']);
  });
});

describe('placing media on a track', () => {
  it('a video dropped on track 2 goes on video 2, with its sound on sound 2, both added', () => {
    const p0 = ok(insertMedia(base(), ['m1'], 0).project);
    const r = insertMedia(p0, ['m2'], 30, 2);
    const p = ok(r.project);
    expect(tracksOf(p, 'video')).toHaveLength(2);
    expect(tracksOf(p, 'audio')).toHaveLength(2);
    const [v, a] = r.clipIds.map((id) => findClip(p, id)!.clip);
    expect([trackOf(p, v.id), trackOf(p, a.id)]).toEqual(['V2', 'A2']);
    expect(v.linkedTo).toBe(a.id);
    expect(v.at).toBe(30);
  });

  it('a picture on track 3 adds video 2 and 3 but no sound track; a sound on track 2 adds only sound 2', () => {
    let p = ok(insertMedia(base(), ['m4'], 0, 3).project);
    expect(tracksOf(p, 'video').map((t) => t.clips.length)).toEqual([0, 0, 1]);
    expect(tracksOf(p, 'audio')).toHaveLength(1);
    p = ok(insertMedia(p, ['m3'], 0, 2).project);
    expect(tracksOf(p, 'audio').map((t) => t.clips.length)).toEqual([0, 1]);
    expect(tracksOf(p, 'video')).toHaveLength(3);
  });

  it('dropping in the middle of a clip on its own track lands at the nearer edge, and every track moves along', () => {
    const p0 = layered(); // m1 0–300 on 1, m2 0–60 on 2
    const r = insertMedia(p0, ['m2'], 20, 2); // inside m2 on track 2: lands at 0
    const p = ok(r.project);
    expect(r.at).toBe(0);
    // Everything from frame 0 moved 60 along, on every track, so nothing drifts.
    expect(clipsOn(p, 'video', 1)[0].at).toBe(60);
    expect(clipsOn(p, 'video', 2).map((c) => c.at)).toEqual([0, 60]);
  });

  it('nothing is placed on a locked track', () => {
    const p0 = setTrackOptions(layered(), 'a2', { lock: true });
    const r = insertMedia(p0, ['m2'], 400, 2);
    expect(r.project).toBe(p0);
    expect(r.clipIds).toEqual([]);
    // A picture alone goes on video 2, which isn't locked.
    expect(insertMedia(p0, ['m4'], 400, 2).clipIds).toHaveLength(1);
  });
});

describe('moving clips between tracks', () => {
  it('a picture moved up a track takes its sound to the sound track with the same number, added if needed', () => {
    const p0 = ok(insertMedia(base(), ['m1'], 0).project);
    const v = clipsOn(p0, 'video', 1)[0];
    const r = moveClips(p0, [v.id], 0, 1);
    const p = ok(r.project);
    expect(r.moved).toBe(true);
    expect([trackOf(p, v.id), trackOf(p, v.linkedTo!)]).toEqual(['V2', 'A2']);
    expect(findClip(p, v.id)!.clip.at).toBe(0);
    undoable(p0, p);
  });

  it('moves along the timeline and between tracks in one go, making room on the new track', () => {
    const p0 = layered(); // m1 0–300 on 1, m2 0–60 on 2
    const m2 = clipsOn(p0, 'video', 2)[0];
    // m2 down to track 1, at frame 100: inside m1, so it lands at m1's nearer edge (0).
    const r = moveClips(p0, [m2.id], 100, -1);
    const p = ok(r.project);
    expect(trackOf(p, m2.id)).toBe('V1');
    expect(trackOf(p, m2.linkedTo!)).toBe('A1');
    expect(clipsOn(p, 'video', 1).map((c) => [c.media, c.at])).toEqual([
      ['m2', 0],
      ['m1', 60],
    ]);
    expect(clipsOn(p, 'video', 2)).toEqual([]);
  });

  it('stays within tracks 1 to 10, and never moves onto a locked track', () => {
    const p0 = layered();
    const m1 = clipsOn(p0, 'video', 1)[0];
    expect(trackShiftFor(p0, [m1.id], -1)).toBe(0);
    expect(trackShiftFor(p0, [m1.id], 99)).toBe(MAX_TRACKS - 1);
    const locked = setTrackOptions(p0, 'a2', { lock: true });
    expect(trackShiftFor(locked, [m1.id], 1)).toBe(0);
    expect(moveClips(locked, [m1.id], 0, 1).moved).toBe(false);
    // Picture on 2 and sound on 1 together, both up 9: the picture would pass 10, so only 8.
    const mixed = moveClips(unlinkClips(p0, [m1.id]), [clipsOn(p0, 'video', 2)[0].id, m1.linkedTo!], 0, 0).project;
    expect(trackShiftFor(mixed, [clipsOn(p0, 'video', 2)[0].id, m1.linkedTo!], 9)).toBe(8);
  });

  it('linked clips stay in sync after every edit, on several tracks', () => {
    let p = layered();
    p = ok(insertMedia(p, ['m1'], 0, 3).project);
    const steps: ((q: Project) => Project)[] = [
      (q) => moveClips(q, [clipsOn(q, 'video', 3)[0].id], 45, -1).project,
      (q) => trimClip(q, clipsOn(q, 'video', 2)[0].id, 'end', 30),
      (q) => splitClips(q, null, 50).project,
      (q) => moveTrack(q, 'v3', -2),
      (q) => moveClips(q, [clipsOn(q, 'audio', 1)[0].id], -10, 2).project,
      (q) => rippleDelete(q, [clipsOn(q, 'video', 2)[0]?.id ?? '']),
      (q) => deleteClips(q, [clipsOn(q, 'audio', 2)[0]?.id ?? '']),
      (q) => removeTrack(q, 'a3'),
    ];
    for (const step of steps) {
      const before = p;
      p = ok(step(p));
      undoable(before, p);
    }
  });
});

describe('locked tracks', () => {
  /** m1 on track 1, m2 on track 2, sound 2 locked: m2's picture can't change either (its partner is locked). */
  function lockedTwo(): { p: Project; m1: Clip; m2: Clip } {
    const p0 = layered();
    const m1 = clipsOn(p0, 'video', 1)[0];
    const m2 = clipsOn(p0, 'video', 2)[0];
    return { p: setTrackOptions(p0, 'a2', { lock: true }), m1, m2 };
  }

  it('no edit changes a clip on a locked track, or its partner', () => {
    const { p, m1, m2 } = lockedTwo();
    expect([...editable(p, [m1.id, m2.id])].sort()).toEqual([m1.id, m1.linkedTo!].sort());
    expect(moveClips(p, [m2.id], 30).moved).toBe(false);
    expect(trimClip(p, m2.id, 'end', 30)).toBe(p);
    expect(trimClip(p, m2.linkedTo!, 'end', 30, { only: true })).toBe(p);
    expect(deleteClips(p, [m2.id])).toBe(p);
    expect(rippleDelete(p, [m2.id])).toBe(p);
    expect(unlinkClips(p, [m2.id])).toBe(p);
    expect(setFade(p, [m2.linkedTo!], 'in', 10)).toBe(p);
    expect(setClipGain(p, [m2.id], -6)).toBe(p);
    // The picture alone is on an unlocked track, so with `only` it can be trimmed.
    expect(trimClip(p, m2.id, 'end', 30, { only: true })).not.toBe(p);
  });

  it('splitting at the playhead leaves locked clips whole', () => {
    const { p, m1 } = lockedTwo();
    const r = splitClips(p, null, 30);
    const q = ok(r.project);
    expect(clipsOn(q, 'audio', 2)).toHaveLength(1);
    expect(clipsOn(q, 'video', 1)).toHaveLength(2);
    expect(clipsOn(q, 'audio', 1)).toHaveLength(2);
    expect(findClip(q, m1.id)!.clip.out).toBe(30);
  });

  it('locked clips still move along when room is made or a gap closes, so nothing drifts', () => {
    const p0 = ok(insertMedia(insertMedia(base(), ['m2'], 0).project, ['m1'], 60).project); // m2 0–60, m1 60–360 on track 1
    const p1 = ok(insertMedia(p0, ['m3'], 100, 2).project); // sound 2, 100–190
    const p = setTrackOptions(p1, 'a2', { lock: true });
    const pushed = ok(insertMedia(p, ['m2'], 0).project);
    expect(clipsOn(pushed, 'audio', 2)[0].at).toBe(160);
    const closed = ok(rippleDelete(p, [clipsOn(p, 'video', 1)[0].id]));
    expect(clipsOn(closed, 'audio', 2)[0].at).toBe(40);
  });

  it('linking needs both clips unlocked', () => {
    const p0 = layered();
    const m2 = clipsOn(p0, 'video', 2)[0];
    const apart = unlinkClips(p0, [m2.id]);
    const locked = setTrackOptions(apart, 'v2', { lock: true });
    expect(linkClips(locked, [m2.id, m2.linkedTo!])).toBe(locked);
    expect(findClip(linkClips(apart, [m2.id, m2.linkedTo!]), m2.id)!.clip.linkedTo).toBe(m2.linkedTo);
  });
});

describe('layers', () => {
  it('the pictures at a frame, from video 1 up, without hidden tracks', () => {
    const p = layered();
    expect(layersAt(p, 10).map((l) => l.track.id)).toEqual(['v1', 'v2']);
    expect(layersAt(p, 100).map((l) => l.track.id)).toEqual(['v1']);
    expect(layersAt(setTrackOptions(p, 'v1', { hidden: true }), 10).map((l) => l.track.id)).toEqual(['v2']);
    expect(layersAt(moveTrack(p, 'v2', -1), 10).map((l) => l.track.id)).toEqual(['v2', 'v1']);
  });

  it('every clip is on exactly one track, and the ends are right', () => {
    const p = layered();
    expect(allClips(p)).toHaveLength(4);
    expect(Math.max(...allClips(p).map(clipEnd))).toBe(300);
  });
});

describe('pan', () => {
  it('the centre leaves the sound as it is; a side keeps that side and turns the other down', () => {
    expect(panGains(0)).toEqual({ left: 1, right: 1 });
    expect(panGains(-100)).toEqual({ left: 1, right: 0 });
    expect(panGains(100)).toEqual({ left: 0, right: 1 });
    const half = panGains(50);
    expect(half.right).toBe(1);
    expect(20 * Math.log10(half.left)).toBeCloseTo(-3.01, 1);
    for (let v = -100; v <= 100; v += 5) {
      const g = panGains(v);
      expect(Math.max(g.left, g.right)).toBe(1);
      expect(Math.min(g.left, g.right)).toBeGreaterThanOrEqual(0);
    }
    expect(panGains(250)).toEqual(panGains(100));
  });

  it('is shown in plain words and kept out of the file at the centre', () => {
    expect([panText(0), panText(-30), panText(100)]).toEqual(['Centre', 'Left 30', 'Right 100']);
    let p = setTrackMix(newProject(), 'a1', { pan: -30.4 });
    expect(trackAt(p, 'audio', 1)!.pan).toBe(-30);
    p = setTrackMix(p, 'a1', { pan: 0 });
    expect('pan' in trackAt(p, 'audio', 1)!).toBe(false);
  });

  it('pan, names and locks change the sound or nothing on screen, so playback carries on; hiding a track does not', () => {
    const p = layered();
    expect(onlyMixerChanged(p, setTrackMix(p, 'a2', { pan: 40 }))).toBe(true);
    expect(onlyMixerChanged(p, renameTrack(p, 'v1', 'Main'))).toBe(true);
    expect(onlyMixerChanged(p, setTrackOptions(p, 'v1', { lock: true }))).toBe(true);
    expect(onlyMixerChanged(p, setTrackOptions(p, 'v2', { hidden: true }))).toBe(false);
  });
});

describe('project format 3 (and later)', () => {
  const fixtureV2 = (): Record<string, unknown> => {
    const p = JSON.parse(serializeProject(insertMedia(base(), ['m1'], 0).project)) as Record<string, unknown>;
    p.version = 2;
    return p;
  };

  it('a version 2 project opens unchanged, and is saved as the current version', () => {
    const v2 = fixtureV2();
    const r = parseProject(JSON.stringify(v2));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.project.version).toBe(PROJECT_VERSION);
    expect(PROJECT_VERSION).toBeGreaterThanOrEqual(3);
    expect(r.project.tracks).toEqual(v2.tracks);
    expect(JSON.parse(serializeProject(r.project)).version).toBe(PROJECT_VERSION);
  });

  it('tracks, names, locks, hiding and pan are saved and read back exactly', () => {
    let p = layered();
    p = renameTrack(p, 'v2', 'Logos Ω');
    p = setTrackOptions(setTrackOptions(p, 'v2', { hidden: true }), 'a1', { lock: true });
    p = setTrackMix(p, 'a2', { pan: 70, solo: true });
    p = moveTrack(p, 'v2', -1);
    const back = parseProject(serializeProject(p));
    expect(back.ok && back.project).toEqual(p);
  });

  it('refuses more than 10 tracks of a kind, and a clip linked to one on the same kind of track', () => {
    const many = JSON.parse(serializeProject(newProject())) as { tracks: unknown[] };
    for (let i = 2; i <= MAX_TRACKS + 1; i++) many.tracks.push({ id: `v${i}`, kind: 'video', clips: [] });
    const r = parseProject(JSON.stringify(many));
    expect(r.ok).toBe(false);
    expect(!r.ok && r.detail.join(' ')).toMatch(/11 video tracks/);

    const p = JSON.parse(serializeProject(layered())) as { tracks: { kind: string; clips: { id: string; linkedTo?: string }[] }[] };
    const [v1, v2] = p.tracks.filter((t) => t.kind === 'video');
    v1.clips[0].linkedTo = v2.clips[0].id;
    const bad = parseProject(JSON.stringify(p));
    expect(bad.ok).toBe(false);
    expect(!bad.ok && bad.detail.join(' ')).toMatch(/same kind of track/);
  });

  it('refuses a pan out of range or a name that is too long', () => {
    for (const change of [(t: Record<string, unknown>) => (t.pan = 101), (t: Record<string, unknown>) => (t.pan = 1.5), (t: Record<string, unknown>) => (t.name = 'x'.repeat(41)), (t: Record<string, unknown>) => (t.name = '')]) {
      const p = JSON.parse(serializeProject(newProject())) as { tracks: Record<string, unknown>[] };
      change(p.tracks[1]);
      expect(parseProject(JSON.stringify(p)).ok).toBe(false);
    }
  });
});
