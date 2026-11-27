import { describe, expect, it } from 'vitest';
import { newProject, parseProject, PROJECT_VERSION, serializeProject, type Project } from '../../src/shared/project';
import { clipEnd, findClip, insertMedia, moveClips, splitClips, timelineProblems, trimClip, trimRange } from '../../src/shared/timeline';
import { addTrack, setTrackOptions } from '../../src/shared/tracks';
import { insertTitle, newTitle, setTitle, TITLE_STYLES, titleName, titleTrack, type Title } from '../../src/shared/titles';
import { setFade } from '../../src/shared/mix';
import { addTransition } from '../../src/shared/transitions';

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
    ...(kind === 'video' ? { audio: { codec: 'mp4a.40.2', channels: 2, sampleRate: 48000 } } : {}),
  };
}

function base(): Project {
  const p = newProject();
  p.media.push(media('m1', 'video', 10));
  return p;
}

const ok = (p: Project) => {
  expect(timelineProblems(p)).toEqual([]);
  return p;
};
const titleOf = (p: Project, id: string) => findClip(p, id)!.clip.title!;

describe('new titles', () => {
  it('each style starts with its own look, scaled to the frame', () => {
    expect(TITLE_STYLES.map((s) => s.id)).toEqual(['plain', 'heading', 'lower-third', 'credits']);
    const plain = newTitle('plain', 1920, 1080);
    expect(plain).toMatchObject({ text: 'Title', font: 'inter', align: 'centre', x: 960, y: 540, size: 72 });
    const heading = newTitle('heading', 1920, 1080);
    expect(heading).toMatchObject({ font: 'inter-display', weight: 700, size: 120 });
    expect(heading.outline).toBeTruthy();
    const lower = newTitle('lower-third', 1920, 1080);
    expect(lower).toMatchObject({ align: 'left', x: 154, y: 864 });
    expect(lower.box).toEqual({ colour: '#000000', opacity: 60 });
    expect(newTitle('heading', 3840, 2160).size).toBe(240);
    expect(titleName(lower)).toBe('Name');
    expect(titleName({ ...plain, text: '\n  \n' })).toBe('Title');
  });

  it('a title goes on the highest picture track at the playhead, 5 seconds long, making room', () => {
    let p = insertMedia(base(), ['m1'], 0).project;
    p = addTrack(p, 'video')!.project;
    const top = titleTrack(p)!;
    expect(top.id).not.toBe('v1');
    const r = insertTitle(p, 'plain', 100);
    ok(r.project);
    const c = findClip(r.project, r.clipId!)!;
    expect(c.track.id).toBe(top.id);
    expect([c.clip.at, c.clip.out - c.clip.in]).toEqual([100, 150]);
    expect(c.clip.media).toBeUndefined();
    // On track 1, inside the video: it goes to the nearer edge, and the video stays where it is.
    const r1 = insertTitle(p, 'heading', 100, 1);
    ok(r1.project);
    expect(findClip(r1.project, r1.clipId!)!.clip.at).toBe(0);
    // On a locked track numbered by hand: nothing.
    expect(insertTitle(setTrackOptions(p, top.id, { lock: true }), 'plain', 100, 2).clipId).toBeNull();
  });

  it('over a video on the highest track, the title goes on a new track above it, never pushing the video along', () => {
    const p = insertMedia(base(), ['m1'], 0).project;
    const r = insertTitle(p, 'plain', 100);
    ok(r.project);
    const c = findClip(r.project, r.clipId!)!;
    expect(c.track.id).not.toBe('v1');
    expect(c.clip.at).toBe(100);
    expect(findClip(r.project, 'c1')!.clip.at).toBe(0);
    expect(titleTrack(r.project)!.id).toBe(c.track.id);
    // Where the highest track is free, no new track.
    const r2 = insertTitle(r.project, 'heading', 400);
    expect(findClip(r2.project, r2.clipId!)!.track.id).toBe(c.track.id);
    expect(r2.project.tracks.length).toBe(r.project.tracks.length);
  });
});

describe('editing titles', () => {
  const one = () => {
    const r = insertTitle(newProject(), 'plain', 0);
    return { p: r.project, id: r.clipId! };
  };

  it('changes its text and look, keeping numbers in range; outline and box come and go', () => {
    const { p, id } = one();
    const a = setTitle(p, [id], { text: 'Hello Ω é 🎬\nSecond line', size: 5000, weight: 750, colour: '#FF8800' });
    const t = titleOf(a, id);
    expect(t.text).toBe('Hello Ω é 🎬\nSecond line');
    expect(t.size).toBe(1000);
    expect(t.weight).toBe(800);
    expect(t.colour).toBe('#FF8800');
    expect(setTitle(a, [id], { colour: 'red' })).toBe(a);
    const b = setTitle(a, [id], { outline: { colour: '#000000', width: 0 }, box: { colour: '#123456', opacity: 150 } });
    expect(titleOf(b, id).outline).toEqual({ colour: '#000000', width: 1 });
    expect(titleOf(b, id).box).toEqual({ colour: '#123456', opacity: 100 });
    const c = setTitle(b, [id], { outline: null, box: null });
    expect(titleOf(c, id).outline).toBeUndefined();
    expect(titleOf(c, id).box).toBeUndefined();
    expect(setTitle(c, [id], { text: titleOf(c, id).text })).toBe(c);
  });

  it('only titles change, never on a locked track', () => {
    let p = insertMedia(base(), ['m1'], 0).project;
    const r = insertTitle(p, 'plain', 400);
    p = r.project;
    expect(setTitle(p, ['c1'], { text: 'x' })).toBe(p);
    expect(setTitle(setTrackOptions(p, 'v1', { lock: true }), [r.clipId!], { text: 'x' })).not.toBe(p);
    const locked = setTrackOptions(p, findClip(p, r.clipId!)!.track.id, { lock: true });
    expect(setTitle(locked, [r.clipId!], { text: 'x' })).toBe(locked);
  });

  it('moves, stretches like a picture, splits, fades and crossfades like any clip', () => {
    const { p, id } = one();
    // Stretching: as long as there's room, at either end.
    const longer = ok(trimClip(p, id, 'end', 600));
    expect(clipEnd(findClip(longer, id)!.clip)).toBe(600);
    const moved = ok(moveClips(longer, [id], 100).project);
    expect(trimRange(moved, id, 'start')!.min).toBe(0);
    const earlier = ok(trimClip(moved, id, 'start', 0));
    expect(findClip(earlier, id)!.clip.at).toBe(0);
    // Splitting: both halves keep the title.
    const s = splitClips(earlier, [id], 300);
    ok(s.project);
    expect(titleOf(s.project, s.newIds[0])).toEqual(titleOf(earlier, id));
    // Fades and a crossfade into a second title.
    const faded = setFade(s.project, [id], 'in', 15);
    expect(findClip(faded, id)!.clip.fadeIn?.frames).toBe(15);
    const x = addTransition(faded, s.newIds[0]);
    ok(x.project);
    expect(x.frames).toBe(30);
  });
});

describe('project format 7', () => {
  it('titles survive saving and reopening exactly, Ω, accents and emoji included', () => {
    const r = insertTitle(newProject(), 'lower-third', 0);
    const p = setTitle(r.project, [r.clipId!], { text: 'Zoë Ωmega — café 🎬🐘\nRégisseuse', outline: { colour: '#102030', width: 3 } });
    const text = serializeProject(p);
    expect(JSON.parse(text).version).toBe(PROJECT_VERSION);
    expect(PROJECT_VERSION).toBeGreaterThanOrEqual(7);
    const back = parseProject(text);
    expect(back.ok).toBe(true);
    if (back.ok) {
      expect(back.project.tracks).toEqual(p.tracks);
      expect(back.project.tracks[0].clips[0].title!.text).toBe('Zoë Ωmega — café 🎬🐘\nRégisseuse');
    }
  });

  it('a version 6 project opens unchanged', () => {
    const p = insertMedia(base(), ['m1'], 0).project;
    const r = parseProject(JSON.stringify({ ...p, version: 6 }));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.project.tracks).toEqual(p.tracks);
  });

  it('a title on a sound track, a clip with both or neither, or a title with a crop, is damaged', () => {
    const t: Title = newTitle('plain', 1920, 1080);
    const p = insertMedia(base(), ['m1'], 0).project;
    const onSound = structuredClone(p);
    onSound.tracks[1].clips.push({ id: 'c9', title: t, in: 0, out: 30, at: 400 });
    expect(parseProject(JSON.stringify(onSound)).ok).toBe(false);
    const both = structuredClone(p);
    both.tracks[0].clips.push({ id: 'c9', media: 'm1', title: t, in: 0, out: 30, at: 400 });
    expect(parseProject(JSON.stringify(both)).ok).toBe(false);
    const neither = structuredClone(p);
    neither.tracks[0].clips.push({ id: 'c9', in: 0, out: 30, at: 400 });
    expect(parseProject(JSON.stringify(neither)).ok).toBe(false);
    const cropped = structuredClone(p);
    cropped.tracks[0].clips.push({ id: 'c9', title: t, in: 0, out: 30, at: 400, crop: { left: 1, top: 0, right: 0, bottom: 0 } });
    expect(parseProject(JSON.stringify(cropped)).ok).toBe(false);
    const fine = structuredClone(p);
    fine.tracks[0].clips.push({ id: 'c9', title: t, in: 0, out: 30, at: 400, opacity: 50 });
    expect(parseProject(JSON.stringify(fine)).ok).toBe(true);
  });
});
