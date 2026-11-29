import { describe, expect, it } from 'vitest';
import { balanceMarks, cleanText, decodeCaptions, MAX_CAPTION_BYTES, parseTime, readCaptions } from '../../src/shared/captionFiles';
import {
  captionRuns,
  captionsAt,
  defaultCaptionStyle,
  insertCaption,
  languageFromFile,
  neighbourCaption,
  placeCues,
  readingProblems,
  setCaptionLanguage,
  setCaptionStyle,
  setCaptionText,
  trackNameFromFile,
  wrapRuns,
} from '../../src/shared/captions';
import { newProject, parseProject, PROJECT_PRESETS, serializeProject, type Project } from '../../src/shared/project';
import { clipEnd, deleteClips, findClip, moveClips, rippleDelete, splitClips, timelineProblems, trimClip } from '../../src/shared/timeline';
import { addTrack, removeTrack, setTrackOptions, trackName, tracksOf } from '../../src/shared/tracks';

const enc = (s: string) => new TextEncoder().encode(s);
const utf16le = (s: string, bom = true) => {
  const out = new Uint8Array((bom ? 2 : 0) + s.length * 2);
  let i = 0;
  if (bom) {
    out[i++] = 0xff;
    out[i++] = 0xfe;
  }
  for (const ch of s) {
    const c = ch.charCodeAt(0);
    out[i++] = c & 0xff;
    out[i++] = c >> 8;
  }
  return out;
};
const utf16be = (s: string) => {
  const le = utf16le(s, false);
  const out = new Uint8Array(2 + le.length);
  out[0] = 0xfe;
  out[1] = 0xff;
  for (let i = 0; i < le.length; i += 2) {
    out[2 + i] = le[i + 1];
    out[3 + i] = le[i];
  }
  return out;
};

const SRT = '1\r\n00:00:01,000 --> 00:00:02,500\r\nHello there.\r\n\r\n2\r\n00:00:03,000 --> 00:00:05,000\r\nA second line\r\nand a third.\r\n';

function srt(text: string) {
  const r = readCaptions(enc(text), 'srt');
  if (!r.ok) throw new Error(r.message);
  return r;
}

describe('reading SRT files', () => {
  it('reads the times and text of each caption', () => {
    const r = srt(SRT);
    expect(r.cues).toEqual([
      { start: 1, end: 2.5, text: 'Hello there.' },
      { start: 3, end: 5, text: 'A second line\nand a third.' },
    ]);
    expect(r.notes).toEqual([]);
    expect(r.encoding).toBe('utf-8');
  });

  it('reads files with the blank lines between captions missing', () => {
    const r = srt('1\n00:00:01,000 --> 00:00:02,000\nOne\n2\n00:00:02,000 --> 00:00:03,000\nTwo\n00:00:03,000 --> 00:00:04,000\nThree');
    expect(r.cues.map((c) => c.text)).toEqual(['One', 'Two', 'Three']);
    expect(r.cues.map((c) => c.start)).toEqual([1, 2, 3]);
  });

  it('reads a full stop as well as a comma, and fewer digits of milliseconds', () => {
    expect(srt('00:00:01.5 --> 00:00:02.25\nA').cues[0]).toMatchObject({ start: 1.5, end: 2.25 });
    expect(parseTime('01:02:03,456', false)).toBeCloseTo(3723.456, 6);
    expect(parseTime('02:03,456', false)).toBeNull();
    expect(parseTime('00:61:00,000', true)).toBeNull();
  });

  it('keeps emoji, Ω and accents', () => {
    expect(srt('1\n00:00:01,000 --> 00:00:02,000\nPixelPhantΩ 🎬 café\n').cues[0].text).toBe('PixelPhantΩ 🎬 café');
  });

  it('keeps bold and slanted text, and leaves out colours, fonts and position codes, with notes', () => {
    const r = srt('1\n00:00:01,000 --> 00:00:02,000\n{\\an8}<b>Loud</b> and <i>soft</i> <font color="#ff0000">red</font> <u>under</u> &amp; more\n');
    expect(r.cues[0].text).toBe('<b>Loud</b> and <i>soft</i> red under & more');
    expect(r.notes.join(' ')).toMatch(/Colours, fonts/);
    expect(r.notes.join(' ')).toMatch(/\{\\an8\}/);
  });

  it('leaves out positions after the times, with a note', () => {
    const r = srt('1\n00:00:01,000 --> 00:00:02,000 X1:100 X2:200 Y1:10 Y2:20\nPlaced\n');
    expect(r.cues[0].text).toBe('Placed');
    expect(r.notes.join(' ')).toMatch(/Positions after the times/);
  });

  it('a damaged time names its line', () => {
    const r = readCaptions(enc('1\n00:00:01,000 --> 00:00:02,000\nOne\n\n2\n00:00:0X,000 --> 00:00:03,000\nTwo\n'), 'srt');
    expect(r.ok).toBe(false);
    expect(!r.ok && r.message).toMatch(/^Line 6: the times/);
  });

  it("a file that isn't captions says so, naming the line", () => {
    const r = readCaptions(enc('Dear diary,\ntoday I went out.\n'), 'srt');
    expect(r.ok).toBe(false);
    expect(!r.ok && r.message).toMatch(/^Line 1 should be a caption's number or its times/);
  });

  it('empty, binary, huge and endless files give plain messages', () => {
    expect(readCaptions(new Uint8Array(0), 'srt')).toEqual({ ok: false, message: 'This caption file is empty.' });
    expect(readCaptions(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0x0d]), 'srt').ok).toBe(false);
    const big = readCaptions(new Uint8Array(MAX_CAPTION_BYTES + 1), 'srt');
    expect(!big.ok && big.message).toMatch(/too big/);
    const endless = readCaptions(enc(`1\n00:00:01,000 --> 00:00:02,000\n${'a'.repeat(30_000)}\n`), 'srt');
    expect(!endless.ok && endless.message).toMatch(/^Line 3 is far too long/);
    expect(readCaptions(enc('\n\n\n'), 'srt')).toEqual({ ok: false, message: 'There are no captions in this file.' });
  });

  it('a caption that ends before it starts, or has no text, is left out with a note', () => {
    const r = srt('1\n00:00:05,000 --> 00:00:04,000\nBackwards\n\n2\n00:00:06,000 --> 00:00:07,000\n<i></i>\n\n3\n00:00:08,000 --> 00:00:09,000\nKept\n');
    expect(r.cues.map((c) => c.text)).toEqual(['Kept']);
    expect(r.notes.join(' ')).toMatch(/ends before it starts \(line 2\)/);
    expect(r.notes.join(' ')).toMatch(/no text/);
  });
});

describe('text encodings', () => {
  const text = '1\n00:00:01,000 --> 00:00:02,000\nCafé Ω\n';
  it('reads UTF-8 with and without a byte order mark', () => {
    expect(decodeCaptions(new Uint8Array([0xef, 0xbb, 0xbf, ...enc(text)]))).toEqual({ text, encoding: 'utf-8' });
    expect(decodeCaptions(enc(text))).toEqual({ text, encoding: 'utf-8' });
  });
  it('reads UTF-16, both ways round, with or without a byte order mark', () => {
    expect(decodeCaptions(utf16le(text))).toEqual({ text, encoding: 'utf-16le' });
    expect(decodeCaptions(utf16le(text, false))).toEqual({ text, encoding: 'utf-16le' });
    expect(decodeCaptions(utf16be(text))).toEqual({ text, encoding: 'utf-16be' });
    expect(srt(text).cues[0].text).toBe('Café Ω');
    const r = readCaptions(utf16le(text), 'srt');
    expect(r.ok && r.cues[0].text).toBe('Café Ω');
  });
  it('reads the Western European encoding, with a note saying so', () => {
    // "Café à l'été" in windows-1252: é is 0xE9, à is 0xE0.
    const bytes = new Uint8Array([...enc('1\n00:00:01,000 --> 00:00:02,000\nCaf'), 0xe9, 0x20, 0xe0, ...enc(" l'"), 0xe9, ...enc('t'), 0xe9, 0x0a]);
    const r = readCaptions(bytes, 'srt');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.encoding).toBe('windows-1252');
    expect(r.cues[0].text).toBe("Café à l'été");
    expect(r.notes[0]).toMatch(/Western European/);
  });
});

describe('reading WebVTT files', () => {
  it('reads cues with and without names, short times, and leaves out notes, styles and settings', () => {
    const r = readCaptions(
      enc('WEBVTT - a film\nKind: captions\n\nNOTE made by hand\n\nSTYLE\n::cue { color: lime }\n\nintro\n00:01.000 --> 00:02.000 line:0 position:20%\n<v Sam>Hi</v> &lt;there&gt;\n\n00:00:03.000 --> 00:00:04.500\n<c.yellow>Two</c> <00:00:03.500>words\n'),
      'vtt',
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.cues).toEqual([
      { start: 1, end: 2, text: 'Hi <there>' },
      { start: 3, end: 4.5, text: 'Two words' },
    ]);
    expect(r.notes.join(' ')).toMatch(/Styles and regions/);
    expect(r.notes.join(' ')).toMatch(/Positions and line settings/);
  });

  it('needs WEBVTT on its first line', () => {
    const r = readCaptions(enc('00:01.000 --> 00:02.000\nHi\n'), 'vtt');
    expect(!r.ok && r.message).toMatch(/^Line 1 should start with WEBVTT/);
  });

  it('reads cues with the blank line before them missing, and names a damaged line', () => {
    const r = readCaptions(enc('WEBVTT\n\n00:01.000 --> 00:02.000\nOne\n00:02.000 --> 00:03.000\nTwo\n'), 'vtt');
    expect(r.ok && r.cues.map((c) => c.text)).toEqual(['One', 'Two']);
    const bad = readCaptions(enc('WEBVTT\n\n00:01.000 --> 00:02.000\nOne\n\n00:02.000 -> 00:03.000\nTwo\n'), 'vtt');
    expect(!bad.ok && bad.message).toMatch(/^Line 6: "00:02.000 -> 00:03.000" should be a caption's times/);
  });
});

describe('marks in caption text', () => {
  it('opens and closes bold and slanted marks on each line, in order', () => {
    expect(balanceMarks('<b>bold <i>both</b> slant')).toBe('<b>bold <i>both</i></b><i> slant</i>');
    expect(balanceMarks('<i>open')).toBe('<i>open</i>');
    expect(balanceMarks('stray</b> end')).toBe('stray end');
    expect(cleanText('<B>Up</B>\n<i>across\nlines</i>').text).toBe('<b>Up</b>\n<i>across</i>\nlines');
  });
  it('turns marks into runs for drawing', () => {
    expect(captionRuns('a <b>b <i>c</i></b>\nd')).toEqual([
      [
        { text: 'a ', bold: false, slant: false },
        { text: 'b ', bold: true, slant: false },
        { text: 'c', bold: true, slant: true },
      ],
      [{ text: 'd', bold: false, slant: false }],
    ]);
  });
  it('breaks a line too wide between words', () => {
    const lines = wrapRuns(captionRuns('one two three four'), 9, (r) => r.text.length);
    expect(lines.map((l) => l.map((r) => r.text).join(''))).toEqual(['one two', 'three', 'four']);
  });
});

// ---- the project ----

const P30 = () => newProject(PROJECT_PRESETS[0]);

/** A project with a video clip (c1, 0 to 300) and a caption track with captions at 30–90 and 120–180. */
function withCaptions(): Project {
  const p = P30();
  p.media.push({ id: 'm1', kind: 'video', path: 'C:\\v.mp4', relativePath: 'v.mp4', size: 1, modified: '', fingerprint: '', duration: 20, video: { codec: 'avc1', width: 1920, height: 1080, frameRate: { num: 30, den: 1 } } });
  p.tracks[0].clips.push({ id: 'c1', media: 'm1', in: 0, out: 300, at: 0 });
  p.tracks.push({
    id: 'cc1',
    kind: 'caption',
    clips: [
      { id: 'c2', caption: 'First', in: 0, out: 60, at: 30 },
      { id: 'c3', caption: 'Second', in: 0, out: 60, at: 120 },
    ],
  });
  return p;
}

describe('caption tracks in the project file (format 11)', () => {
  it('save and open again exactly', () => {
    let p = withCaptions();
    p = setCaptionStyle(p, 'cc1', { place: 'top', size: 40 });
    p = setCaptionLanguage(p, 'cc1', 'fr');
    const back = parseProject(serializeProject(p));
    expect(back.ok && back.project).toEqual(p);
    expect(JSON.parse(serializeProject(p)).version).toBe(11);
  });

  it('a format 10 project opens unchanged, with no caption tracks', () => {
    const p = P30();
    const text = JSON.stringify({ ...p, version: 10 });
    const back = parseProject(text);
    expect(back.ok).toBe(true);
    expect(back.ok && back.project.tracks).toEqual(p.tracks);
  });

  it('damaged caption tracks are refused', () => {
    const bad = (change: (p: Project) => void) => {
      const p = withCaptions();
      change(p);
      return parseProject(JSON.stringify(p)).ok;
    };
    expect(bad(() => {})).toBe(true);
    // A caption on a video track, and a video clip on a caption track.
    expect(bad((p) => p.tracks[0].clips.push({ id: 'c9', caption: 'x', in: 0, out: 10, at: 400 }))).toBe(false);
    expect(bad((p) => p.tracks[2].clips.push({ id: 'c9', media: 'm1', in: 0, out: 10, at: 400 }))).toBe(false);
    // Two captions overlapping, even as a "crossfade".
    expect(bad((p) => (p.tracks[2].clips[1].at = 80))).toBe(false);
    // A caption with a fade, a caption and a title at once, five caption tracks.
    expect(bad((p) => (p.tracks[2].clips[0].fadeIn = { frames: 5, shape: 'smooth' }))).toBe(false);
    expect(bad((p) => ((p.tracks[2].clips[0] as Record<string, unknown>).media = 'm1'))).toBe(false);
    expect(bad((p) => p.tracks.push(...[2, 3, 4, 5].map((n) => ({ id: `cc${n}`, kind: 'caption' as const, clips: [] }))))).toBe(false);
    // A sound setting on a caption track, a caption style on a video track.
    expect(bad((p) => (p.tracks[2].level = -3))).toBe(false);
    expect(bad((p) => (p.tracks[0].captionStyle = defaultCaptionStyle(1080)))).toBe(false);
    expect(bad((p) => (p.tracks[2].language = 'English'))).toBe(false);
  });
});

describe('caption tracks', () => {
  it('up to 4, named Captions 1 to 4, after the sound tracks', () => {
    let p = P30();
    for (let i = 0; i < 4; i++) p = addTrack(p, 'caption')!.project;
    expect(addTrack(p, 'caption')).toBeNull();
    expect(tracksOf(p, 'caption').map((t) => trackName(p, t))).toEqual(['Captions 1', 'Captions 2', 'Captions 3', 'Captions 4']);
    // A sound track added later still goes before the caption tracks.
    p = addTrack(p, 'audio')!.project;
    expect(p.tracks.map((t) => t.kind)).toEqual(['video', 'audio', 'audio', 'caption', 'caption', 'caption', 'caption']);
    expect(parseProject(serializeProject(p)).ok).toBe(true);
  });

  it('the last caption track can be removed, and can be hidden', () => {
    const p = withCaptions();
    expect(tracksOf(removeTrack(p, 'cc1'), 'caption')).toEqual([]);
    expect(setTrackOptions(p, 'cc1', { hidden: true }).tracks[2].hidden).toBe(true);
    expect(captionsAt(setTrackOptions(p, 'cc1', { hidden: true }), 40)).toEqual([]);
    expect(captionsAt(p, 40).map((c) => c.clip.id)).toEqual(['c2']);
  });
});

describe('editing captions', () => {
  it('move, trim, split and delete like other clips, and stay in their track’s rules', () => {
    const p = withCaptions();
    // Moved later, into the next caption: it goes beside it, never over it.
    const moved = moveClips(p, ['c2'], 60).project;
    expect(timelineProblems(moved)).toEqual([]);
    // Ctrl (overlap) still never overlaps captions.
    const ctrl = moveClips(p, ['c2'], 60, 0, true).project;
    expect(timelineProblems(ctrl)).toEqual([]);
    expect(ctrl.tracks[2].clips.every((c, i, all) => i === 0 || c.at >= clipEnd(all[i - 1]))).toBe(true);
    // Trimmed longer at its end, as far as the next caption.
    const trimmed = trimClip(p, 'c2', 'end', 500);
    expect(findClip(trimmed, 'c2')!.clip).toMatchObject({ at: 30, out: 90 });
    // Split: both halves have the text.
    const split = splitClips(p, ['c2'], 60).project;
    expect(split.tracks[2].clips.map((c) => [c.at, c.out - c.in, c.caption])).toEqual([
      [30, 30, 'First'],
      [60, 30, 'First'],
      [120, 60, 'Second'],
    ]);
    expect(deleteClips(p, ['c2']).tracks[2].clips.map((c) => c.id)).toEqual(['c3']);
    // A caption can't be moved onto a picture track: only among caption tracks.
    const two = addTrack(p, 'caption')!.project;
    const down = moveClips(two, ['c2'], 0, 1).project;
    expect(findClip(down, 'c2')!.track.id).not.toBe('cc1');
    expect(findClip(down, 'c2')!.track.kind).toBe('caption');
    // Moved past the last caption track, tracks are added up to 4, never more.
    expect(moveClips(p, ['c2'], 0, 5).project.tracks.filter((t) => t.kind === 'caption').length).toBe(4);
    expect(parseProject(serializeProject(rippleDelete(p, ['c2']))).ok).toBe(true);
  });

  it('a new caption goes at the playhead, up to the next one, without moving anything', () => {
    const p = withCaptions();
    const r = insertCaption(p, 100);
    expect(findClip(r.project, r.clipId!)!.clip).toMatchObject({ at: 100, out: 20, caption: '' });
    // Inside a caption: straight after it.
    const inside = insertCaption(p, 40);
    expect(findClip(inside.project, inside.clipId!)!.clip.at).toBe(90);
    // Touching the next caption: after that one.
    const touching = insertCaption(p, 120 - 0);
    expect(findClip(touching.project, touching.clipId!)!.clip.at).toBe(180);
    // Two seconds long when there's room.
    expect(findClip(touching.project, touching.clipId!)!.clip.out).toBe(60);
    // Nothing else moved.
    for (const q of [r.project, inside.project, touching.project]) {
      expect(q.tracks[0]).toEqual(p.tracks[0]);
      expect(timelineProblems(q)).toEqual([]);
    }
  });

  it('a new caption adds caption track 1 if there is none, and never goes on a locked track', () => {
    const r = insertCaption(P30(), 15);
    expect(tracksOf(r.project, 'caption')).toHaveLength(1);
    expect(r.at).toBe(15);
    const locked = setTrackOptions(withCaptions(), 'cc1', { lock: true });
    expect(insertCaption(locked, 0).clipId).toBeNull();
    expect(setCaptionText(locked, 'c2', 'changed')).toBe(locked);
    expect(setCaptionStyle(locked, 'cc1', { size: 70 })).toBe(locked);
  });

  it('typed text is kept tidy, and the next caption is found', () => {
    const p = setCaptionText(withCaptions(), 'c2', 'One\r\ntwo\u0007');
    expect(findClip(p, 'c2')!.clip.caption).toBe('One\ntwo');
    expect(neighbourCaption(p, 'c2')?.id).toBe('c3');
    expect(neighbourCaption(p, 'c3')).toBeUndefined();
    expect(neighbourCaption(p, 'c3', true)?.id).toBe('c2');
  });

  it('style changes are kept in range', () => {
    const p = setCaptionStyle(withCaptions(), 'cc1', { size: 5000, weight: 950, colour: 'red', box: null, outline: { colour: '#123456', width: 0 } });
    expect(p.tracks[2].captionStyle).toEqual({ font: 'inter', weight: 900, size: 1000, colour: '#ffffff', outline: { colour: '#123456', width: 1 }, place: 'bottom' });
  });
});

describe('reading speed marks', () => {
  const at = (text: string, frames: number) => {
    const p = withCaptions();
    p.tracks[2].clips[0] = { id: 'c2', caption: text, in: 0, out: frames, at: 30 };
    return readingProblems(p, p.tracks[2].clips[0]);
  };
  it('mark a caption with more than 20 letters a second', () => {
    expect(at('Twenty letters here!', 30)).toEqual([]);
    expect(at('Twenty-one letters!!!', 30)[0]).toMatch(/21 letters a second/);
  });
  it('mark a line over 42 letters, and more than two lines', () => {
    expect(at('a'.repeat(42), 300)).toEqual([]);
    expect(at('a'.repeat(43), 300)[0]).toMatch(/43 letters/);
    expect(at('one\ntwo\nthree', 300)[0]).toMatch(/3 lines/);
  });
  it("don't count marks or line breaks", () => {
    expect(at('<b>Twenty letters</b>\nhere', 30)).toEqual([]);
  });
});

describe('importing captions onto the timeline', () => {
  it('times are rounded to the nearest frame', () => {
    const p = P30();
    const r = placeCues(p, [{ start: 1.016, end: 1.517, text: 'a' }, { start: 2.0, end: 2.4999, text: 'b' }], 'English');
    const cs = r.project.tracks.find((t) => t.id === r.trackId)!.clips;
    expect(cs.map((c) => [c.at, clipEnd(c)])).toEqual([
      [30, 46],
      [60, 75],
    ]);
    expect(trackName(r.project, r.project.tracks.find((t) => t.id === r.trackId)!)).toBe('English');
    // 29.97: 1 second is frame 29.97, so 30; 10 seconds is 299.7, so 300.
    const ntsc = placeCues(newProject(PROJECT_PRESETS[2]), [{ start: 1, end: 10, text: 'a' }], 'x');
    expect(ntsc.project.tracks.at(-1)!.clips[0]).toMatchObject({ at: 30, out: 270 });
  });

  it('overlapping captions are shortened, and ones starting together joined, with notes', () => {
    const r = placeCues(
      P30(),
      [
        { start: 1, end: 3, text: 'a' },
        { start: 2, end: 4, text: 'b' },
        { start: 5, end: 6, text: 'c' },
        { start: 5, end: 7, text: 'd' },
      ],
      'x',
    );
    const cs = r.project.tracks.at(-1)!.clips;
    expect(cs.map((c) => [c.at, clipEnd(c), c.caption])).toEqual([
      [30, 60, 'a'],
      [60, 120, 'b'],
      [150, 210, 'c\nd'],
    ]);
    expect(r.notes.join(' ')).toMatch(/shortened/);
    expect(r.notes.join(' ')).toMatch(/same moment/);
    expect(timelineProblems(r.project)).toEqual([]);
    expect(parseProject(serializeProject(r.project)).ok).toBe(true);
  });

  it('start at the playhead when asked, and leave the other tracks alone', () => {
    const p = withCaptions();
    const r = placeCues(p, [{ start: 0, end: 1, text: 'a' }], 'x', 90);
    expect(r.project.tracks.at(-1)!.clips[0]).toMatchObject({ at: 90, out: 30 });
    expect(r.project.tracks.slice(0, 3)).toEqual(p.tracks);
  });

  it('no more than 4 caption tracks', () => {
    let p = P30();
    for (let i = 0; i < 4; i++) p = placeCues(p, [{ start: 0, end: 1, text: 'a' }], 'x').project;
    expect(placeCues(p, [{ start: 0, end: 1, text: 'a' }], 'x').trackId).toBeNull();
  });

  it('a track name and language come from the file name', () => {
    expect(trackNameFromFile('My film.es.srt')).toBe('My film.es');
    expect(languageFromFile('My film.es.srt')).toBe('es');
    expect(languageFromFile('film_fr.vtt')).toBe('fr');
    expect(languageFromFile('film.vtt')).toBeUndefined();
    expect(languageFromFile('film.xx.srt')).toBeUndefined();
  });
});
