import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ExportFiles } from '../../src/main/exportFiles';
import {
  bitrateFor,
  durationText,
  exportFileName,
  exportSettings,
  frameTime,
  outputFrames,
  outputSamples,
  timeLeftText,
  timelineFrameFor,
  withMp4,
  withExtension,
  presetsFor,
  extensionOf,
  timeLeftSeconds,
  EXPORT_FORMATS,
} from '../../src/shared/exportPlan';
import { newProject, PROJECT_PRESETS, type Project } from '../../src/shared/project';

const preset = (id: string) => PROJECT_PRESETS.find((p) => p.id === id)!;

/** A project whose timeline is `frames` long. */
function projectOf(frames: number, presetId = '1080p30'): Project {
  const p = newProject(preset(presetId));
  return { ...p, tracks: p.tracks.map((t) => (t.kind === 'video' ? { ...t, clips: [{ id: 'c1', media: 'm1', in: 0, out: frames, at: 0 }] } : t)) };
}

describe('export presets', () => {
  it('Same as the project uses its size and frame rate, with H.264', () => {
    const s = exportSettings(projectOf(300, '1080p2997'), 'match');
    expect([s.width, s.height, s.frameRate, s.codec]).toEqual([1920, 1080, { num: 30000, den: 1001 }, 'avc']);
    expect(s.audioBitrate).toBe(192_000);
    expect(s.sampleRate).toBe(48_000);
  });

  it('the fixed presets have the sizes and bitrates of the Phase 0 plan', () => {
    const p = projectOf(300);
    expect(exportSettings(p, '1080p30')).toMatchObject({ width: 1920, height: 1080, frameRate: { num: 30, den: 1 }, codec: 'avc', videoBitrate: 16_000_000 });
    expect(exportSettings(p, '1080p60')).toMatchObject({ frameRate: { num: 60, den: 1 }, videoBitrate: 24_000_000 });
    expect(exportSettings(p, '4k30')).toMatchObject({ width: 3840, height: 2160, codec: 'avc', videoBitrate: 45_000_000 });
    expect(exportSettings(p, '4k30-hevc')).toMatchObject({ width: 3840, height: 2160, codec: 'hevc', videoBitrate: 30_000_000 });
  });

  it('a bitrate for any size: 16 Mbit/s at 1080p30, 45 at 4K30, within limits', () => {
    expect(bitrateFor(1920, 1080, { num: 30, den: 1 })).toBe(16_000_000);
    expect(bitrateFor(3840, 2160, { num: 30, den: 1 })).toBe(45_300_000);
    expect(bitrateFor(320, 240, { num: 24, den: 1 })).toBe(2_000_000);
    expect(bitrateFor(7680, 4320, { num: 60, den: 1 })).toBe(100_000_000);
  });

  it('an odd project size is made even for H.264', () => {
    const p = projectOf(10);
    const s = exportSettings({ ...p, settings: { ...p.settings, width: 1281, height: 721 } }, 'match');
    expect([s.width, s.height]).toEqual([1280, 720]);
  });
});

describe('WebM (stop 2h)', () => {
  const p = () => newProject(PROJECT_PRESETS[0]);

  it('three kinds of file, MP4 first; WebM with VP9 or AV1 video and Opus sound', () => {
    expect(EXPORT_FORMATS.map((f) => f.id)).toEqual(['mp4', 'webm-vp9', 'webm-av1']);
    const mp4 = exportSettings(p(), '1080p30');
    expect([mp4.container, mp4.codec, mp4.audioCodec, mp4.videoBitrate]).toEqual(['mp4', 'avc', 'aac', 16_000_000]);
    const vp9 = exportSettings(p(), '1080p30', 'webm-vp9');
    expect([vp9.container, vp9.codec, vp9.audioCodec, vp9.videoBitrate, vp9.audioBitrate, vp9.sampleRate]).toEqual(['webm', 'vp9', 'opus', 11_200_000, 160_000, 48_000]);
    const av1 = exportSettings(p(), 'match', 'webm-av1');
    expect([av1.codec, av1.width, av1.height, av1.videoBitrate]).toEqual(['av1', 1920, 1080, 8_000_000]);
  });

  it('the same sizes as MP4; HEVC only in MP4 (in WebM, 4K is the same size)', () => {
    expect(presetsFor('mp4')).toEqual(['match', '1080p30', '1080p60', '4k30', '4k30-hevc']);
    expect(presetsFor('webm-vp9')).toEqual(['match', '1080p30', '1080p60', '4k30']);
    const s = exportSettings(p(), '4k30-hevc', 'webm-av1');
    expect([s.preset, s.codec, s.width]).toEqual(['4k30', 'av1', 3840]);
  });

  it('file names end in .webm, and a chosen name gets the right extension', () => {
    expect(exportFileName('Holiday', 'webm')).toBe('Holiday.webm');
    expect(extensionOf('webm-vp9')).toBe('webm');
    expect(extensionOf('mp4')).toBe('mp4');
    expect(withExtension('D:/Videos/Holiday', 'webm')).toBe('D:/Videos/Holiday.webm');
    expect(withExtension('D:/Videos/Holiday.mp4', 'webm')).toBe('D:/Videos/Holiday.webm');
    expect(withExtension('D:/Videos/Holiday.WEBM', 'webm')).toBe('D:/Videos/Holiday.WEBM');
    expect(withExtension('D:/Videos/Holiday.webm', 'mp4')).toBe('D:/Videos/Holiday.mp4');
    expect(withExtension('D:/Videos/x.mp4.txt', 'mp4')).toBe('D:/Videos/x.mp4.txt.mp4');
  });

  it('the time left, in seconds, from the speed so far', () => {
    expect(timeLeftSeconds(5, 100, 5000)).toBeNull();
    expect(timeLeftSeconds(50, 100, 10_000)).toBe(10);
    expect(timeLeftSeconds(100, 100, 10_000)).toBeNull();
  });
});

describe('frames and timing', () => {
  it('as many frames as the timeline, at the same rate', () => {
    const p = projectOf(510);
    expect(outputFrames(p, p.settings.frameRate)).toBe(510);
    expect([0, 1, 509].map((n) => timelineFrameFor(n, p, p.settings.frameRate))).toEqual([0, 1, 509]);
  });

  it('at twice the rate, each timeline frame shows twice', () => {
    const p = projectOf(300);
    const r = { num: 60, den: 1 };
    expect(outputFrames(p, r)).toBe(600);
    expect([0, 1, 2, 3, 599].map((n) => timelineFrameFor(n, p, r))).toEqual([0, 0, 1, 1, 299]);
  });

  it('at half the rate, every other timeline frame shows', () => {
    const p = projectOf(301, '1080p60');
    const r = { num: 30, den: 1 };
    expect(outputFrames(p, r)).toBe(151);
    expect([0, 1, 150].map((n) => timelineFrameFor(n, p, r))).toEqual([0, 2, 300]);
  });

  it('29.97 and 30 frames a second: the length stays the same in seconds, rounded up to a whole frame', () => {
    const p = projectOf(300, '1080p2997');
    // 300 frames at 29.97 is 10.01 s: 300.3 frames at 30, so 301.
    expect(outputFrames(p, { num: 30, den: 1 })).toBe(301);
    expect(timelineFrameFor(300, p, { num: 30, den: 1 })).toBe(299);
  });

  it('frame times are exact for 29.97', () => {
    const r = { num: 30000, den: 1001 };
    expect(frameTime(30000, r)).toBe(1001);
    expect(outputSamples(30000, r)).toBe(1001 * 48000);
    expect(outputSamples(510, { num: 30, den: 1 })).toBe(17 * 48000);
  });

  it('an empty timeline has no frames', () => {
    expect(outputFrames(newProject(), { num: 30, den: 1 })).toBe(0);
  });
});

describe('file names', () => {
  it("keeps spaces, Ω and a shell's special characters; replaces what Windows doesn't allow", () => {
    expect(exportFileName('Summer trip Ω & co; (final) $HOME %TEMP% `x`')).toBe('Summer trip Ω & co; (final) $HOME %TEMP% `x`.mp4');
    expect(exportFileName('a<b>c:d"e/f\\g|h?i*j')).toBe('a-b-c-d-e-f-g-h-i-j.mp4');
    expect(exportFileName('Trailing dots... ')).toBe('Trailing dots.mp4');
    expect(exportFileName('CON')).toBe('CON video.mp4');
    expect(exportFileName('   ')).toBe('Untitled project.mp4');
  });

  it('adds .mp4 when a chosen name has none', () => {
    expect(withMp4('C:\\Videos\\Clip')).toBe('C:\\Videos\\Clip.mp4');
    expect(withMp4('C:\\Videos\\Clip.MP4')).toBe('C:\\Videos\\Clip.MP4');
  });
});

describe('time left', () => {
  it('waits until there is enough to tell', () => {
    expect(timeLeftText(5, 1000, 5000)).toBeNull();
    expect(timeLeftText(100, 1000, 1000)).toBeNull();
    expect(timeLeftText(1000, 1000, 9000)).toBeNull();
  });

  it('says it in plain words', () => {
    expect(timeLeftText(500, 1000, 4000)).toBe('A few seconds left');
    expect(timeLeftText(100, 1000, 3000)).toBe('About 30 seconds left');
    expect(timeLeftText(100, 1000, 6000)).toBe('About a minute left');
    expect(timeLeftText(100, 1000, 20_000)).toBe('About 3 minutes left');
    expect(timeLeftText(10, 10_000, 4000)).toBe('About 1 hour 7 minutes left');
    expect(durationText(45_000)).toBe('45 s');
    expect(durationText(72_000)).toBe('1 min 12 s');
  });
});

describe('writing the file (main process)', () => {
  const folder = () => mkdtempSync(path.join(tmpdir(), 'pixelphant-export-'));

  it('writes to <name>.mp4.partial, and puts it in place only when finished', async () => {
    const dir = folder();
    const target = path.join(dir, 'Clip Ω.mp4');
    const files = new ExportFiles(async () => true);
    files.approve(target, false);
    const begun = await files.begin(target, []);
    expect(begun.ok).toBe(true);
    if (!begun.ok) return;
    files.write(begun.job, 4, new Uint8Array([5, 6]));
    files.write(begun.job, 0, new Uint8Array([1, 2, 3, 4]));
    expect(readdirSync(dir)).toEqual(['Clip Ω.mp4.partial']);
    expect(files.running).toBe(1);
    expect(files.finish(begun.job)).toEqual({ ok: true, path: target, bytes: 6 });
    expect(readdirSync(dir)).toEqual(['Clip Ω.mp4']);
    expect([...readFileSync(target)]).toEqual([1, 2, 3, 4, 5, 6]);
    expect(files.isFinished(target)).toBe(true);
    expect(files.running).toBe(0);
  });

  it('Cancel deletes the partial file and leaves nothing', async () => {
    const dir = folder();
    const target = path.join(dir, 'Clip.mp4');
    const files = new ExportFiles(async () => true);
    files.approve(target, false);
    const begun = await files.begin(target, []);
    if (!begun.ok) throw new Error('not begun');
    files.write(begun.job, 0, new Uint8Array(1000));
    files.cancel(begun.job);
    expect(readdirSync(dir)).toEqual([]);
    expect(() => files.write(begun.job, 0, new Uint8Array(1))).toThrow();
  });

  it('asks before replacing a file, unless the Save dialog already asked', async () => {
    const dir = folder();
    const target = path.join(dir, 'Clip.mp4');
    writeFileSync(target, 'the owner’s file');
    const asked: string[] = [];
    let answer = false;
    const files = new ExportFiles(async (t) => {
      asked.push(t);
      return answer;
    });
    files.approve(target, false);
    expect(await files.begin(target, [])).toEqual({ ok: false, reason: 'cancelled' });
    expect(asked).toEqual([target]);
    expect(readFileSync(target, 'utf8')).toBe('the owner’s file');
    expect(existsSync(`${target}.partial`)).toBe(false);
    answer = true;
    const begun = await files.begin(target, []);
    expect(begun.ok).toBe(true);
    if (begun.ok) files.cancel(begun.job);
    // Chosen in the Save dialog, which asked already.
    files.approve(target, true);
    asked.length = 0;
    const again = await files.begin(target, []);
    expect(asked).toEqual([]);
    if (again.ok) files.cancel(again.job);
    expect(readFileSync(target, 'utf8')).toBe('the owner’s file');
  });

  it("never writes a path that wasn't chosen, a file the project uses, or anything but .mp4", async () => {
    const dir = folder();
    const files = new ExportFiles(async () => true);
    const other = path.join(dir, 'other.mp4');
    expect((await files.begin(other, [])).ok).toBe(false);
    const source = path.join(dir, 'Source.MP4');
    writeFileSync(source, 'footage');
    files.approve(source, true);
    expect(await files.begin(source, [path.join(dir, 'source.mp4')])).toEqual({
      ok: false,
      reason: 'failed',
      message: "The project uses that file, so it can't be replaced. Choose another name.",
    });
    // A WebM file can be written too (stop 2h).
    const webm = path.join(dir, 'clip.webm');
    files.approve(webm, true);
    const w = await files.begin(webm, []);
    expect(w.ok).toBe(true);
    if (w.ok) files.cancel(w.job);
    const text = path.join(dir, 'notes.txt');
    files.approve(text, true);
    expect((await files.begin(text, [])).ok).toBe(false);
    expect((await files.begin('relative.mp4', [])).ok).toBe(false);
    expect(readFileSync(source, 'utf8')).toBe('footage');
    expect(readdirSync(dir).sort()).toEqual(['Source.MP4']);
  });

  it('stopping everything (the window closing) deletes every partial file', async () => {
    const dir = folder();
    const files = new ExportFiles(async () => true);
    for (const n of ['a.mp4', 'b.mp4']) files.approve(path.join(dir, n), false);
    await files.begin(path.join(dir, 'a.mp4'), []);
    await files.begin(path.join(dir, 'b.mp4'), []);
    expect(readdirSync(dir).length).toBe(2);
    files.cancelAll();
    expect(readdirSync(dir)).toEqual([]);
    expect(files.running).toBe(0);
  });
});
