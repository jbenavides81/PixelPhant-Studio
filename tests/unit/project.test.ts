import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { uniquePath, writeSafely } from '../../src/main/fileWrite';
import {
  frameRateText,
  newProject,
  parseProject,
  presetOf,
  PROJECT_PRESETS,
  projectName,
  serializeProject,
  type Project,
} from '../../src/shared/project';
import { PROJECT_VERSION as CURRENT_VERSION } from '../../src/shared/project';

/** A project with one clip on each track, linked, as stop 1c will make. */
function sample(): Project {
  const p = newProject();
  p.media.push({
    id: 'm1',
    kind: 'video',
    duration: 10,
    path:'D:\\Footage\\clip.mp4',
    relativePath: '..\\Footage\\clip.mp4',
    size: 1234,
    modified: '2026-11-20T18:04:00Z',
    fingerprint: 'abc',
    video: { codec: 'avc1.640028', width: 1920, height: 1080, frameRate: { num: 30000, den: 1001 } },
    audio: { codec: 'mp4a.40.2', channels: 2, sampleRate: 48000 },
  });
  p.tracks[0].clips.push({ id: 'c1', media: 'm1', in: 30, out: 90, at: 0, linkedTo: 'c2' });
  p.tracks[1].clips.push({ id: 'c2', media: 'm1', in: 30, out: 90, at: 0, linkedTo: 'c1' });
  return p;
}

describe('the project format', () => {
  it('a new project is 1080p30, with one video and one audio track, and nothing in it', () => {
    const p = newProject();
    expect(p.settings).toEqual({ width: 1920, height: 1080, frameRate: { num: 30, den: 1 }, sampleRate: 48000 });
    expect(p.tracks.map((t) => t.kind)).toEqual(['video', 'audio']);
    expect(p.media).toEqual([]);
  });

  it('saving and opening again gives an identical project, and identical text', () => {
    const text = serializeProject(sample());
    const parsed = parseProject(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.project).toEqual(sample());
    expect(serializeProject(parsed.project)).toBe(text);
  });

  it('29.97 is kept exactly, as 30000/1001', () => {
    const parsed = parseProject(serializeProject(sample()));
    expect(parsed.ok && parsed.project.media[0].video?.frameRate).toEqual({ num: 30000, den: 1001 });
    expect(frameRateText({ num: 30000, den: 1001 })).toBe('29.97');
    expect(frameRateText({ num: 24000, den: 1001 })).toBe('23.976');
    expect(frameRateText({ num: 30, den: 1 })).toBe('30');
  });

  it('every preset makes a valid project and is recognised again', () => {
    for (const preset of PROJECT_PRESETS) {
      const p = newProject(preset);
      expect(parseProject(serializeProject(p)).ok, preset.id).toBe(true);
      expect(presetOf(p.settings)?.id).toBe(preset.id);
    }
  });

  const bad = (mutate: (p: Record<string, unknown>) => void) => {
    const p = JSON.parse(serializeProject(sample()));
    mutate(p);
    return parseProject(JSON.stringify(p));
  };

  it('refuses files that are not projects, with a plain message', () => {
    for (const text of ['', 'hello', '{"format":"something-else"}', '[1,2,3]', 'null']) {
      const r = parseProject(text);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.problem).toMatch(/isn't a PixelPhantΩ Studio project/);
    }
  });

  it('a project from a newer version says to install the newer version', () => {
    const r = bad((p) => (p.version = CURRENT_VERSION + 1));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.problem).toMatch(/newer version/);
  });

  it('refuses damaged projects without guessing', () => {
    const cases: [string, (p: Record<string, unknown>) => void][] = [
      ['a clip that ends before it starts', (p) => ((p.tracks as { clips: { out: number }[] }[])[0].clips[0].out = 10)],
      ['a fractional frame', (p) => ((p.tracks as { clips: { at: number }[] }[])[0].clips[0].at = 1.5)],
      ['a clip using missing media', (p) => ((p.tracks as { clips: { media: string }[] }[])[0].clips[0].media = 'm9')],
      ['a link to a missing clip', (p) => ((p.tracks as { clips: { linkedTo: string }[] }[])[0].clips[0].linkedTo = 'c9')],
      ['media listed twice', (p) => (p.media as unknown[]).push((p.media as unknown[])[0])],
      ['an unknown field', (p) => (p.surprise = true)],
      ['an odd width', (p) => ((p.settings as { width: number }).width = 1921)],
      ['a zero frame rate', (p) => ((p.settings as { frameRate: { num: number } }).frameRate.num = 0)],
      ['a missing track list', (p) => delete p.tracks],
    ];
    for (const [what, mutate] of cases) {
      const r = bad(mutate);
      expect(r.ok, what).toBe(false);
      if (!r.ok) {
        expect(r.problem, what).toMatch(/damaged/);
        expect(r.detail.length, what).toBeGreaterThan(0);
      }
    }
  });

  it('names a project after its file', () => {
    expect(projectName(null)).toBe('Untitled project');
    expect(projectName('C:\\Films\\Holiday cut.pphant')).toBe('Holiday cut');
    expect(projectName('C:\\Films\\Ω test.PPHANT')).toBe('Ω test');
  });
});

describe('saving safely', () => {
  it('writes the whole file, and a failed save leaves the previous file exactly as it was', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'pixelphant-unit-'));
    const target = path.join(dir, 'Project Ω.pphant');
    writeSafely(target, new TextEncoder().encode('first'));
    expect(readFileSync(target, 'utf8')).toBe('first');
    writeSafely(target, new TextEncoder().encode('second'));
    expect(readFileSync(target, 'utf8')).toBe('second');

    // A read-only target makes the final step fail, as a crash or a locked file would.
    chmodSync(target, 0o444);
    try {
      expect(() => writeSafely(target, new TextEncoder().encode('third, never finished'))).toThrow();
      expect(readFileSync(target, 'utf8')).toBe('second');
      expect(readdirSync(dir)).toEqual(['Project Ω.pphant']);
    } finally {
      chmodSync(target, 0o666);
    }
  });

  it('a name already taken gets " 2", " 3"…', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'pixelphant-unit-'));
    writeFileSync(path.join(dir, 'Cut.mp4'), '');
    writeFileSync(path.join(dir, 'Cut 2.mp4'), '');
    expect(uniquePath(dir, 'Cut.mp4')).toBe(path.join(dir, 'Cut 3.mp4'));
    expect(existsSync(uniquePath(dir, 'New.mp4'))).toBe(false);
  });
});

describe('media helpers', async () => {
  const { frameRateFraction, timecode, durationText, kindOf, sizeText } = await import('../../src/shared/media');
  const { nextMediaId, resolveRelative, folderOf, stateOf } = await import('../../src/shared/projectMedia');

  it('tells 30 from 29.97, and 60 from 59.94', () => {
    expect(frameRateFraction(30)).toEqual({ num: 30, den: 1 });
    expect(frameRateFraction(30000 / 1001)).toEqual({ num: 30000, den: 1001 });
    expect(frameRateFraction(29.9701)).toEqual({ num: 30000, den: 1001 });
    expect(frameRateFraction(60)).toEqual({ num: 60, den: 1 });
    expect(frameRateFraction(59.94)).toEqual({ num: 60000, den: 1001 });
    expect(frameRateFraction(23.976)).toEqual({ num: 24000, den: 1001 });
    expect(frameRateFraction(12.5)).toEqual({ num: 12500, den: 1000 });
  });

  it('timecode counts frames, and 29.97 runs 00 to 29', () => {
    expect(timecode(0, 30)).toBe('00:00:00:00');
    expect(timecode(1 + 5 / 30, 30)).toBe('00:00:01:05');
    expect(timecode(3661.5, 25)).toBe('01:01:01:12');
    expect(timecode(29 * (1001 / 30000), 30000 / 1001)).toBe('00:00:00:29');
    expect(durationText(10)).toBe('0:10');
    expect(durationText(3725)).toBe('1:02:05');
  });

  it('knows media files by their extension', () => {
    expect(kindOf('C:\\a\\Clip.MP4')).toBe('video');
    expect(kindOf('song.flac')).toBe('audio');
    expect(kindOf('still.JPEG')).toBe('image');
    expect(kindOf('notes.txt')).toBeNull();
    expect(kindOf('noextension')).toBeNull();
    expect(sizeText(1536)).toBe('1.5 KB');
  });

  it('gives new media the next free id', () => {
    const p = sample();
    expect(nextMediaId(p)).toBe('m2');
    expect(nextMediaId(newProject())).toBe('m1');
  });

  it('finds media next to a moved project', () => {
    expect(folderOf('D:\\Films\\Cut.pphant')).toBe('D:\\Films');
    expect(folderOf('D:\\Cut.pphant')).toBe('D:\\');
    expect(resolveRelative('E:\\Moved\\Films', '..\\Footage\\clip.mp4')).toBe('E:\\Moved\\Footage\\clip.mp4');
    expect(resolveRelative('E:\\', 'clip.mp4')).toBe('E:\\clip.mp4');
  });

  it('flags missing and changed files, never using them silently', () => {
    const item = sample().media[0];
    expect(stateOf(item, undefined)).toBe('offline');
    expect(stateOf(item, { path: item.path, exists: false, size: 0, modified: '' })).toBe('offline');
    expect(stateOf(item, { path: item.path, exists: true, size: item.size, modified: item.modified })).toBe('ready');
    expect(stateOf(item, { path: item.path, exists: true, size: item.size + 1, modified: item.modified })).toBe('changed');
    expect(stateOf(item, { path: item.path, exists: true, size: item.size, modified: '2027-01-01T00:00:00.000Z' })).toBe('changed');
  });
});
