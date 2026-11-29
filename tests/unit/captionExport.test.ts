import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ExportFiles } from '../../src/main/exportFiles';
import { cueLines, formatTime, readCaptions, writeCaptions, type CaptionFormat, type Cue } from '../../src/shared/captionFiles';
import { captionOn, exportableCaptionTracks, placeCues, trackCues } from '../../src/shared/captions';
import { captionFileFor, exportFileName, withCaptionExtension } from '../../src/shared/exportPlan';
import { newProject, type FrameRate, type Project } from '../../src/shared/project';
import { clipEnd, sorted, type Clip } from '../../src/shared/timeline';
import { addTrack, changeTrack, setTrackOptions } from '../../src/shared/tracks';
import { srtProblems, vttProblems } from '../captionRules';

// Stop 3e: exporting captions (docs/Plan_Phase3.md section 3.4). Caption tracks written as SRT and
// WebVTT files: checked against each format's rules, and read back with the same text and times as
// the timeline, to the frame, at every frame rate the app offers. And the caption file written next
// to an exported video, with the same safety as the video.

/** A project at `rate` with one caption track holding `clips` (start frame, length, text). */
function withCaptions(clips: [number, number, string][], rate: FrameRate = { num: 30, den: 1 }): { p: Project; track: string } {
  const base = newProject();
  const p0: Project = { ...base, settings: { ...base.settings, frameRate: rate } };
  const added = addTrack(p0, 'caption')!;
  const cs: Clip[] = clips.map(([at, length, text], i) => ({ id: `c${i + 1}`, caption: text, in: 0, out: length, at }));
  return { p: changeTrack(added.project, added.id, (t) => ({ ...t, clips: cs })), track: added.id };
}

const decode = (text: string) => new TextEncoder().encode(text);

describe('the rules the tests check against', () => {
  it('find the problems in broken files', () => {
    expect(srtProblems('1\r\n00:00:01,000 --> 00:00:02,000\r\nFine\r\n')).toEqual([]);
    expect(srtProblems('2\r\n00:00:02,000 --> 00:00:01,000\r\n')).toHaveLength(3);
    expect(srtProblems('1\r\n00:00:01.000 --> 00:00:02,000\r\nA\r\n')).toHaveLength(1);
    expect(vttProblems('WEBVTT\n\n00:01.000 --> 00:02.000\nFine &amp; <b>bold</b>\n')).toEqual([]);
    // A bad header, a cue ending before it starts, "-->", a bare "&" and an unknown tag.
    expect(vttProblems('WEBVT\n\n00:02.000 --> 00:01.000\nA & B <font> -->\n')).toHaveLength(5);
    expect(vttProblems('WEBVTT\n00:01.000 --> 00:02.000\nA\n')).toContain('there is no blank line after WEBVTT');
    expect(vttProblems('WEBVTT\n\n00:03.000 --> 00:04.000\nA\n\n00:01.000 --> 00:02.000\nB\n')).toHaveLength(1);
  });
});

// ---- writing ----

describe('writing caption files', () => {
  it('writes times to the thousandth of a second, in each format', () => {
    expect(formatTime(0, 'srt')).toBe('00:00:00,000');
    expect(formatTime(3723.456, 'srt')).toBe('01:02:03,456');
    expect(formatTime(3723.456, 'vtt')).toBe('01:02:03.456');
    expect(formatTime(59.9996, 'vtt')).toBe('00:01:00.000');
    expect(formatTime(100 * 3600 + 1, 'srt')).toBe('100:00:01,000');
    expect(formatTime(-1, 'srt')).toBe('00:00:00,000');
  });

  it('SRT: numbered captions, Windows line ends, UTF-8 with a byte order mark, bold and slanted kept', () => {
    const cues: Cue[] = [
      { start: 0.5, end: 2.2, text: 'PixelPhantΩ Studio 🎬\n<i>caption test</i>' },
      { start: 2.2, end: 4, text: '<b>Très</b> bien' },
    ];
    const file = writeCaptions(cues, 'srt');
    expect(file).toBe('\uFEFF1\r\n00:00:00,500 --> 00:00:02,200\r\nPixelPhantΩ Studio 🎬\r\n<i>caption test</i>\r\n\r\n2\r\n00:00:02,200 --> 00:00:04,000\r\n<b>Très</b> bien\r\n');
    expect(srtProblems(file)).toEqual([]);
    expect([...new TextEncoder().encode(file).slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  });

  it('WebVTT: the header, then each cue, with &, < and > written as escapes outside the marks', () => {
    const file = writeCaptions([{ start: 1, end: 3, text: 'Fish & chips <for> 2 -> 3 --> 4\n<b>bold</b> <i>slanted' }], 'vtt');
    expect(file).toBe('WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nFish &amp; chips &lt;for&gt; 2 -&gt; 3 --&gt; 4\n<b>bold</b> <i>slanted</i>\n');
    expect(vttProblems(file)).toEqual([]);
  });

  it('leaves out empty captions and empty lines, and tidies marks, so the file stays readable', () => {
    expect(cueLines('one\n\n  \n<b></b>\ntwo', 'srt')).toEqual(['one', 'two']);
    expect(cueLines('<b>open', 'srt')).toEqual(['<b>open</b>']);
    expect(cueLines('a\tb\r\nc', 'vtt')).toEqual(['a b', 'c']);
    const file = writeCaptions(
      [
        { start: 0, end: 1, text: '' },
        { start: 1, end: 2, text: ' <i> </i> ' },
        { start: 2, end: 2, text: 'no time' },
        { start: 3, end: 4, text: 'kept' },
      ],
      'srt',
    );
    expect(file).toBe('\uFEFF1\r\n00:00:03,000 --> 00:00:04,000\r\nkept\r\n');
    expect(writeCaptions([], 'vtt')).toBe('WEBVTT\n\n');
    expect(vttProblems(writeCaptions([], 'vtt'))).toEqual([]);
  });
});

describe('a caption track as a file', () => {
  it('its captions in order, in seconds from the start of the timeline, empty ones left out', () => {
    const { p, track } = withCaptions([
      [90, 30, 'second'],
      [15, 51, 'first'],
      [200, 10, '   '],
    ]);
    expect(trackCues(p, track)).toEqual([
      { start: 0.5, end: 2.2, text: 'first' },
      { start: 3, end: 4, text: 'second' },
    ]);
    expect(trackCues(p, 'nope')).toEqual([]);
  });

  // Every frame rate the app offers, and some it doesn't.
  const rates: FrameRate[] = [
    { num: 24000, den: 1001 },
    { num: 24, den: 1 },
    { num: 25, den: 1 },
    { num: 30000, den: 1001 },
    { num: 30, den: 1 },
    { num: 50, den: 1 },
    { num: 60000, den: 1001 },
    { num: 60, den: 1 },
    { num: 120, den: 1 },
  ];
  for (const format of ['srt', 'vtt'] as CaptionFormat[]) {
    for (const rate of rates) {
      it(`${format.toUpperCase()} at ${(rate.num / rate.den).toFixed(3)} frames a second: read back, the same text and times, to the frame`, () => {
        // Captions all through an hour, touching and apart, one frame long and long, with awkward text.
        const texts = ['PixelPhantΩ 🎬', 'Zoë & <b>Ωmega</b>', '<i>slanted</i>\nsecond line', 'a < b > c', 'café crème', 'x'];
        const clips: [number, number, string][] = [];
        let at = 0;
        for (let i = 0; i < 400; i++) {
          const length = 1 + ((i * 37) % 97);
          clips.push([at, length, texts[i % texts.length]]);
          at += length + (i % 3 === 0 ? 0 : (i * 13) % 211);
        }
        const { p, track } = withCaptions(clips, rate);
        const file = writeCaptions(trackCues(p, track), format);
        expect(format === 'srt' ? srtProblems(file) : vttProblems(file)).toEqual([]);
        const read = readCaptions(decode(file), format);
        expect(read.ok).toBe(true);
        if (!read.ok) return;
        expect(read.notes).toEqual([]);
        const back = placeCues(p, read.cues, 'back');
        const t = back.project.tracks.find((x) => x.id === back.trackId)!;
        expect(sorted(t.clips).map((c) => [c.at, clipEnd(c) - c.at, c.caption])).toEqual(clips);
      });
    }
  }
});

describe('which captions are burned in', () => {
  it('the chosen track only, even when it is hidden in the preview; empty captions draw nothing', () => {
    const { p: p1, track } = withCaptions([
      [0, 30, 'one'],
      [30, 30, ' '],
    ]);
    const hidden = setTrackOptions(p1, track, { hidden: true });
    expect(captionOn(hidden, track, 10)?.clip.caption).toBe('one');
    expect(captionOn(hidden, track, 40)).toBeNull();
    expect(captionOn(hidden, track, 60)).toBeNull();
    expect(captionOn(hidden, 'v1', 10)).toBeNull();
    expect(exportableCaptionTracks(hidden).map((t) => t.id)).toEqual([track]);
    const empty = withCaptions([[0, 30, '']]).p;
    expect(exportableCaptionTracks(empty)).toEqual([]);
  });
});

describe('caption file names', () => {
  it('next to the video, the same name; and the extension chosen', () => {
    expect(captionFileFor('C:\\Videos\\My film.mp4')).toBe('C:\\Videos\\My film.srt');
    expect(captionFileFor('C:\\Videos\\My film.final.WEBM')).toBe('C:\\Videos\\My film.final.srt');
    expect(withCaptionExtension('C:\\a\\film', 'vtt')).toBe('C:\\a\\film.vtt');
    expect(withCaptionExtension('C:\\a\\film.srt', 'vtt')).toBe('C:\\a\\film.vtt');
    expect(withCaptionExtension('C:\\a\\film.VTT', 'vtt')).toBe('C:\\a\\film.VTT');
    expect(exportFileName('My film: Ω.en', 'srt')).toBe('My film- Ω.en.srt');
  });
});

// ---- the caption file next to an exported video ----

describe('the caption file next to an export', () => {
  const folder = () => mkdtempSync(path.join(tmpdir(), 'pixelphant-captions-'));
  const SRT = writeCaptions([{ start: 1, end: 2, text: 'Ω' }], 'srt');

  it('is written as <name>.srt.partial, and put in place with the video', async () => {
    const dir = folder();
    const target = path.join(dir, 'Film Ω.mp4');
    const files = new ExportFiles(async () => true);
    files.approve(target, false);
    const begun = await files.begin(target, [], SRT);
    if (!begun.ok) throw new Error('not begun');
    files.write(begun.job, 0, new Uint8Array([1, 2]));
    expect(readdirSync(dir).sort()).toEqual(['Film Ω.mp4.partial', 'Film Ω.srt.partial']);
    const sidecar = path.join(dir, 'Film Ω.srt');
    expect(files.finish(begun.job)).toEqual({ ok: true, path: target, bytes: 2, captions: { ok: true, path: sidecar } });
    expect(readdirSync(dir).sort()).toEqual(['Film Ω.mp4', 'Film Ω.srt']);
    expect(readFileSync(sidecar, 'utf8')).toBe(SRT);
    expect(files.isFinished(sidecar)).toBe(true);
  });

  it('goes with the video when the export is cancelled, leaving nothing', async () => {
    const dir = folder();
    const target = path.join(dir, 'Film.webm');
    const files = new ExportFiles(async () => true);
    files.approve(target, false);
    const begun = await files.begin(target, [], SRT);
    if (!begun.ok) throw new Error('not begun');
    files.cancel(begun.job);
    expect(readdirSync(dir)).toEqual([]);
  });

  it("asks before replacing a caption file that's there, even when the Save dialog asked about the video", async () => {
    const dir = folder();
    const target = path.join(dir, 'Film.mp4');
    const sidecar = path.join(dir, 'Film.srt');
    writeFileSync(sidecar, 'the owner’s captions');
    const asked: string[] = [];
    let answer = false;
    const files = new ExportFiles(async (t) => {
      asked.push(t);
      return answer;
    });
    files.approve(target, true);
    expect(await files.begin(target, [], SRT)).toEqual({ ok: false, reason: 'cancelled' });
    expect(asked).toEqual([sidecar]);
    expect(readdirSync(dir)).toEqual(['Film.srt']);
    expect(readFileSync(sidecar, 'utf8')).toBe('the owner’s captions');
    // Without captions, nothing is asked about it.
    asked.length = 0;
    const plain = await files.begin(target, []);
    if (!plain.ok) throw new Error('not begun');
    files.cancel(plain.job);
    expect(asked).toEqual([]);
    answer = true;
    const begun = await files.begin(target, [], SRT);
    if (!begun.ok) throw new Error('not begun');
    files.write(begun.job, 0, new Uint8Array([9]));
    files.finish(begun.job);
    expect(readFileSync(sidecar, 'utf8')).toBe(SRT);
  });

  it('never replaces a file the project uses, or a folder; and refuses captions that are too big', async () => {
    const dir = folder();
    const target = path.join(dir, 'Film.mp4');
    const files = new ExportFiles(async () => true);
    files.approve(target, false);
    const used = await files.begin(target, [path.join(dir, 'FILM.SRT')], SRT);
    expect(used.ok).toBe(false);
    const big = await files.begin(target, [], 'x'.repeat(10 * 1024 * 1024 + 1));
    expect(big.ok).toBe(false);
    const notText = await files.begin(target, [], 42);
    expect(notText.ok).toBe(false);
    expect(readdirSync(dir)).toEqual([]);
    const sidecar = path.join(dir, 'Film.srt');
    // A folder with the caption file's name.
    mkdirSync(sidecar);
    const folderThere = await files.begin(target, [], SRT);
    expect(folderThere.ok).toBe(false);
    expect(existsSync(`${target}.partial`)).toBe(false);
  });
});
