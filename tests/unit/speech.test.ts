import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CAPTION_LANGUAGES, MAX_LINE_LETTERS, placeCues, readingProblems } from '../../src/shared/captions';
import { newProject } from '../../src/shared/project';
import { captionLines, cleanWord, clockText, groupWords, loudSteps, MAX_CAPTION_SECONDS, soundEnd, soundStart, SPEECH_LANGUAGES, SPEECH_RATE, speechPieces, STEP, type Word } from '../../src/shared/speech';
// @ts-expect-error: a plain JavaScript build script, without types.
import { MODEL as MODEL_ANY, modelProblems as problemsAny } from '../../scripts/get-models.mjs';
import { SPEECH_MODEL_FILES } from '../../src/main/models';

interface ModelFile {
  name: string;
  bytes: number;
  sha256: string;
}
const MODEL = MODEL_ANY as { id: string; revision: string; files: ModelFile[] };
const modelProblems = problemsAny as () => ModelFile[];

// Stop 3f: captions from speech (docs/Plan_Phase3.md section 4). The plain parts: finding where
// there's sound, cutting it into pieces at pauses, and grouping heard words into captions that
// start and stop with the speech. The model itself is tested on spoken sentences in the whole-app
// tests (tests/e2e/speech.spec.ts).

/** Sound with speech-like noise from each [start, end] (seconds), silence between. */
function sound(seconds: number, loud: [number, number][], level = 0.2, hiss = 0): Float32Array {
  const a = new Float32Array(Math.round(seconds * SPEECH_RATE));
  let seed = 1;
  const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31) * 2 - 1;
  for (let i = 0; i < a.length; i++) a[i] = hiss * rand();
  for (const [s, e] of loud) for (let i = Math.round(s * SPEECH_RATE); i < Math.round(e * SPEECH_RATE); i++) a[i] += level * Math.sin(i * 0.3) * (0.6 + 0.4 * Math.abs(rand()));
  return a;
}

/** Words spread evenly from start to end. */
function words(text: string, start: number, end: number): Word[] {
  const ws = text.split(' ');
  const step = (end - start) / ws.length;
  return ws.map((t, i) => ({ text: ` ${t}`, start: start + i * step, end: start + (i + 1) * step }));
}

describe('where there is sound', () => {
  it('finds speech in silence, to the 10 ms step', () => {
    const loud = loudSteps(sound(5, [[1, 2], [3.5, 4.2]]));
    expect(loud.length).toBe(500);
    const on = [...loud].map((v, i) => (v ? i : -1)).filter((i) => i >= 0);
    expect(on[0]).toBe(100);
    expect(on.at(-1)).toBe(419);
    expect(loud[250]).toBe(0);
  });

  it('finds speech over steady background hiss, by its level above the background', () => {
    const loud = loudSteps(sound(5, [[1, 2]], 0.2, 0.01));
    expect(loud[50]).toBe(0);
    expect(loud[150]).toBe(1);
    expect(loud[300]).toBe(0);
  });

  it('calls nothing loud in silence or quiet hiss', () => {
    expect([...loudSteps(new Float32Array(SPEECH_RATE))].some(Boolean)).toBe(false);
    expect([...loudSteps(sound(2, [], 0, 0.002))].some(Boolean)).toBe(false);
  });

  it('moves a start to where the sound begins, and an end to where it stops', () => {
    const loud = loudSteps(sound(5, [[1, 2]]));
    expect(soundStart(loud, 1.12)).toBeCloseTo(1, 5);
    expect(soundStart(loud, 0.8)).toBeCloseTo(1, 5);
    // Nothing near: left as it is.
    expect(soundStart(loud, 3.5)).toBe(3.5);
    expect(soundEnd(loud, 1.1, 3.4)).toBeCloseTo(2, 5);
    expect(soundEnd(loud, 3, 4)).toBe(4);
    // The model said the speech ended a little early: it runs on to where the sound stops.
    expect(soundEnd(loud, 1.1, 1.87)).toBeCloseTo(2, 5);
    // But never past the next caption.
    expect(soundEnd(loud, 1.1, 1.87, 1.95)).toBeCloseTo(1.95, 5);
  });
});

describe('cutting the sound into pieces', () => {
  it('keeps short sound in one piece and leaves out silence', () => {
    const loud = loudSteps(sound(20, [[2, 6], [9, 14]]));
    expect(speechPieces(loud)).toEqual([{ start: 0, end: 20 }]);
    expect(speechPieces(loudSteps(new Float32Array(SPEECH_RATE * 40)))).toEqual([]);
  });

  it('cuts long sound at most every 28 seconds, in the middle of the longest pause, never in a word', () => {
    // Sentences 3 seconds long with 1-second pauses, and one 2-second pause at 20 seconds.
    const spans: [number, number][] = [];
    for (let t = 0.5; t < 115; t += 4) spans.push(t > 19 && t < 20 ? [t, t + 1.5] : [t, t + 3]);
    const loud = loudSteps(sound(120, spans));
    const pieces = speechPieces(loud);
    expect(pieces.length).toBeGreaterThan(4);
    for (const p of pieces) expect(p.end - p.start).toBeLessThanOrEqual(28 + 1e-9);
    for (let i = 1; i < pieces.length; i++) {
      expect(pieces[i].start).toBeCloseTo(pieces[i - 1].end, 9);
      // Each cut is in silence.
      expect(loud[Math.round(pieces[i].start / STEP)]).toBe(0);
    }
    expect(pieces.at(-1)!.end).toBeCloseTo(120, 5);
  });

  it('cuts sound with no pause at all every 28 seconds', () => {
    const pieces = speechPieces(loudSteps(sound(60, [[0, 60]])));
    expect(pieces.map((p) => Math.round(p.end))).toEqual([28, 56, 60]);
  });
});

describe('grouping words into captions', () => {
  it('ends a caption at the end of a sentence', () => {
    const cues = groupWords([...words('The morning light came slowly over the hills.', 1, 4), ...words('She opened the window.', 4.2, 6)]);
    expect(cues.map((c) => c.text)).toEqual(['The morning light came\nslowly over the hills.', 'She opened the window.']);
    expect(cues[0].start).toBe(1);
    expect(cues[1].end).toBe(6);
  });

  it('ends a caption at a pause, even mid-sentence', () => {
    const cues = groupWords([...words('So what I was', 1, 2), ...words('going to say is this', 2.8, 4)]);
    expect(cues.map((c) => c.text)).toEqual(['So what I was', 'going to say is this']);
  });

  it('keeps short sentences together when they follow straight on', () => {
    const cues = groupWords([...words('Yes.', 1, 1.3), ...words('Of course.', 1.35, 2)]);
    expect(cues.map((c) => c.text)).toEqual(['Yes. Of course.']);
  });

  it('puts at most two lines of 42 letters in a caption, broken evenly between words', () => {
    const long = 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty';
    const cues = groupWords(words(long, 0, 6));
    expect(cues.length).toBeGreaterThan(1);
    for (const c of cues) {
      const lines = c.text.split('\n');
      expect(lines.length).toBeLessThanOrEqual(2);
      for (const l of lines) expect([...l].length).toBeLessThanOrEqual(MAX_LINE_LETTERS);
    }
    expect(cues.map((c) => c.text.replace(/\n/g, ' ')).join(' ')).toBe(long);
    expect(captionLines(['a', 'b'])).toBe('a b');
    expect(captionLines(['x'.repeat(30), 'y'.repeat(30), 'z'.repeat(30)])).toBeNull();
  });

  it('prefers a line break after a comma', () => {
    expect(captionLines('We went down to the harbour, and the boats were all coming in'.split(' '))).toBe('We went down to the harbour,\nand the boats were all coming in');
  });

  it('keeps each caption to 7 seconds at most', () => {
    // Slow speech: a word a second, no pauses long enough to end a caption.
    const ws: Word[] = Array.from({ length: 20 }, (_, i) => ({ text: `w${i}`, start: i * 0.6, end: i * 0.6 + 0.5 }));
    for (const c of groupWords(ws)) expect(c.end - c.start).toBeLessThanOrEqual(MAX_CAPTION_SECONDS + 1e-9);
  });

  it('starts and ends captions where the speech starts and stops, not where the model guessed', () => {
    const loud = loudSteps(sound(10, [[1, 3.2], [5, 6.5]]));
    // The model's times: the start a little late, the last word running on into the pause, or
    // ending before the sound does.
    const heard = [...words('The morning light came slowly.', 1.1, 4.6), ...words('She opened the window.', 5.12, 6.38)];
    const cues = groupWords(heard, loud);
    expect(cues).toHaveLength(2);
    expect(cues[0].start).toBeCloseTo(1, 2);
    expect(cues[0].end).toBeCloseTo(3.2, 2);
    expect(cues[1].start).toBeCloseTo(5, 2);
    expect(cues[1].end).toBeCloseTo(6.5, 2);
  });

  it('makes a caption shorter than a second longer, up to the next one', () => {
    const cues = groupWords([{ text: 'Hi.', start: 1, end: 1.3 }, { text: 'Hello there, how are you?', start: 1.8, end: 3 }]);
    expect(cues[0]).toEqual({ start: 1, end: 1.8, text: 'Hi.' });
    expect(groupWords([{ text: 'Hi.', start: 1, end: 1.3 }])[0].end).toBe(2);
  });

  it('never overlaps captions, keeps them in order, and leaves out sounds in brackets', () => {
    const cues = groupWords([
      { text: ' [Music]', start: 0, end: 2 },
      { text: ' Later.', start: 5, end: 5.5 },
      { text: ' Earlier', start: 2, end: 3 },
      { text: ' (applause)', start: 3, end: 4 },
      { text: ' ', start: 4, end: 4.5 },
    ]);
    expect(cues.map((c) => c.text)).toEqual(['Earlier', 'Later.']);
    for (let i = 1; i < cues.length; i++) expect(cues[i].start).toBeGreaterThanOrEqual(cues[i - 1].end);
    expect(cleanWord('  ♪ la la ♪ ')).toBe('');
    expect(cleanWord(' café,')).toBe('café,');
    expect(groupWords([])).toEqual([]);
  });

  it('gives captions that fit the timeline: no reading speed problems for clear speech at a normal pace', () => {
    const heard = [
      ...words('The morning light came slowly over the hills behind the old farm.', 1, 4.6),
      ...words('She opened the window and listened to the birds in the garden.', 5.4, 8.9),
    ];
    const p = newProject();
    const r = placeCues(p, groupWords(heard), 'From speech');
    const track = r.project.tracks.find((t) => t.id === r.trackId)!;
    expect(track.clips).toHaveLength(2);
    expect(track.clips[0].at).toBe(30);
    for (const c of track.clips) expect(readingProblems(r.project, c)).toEqual([]);
  });
});

describe('the speech model', () => {
  it('is offered in every caption language the model hears', () => {
    for (const code of SPEECH_LANGUAGES) expect(CAPTION_LANGUAGES.some((l) => l.id === code)).toBe(true);
  });

  it('is read only by its own file names, the same list the download script fetches', () => {
    expect([...SPEECH_MODEL_FILES]).toEqual(MODEL.files.map((f) => f.name));
    expect(MODEL.revision).toMatch(/^[0-9a-f]{40}$/);
    for (const f of MODEL.files) expect(f.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('is in models/ and exactly the version measured (npm run models)', () => {
    expect(existsSync(path.join('models', 'whisper-base'))).toBe(true);
    expect(modelProblems().map((f) => f.name)).toEqual([]);
  });

  it('is shipped with the installer', () => {
    expect(readFileSync('electron-builder.yml', 'utf8')).toContain('from: models/whisper-base');
  });
});

describe('progress times', () => {
  it('reads as minutes and seconds', () => {
    expect(clockText(0)).toBe('0:00');
    expect(clockText(65.4)).toBe('1:05');
    expect(clockText(3725)).toBe('1:02:05');
  });
});
