// Reading caption files (stop 3d, docs/Plan_Phase3.md section 3.2): SRT and WebVTT. Both are text
// files from anywhere, so they're untrusted: the bytes are read through the bridge with a size
// limit, and everything here is plain code that never throws and never trusts a number it reads.
//
// What's kept: each caption's start and end time and its text, with bold (<b>) and slanted (<i>)
// marks. What's dropped, with a note: colours, fonts, underlining, voice names, WebVTT's cue
// settings (positions) and styling blocks, and SRT's {\an8} position codes.

/** A caption file bigger than this isn't read (a two-hour film's captions are about 100 KB). */
export const MAX_CAPTION_BYTES = 10 * 1024 * 1024;
/** The most captions one file can have. */
export const MAX_CUES = 50_000;
/** The most letters one caption keeps. */
export const MAX_CUE_TEXT = 1000;
/** The latest time read: 100 hours. */
const MAX_SECONDS = 100 * 3600;

export type CaptionFormat = 'srt' | 'vtt';

export interface Cue {
  /** Seconds from the start. */
  start: number;
  end: number;
  /** One or more lines (\n between them), with only <b> and <i> marks left in it. */
  text: string;
}

export type Encoding = 'utf-8' | 'utf-16le' | 'utf-16be' | 'windows-1252';

export type CaptionRead =
  | { ok: true; format: CaptionFormat; encoding: Encoding; cues: Cue[]; notes: string[] }
  | { ok: false; message: string };

/** Which format a file name suggests. */
export function captionFormatOf(filePath: string): CaptionFormat | null {
  const m = /\.(srt|vtt)$/i.exec(filePath);
  return m ? (m[1].toLowerCase() as CaptionFormat) : null;
}

export const isCaptionFile = (filePath: string) => captionFormatOf(filePath) !== null;

/**
 * The file's text. UTF-8 and UTF-16 (with or without a byte order mark) are read as they are;
 * anything that isn't valid UTF-8 is read as Windows' Western European encoding (windows-1252),
 * which older caption files often use.
 */
export function decodeCaptions(bytes: Uint8Array): { text: string; encoding: Encoding } {
  const decodeAs = (encoding: Encoding, skip = 0) => ({ text: new TextDecoder(encoding).decode(bytes.subarray(skip)), encoding });
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return decodeAs('utf-8', 3);
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return decodeAs('utf-16le', 2);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return decodeAs('utf-16be', 2);
  // UTF-16 without a mark: most of its text is ASCII, so every other byte is zero.
  const n = Math.min(bytes.length, 4096) & ~1;
  if (n >= 4) {
    let evenZero = 0;
    let oddZero = 0;
    for (let i = 0; i < n; i += 2) {
      if (bytes[i] === 0) evenZero++;
      if (bytes[i + 1] === 0) oddZero++;
    }
    if (oddZero > n / 4 && evenZero < n / 40) return decodeAs('utf-16le');
    if (evenZero > n / 4 && oddZero < n / 40) return decodeAs('utf-16be');
  }
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), encoding: 'utf-8' };
  } catch {
    return decodeAs('windows-1252');
  }
}

/** Reads a caption file's bytes: its captions, or a plain message saying what's wrong (and on which line). */
export function readCaptions(bytes: Uint8Array, format: CaptionFormat): CaptionRead {
  if (bytes.length > MAX_CAPTION_BYTES) return { ok: false, message: `This caption file is too big to be captions (over ${MAX_CAPTION_BYTES / 1024 / 1024} MB).` };
  if (bytes.length === 0) return { ok: false, message: 'This caption file is empty.' };
  const { text, encoding } = decodeCaptions(bytes);
  if (text.includes('\u0000')) return { ok: false, message: "This isn't a caption file: it has data in it that isn't text." };
  const r = format === 'vtt' ? parseVtt(text) : parseSrt(text);
  if (!r.ok) return r;
  const notes = [...r.notes];
  if (encoding === 'windows-1252') notes.unshift("The file isn't in UTF-8, so it was read as Western European (Windows) text. If any letters look wrong, save it as UTF-8 and import it again.");
  return { ok: true, format, encoding, cues: r.cues, notes };
}

type Parsed = { ok: true; cues: Cue[]; notes: string[] } | { ok: false; message: string };

// ---- times ----

/** "01:02:03,456" or "01:02:03.456" (SRT and WebVTT), and WebVTT's "02:03.456". Null when it isn't a time. */
export function parseTime(s: string, allowShort: boolean): number | null {
  const m = /^(?:(\d{1,3}):)?(\d{1,2}):(\d{1,2})(?:[,.](\d{1,3}))?$/.exec(s.trim());
  if (!m) return null;
  if (m[1] === undefined && !allowShort) return null;
  const h = Number(m[1] ?? 0);
  const min = Number(m[2]);
  const sec = Number(m[3]);
  if (min > 59 || sec > 59) return null;
  const ms = m[4] ? Number(m[4].padEnd(3, '0')) : 0;
  const t = h * 3600 + min * 60 + sec + ms / 1000;
  return t <= MAX_SECONDS ? t : null;
}

const ARROW = /-->/;

/** A time line, "start --> end" and perhaps settings after it. */
function timeLine(line: string, vtt: boolean): { start: number; end: number; settings: boolean } | 'bad' | null {
  if (!ARROW.test(line)) return null;
  const m = /^\s*(\S+)\s*-->\s*(\S+)(.*)$/.exec(line);
  if (!m) return 'bad';
  // SRT allows a comma or a full stop; some files have spaces or the short WebVTT form, which are read too.
  const start = parseTime(m[1], true);
  const end = parseTime(m[2], true);
  if (start === null || end === null) return 'bad';
  const rest = m[3].trim();
  // SRT files sometimes carry "X1:… Y1:…" positions after the times; WebVTT has cue settings there.
  if (rest && !vtt && !/^([XY][12]:\s*-?\d+\s*)+$/i.test(rest)) return 'bad';
  return { start, end, settings: !!rest };
}

// ---- text and markup ----

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', nbsp: ' ', quot: '"', apos: "'", lrm: '‎', rlm: '‏' };

/**
 * A caption's text with only <b> and <i> left: other tags (colours, fonts, underlining, voices,
 * classes, karaoke times) and SRT's {\an8}-style codes are taken out. Entities (&amp;) become their
 * letters. The marks left are tidied so each one opens and closes on the same line.
 */
export function cleanText(raw: string): { text: string; dropped: boolean; positions: boolean } {
  let dropped = false;
  let positions = false;
  let s = raw.replace(/\{\\[^}]*\}/g, () => {
    positions = true;
    return '';
  });
  s = s.replace(/<\/?([a-zA-Z][a-zA-Z0-9]*|\d[^>]*)([^>]*)>/g, (all, name: string) => {
    const n = name.toLowerCase();
    if (n === 'b' || n === 'i') return all.startsWith('</') ? `</${n}>` : `<${n}>`;
    // A bare "<" or ">" in text is kept as it is; only real tags go.
    dropped = true;
    return '';
  });
  s = s.replace(/&(#x[0-9a-fA-F]{1,6}|#\d{1,7}|[a-zA-Z]{2,8});/g, (all, e: string) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : '';
    }
    return ENTITIES[e.toLowerCase()] ?? all;
  });
  const lines = s
    .split('\n')
    .map((l) => balanceMarks(l.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim()))
    .filter((l, i, all) => l !== '' || (i > 0 && i < all.length - 1));
  return { text: lines.join('\n').slice(0, MAX_CUE_TEXT).trim(), dropped, positions };
}

/** Each <b> and <i> opened and closed on one line, in order, with none left over. */
export function balanceMarks(line: string): string {
  const open: string[] = [];
  let out = '';
  for (const part of line.split(/(<\/?[bi]>)/)) {
    const m = /^<(\/)?([bi])>$/.exec(part);
    if (!m) {
      out += part;
      continue;
    }
    const [, closing, tag] = m;
    if (!closing) {
      if (!open.includes(tag)) {
        open.push(tag);
        out += part;
      }
    } else if (open.includes(tag)) {
      // Close inner marks first, then open them again after.
      const inner: string[] = [];
      while (open.at(-1) !== tag) inner.push(open.pop()!);
      for (const t of inner) out += `</${t}>`;
      out += `</${tag}>`;
      open.pop();
      for (const t of inner.reverse()) {
        open.push(t);
        out += `<${t}>`;
      }
    }
  }
  while (open.length) out += `</${open.pop()}>`;
  // Empty marks go.
  return out.replace(/<([bi])><\/\1>/g, '');
}

// ---- SRT ----

function lines(text: string): string[] {
  return text.replace(/\r\n?/g, '\n').split('\n');
}

const MAX_LINE = 20_000;

export function parseSrt(text: string): Parsed {
  const ls = lines(text);
  const cues: Cue[] = [];
  const notes = new Set<string>();
  let current: { start: number; end: number; text: string[]; line: number } | null = null;
  const flush = () => {
    if (!current) return;
    add(cues, notes, current.start, current.end, current.text.join('\n'), current.line);
    current = null;
  };
  for (let i = 0; i < ls.length; i++) {
    const line = ls[i];
    const n = i + 1;
    if (line.length > MAX_LINE) return { ok: false, message: `Line ${n} is far too long to be a caption (${line.length.toLocaleString('en-GB')} letters).` };
    if (cues.length > MAX_CUES) return { ok: false, message: `This file has more than ${MAX_CUES.toLocaleString('en-GB')} captions, which is more than PixelPhantΩ Studio reads.` };
    const t = timeLine(line, false);
    if (t === 'bad') return { ok: false, message: `Line ${n}: the times "${short(line)}" can't be read. They should look like 00:01:02,500 --> 00:01:04,000.` };
    if (t) {
      flush();
      if (t.settings) notes.add('Positions after the times were left out: captions sit at the bottom, or the top, as the caption track says.');
      current = { start: t.start, end: t.end, text: [], line: n };
      continue;
    }
    const trimmed = line.trim();
    // A number on its own just before a time line is the next caption's number (also when the blank line before it is missing).
    if (/^\d+$/.test(trimmed) && i + 1 < ls.length && timeLine(ls[i + 1], false) !== null) {
      flush();
      continue;
    }
    if (trimmed === '') {
      if (current) current.text.push('');
      continue;
    }
    if (!current) {
      if (cues.length === 0) return { ok: false, message: `Line ${n} should be a caption's number or its times, but it's "${short(line)}". This may not be an SRT caption file.` };
      return { ok: false, message: `Line ${n}: "${short(line)}" isn't part of any caption.` };
    }
    current.text.push(line);
  }
  flush();
  if (cues.length === 0) return { ok: false, message: 'There are no captions in this file.' };
  return { ok: true, cues, notes: [...notes] };
}

// ---- WebVTT ----

export function parseVtt(text: string): Parsed {
  const ls = lines(text);
  if (!/^WEBVTT(?:[ \t].*)?$/.test(ls[0] ?? '')) return { ok: false, message: 'Line 1 should start with WEBVTT, but it doesn\'t. This may not be a WebVTT caption file.' };
  const cues: Cue[] = [];
  const notes = new Set<string>();
  let i = 1;
  // The header runs to the first blank line.
  while (i < ls.length && ls[i].trim() !== '') i++;
  while (i < ls.length) {
    while (i < ls.length && ls[i].trim() === '') i++;
    if (i >= ls.length) break;
    const start = i;
    const block: string[] = [];
    while (i < ls.length && ls[i].trim() !== '') {
      if (ls[i].length > MAX_LINE) return { ok: false, message: `Line ${i + 1} is far too long to be a caption (${ls[i].length.toLocaleString('en-GB')} letters).` };
      block.push(ls[i]);
      i++;
    }
    if (cues.length > MAX_CUES) return { ok: false, message: `This file has more than ${MAX_CUES.toLocaleString('en-GB')} captions, which is more than PixelPhantΩ Studio reads.` };
    const head = block[0];
    if (/^NOTE(?:\s|$)/.test(head)) continue;
    if (/^(STYLE|REGION)(?:\s|$)/.test(head) && !block.some((l) => ARROW.test(l))) {
      notes.add('Styles and regions in the file were left out: the caption track has its own style.');
      continue;
    }
    // An optional name for the caption, then its times.
    let k = 0;
    let t = timeLine(block[0], true);
    if (t === null && block.length > 1) {
      k = 1;
      t = timeLine(block[1], true);
    }
    if (t === null) return { ok: false, message: `Line ${start + 1}: "${short(head)}" should be a caption's times, such as 00:01:02.500 --> 00:01:04.000.` };
    if (t === 'bad') return { ok: false, message: `Line ${start + k + 1}: the times "${short(block[k])}" can't be read. They should look like 00:01:02.500 --> 00:01:04.000.` };
    if (t.settings) notes.add('Positions and line settings after the times were left out: captions sit at the bottom, or the top, as the caption track says.');
    // A time line inside the text means the blank line before it is missing.
    let body = block.slice(k + 1);
    let from = start + k + 1;
    let times = t;
    for (;;) {
      const next = body.findIndex((l) => ARROW.test(l));
      if (next < 0) break;
      const t2 = timeLine(body[next], true);
      if (t2 === 'bad' || t2 === null) return { ok: false, message: `Line ${from + next + 1}: the times "${short(body[next])}" can't be read. They should look like 00:01:02.500 --> 00:01:04.000.` };
      // A number on its own just before it is that caption's name.
      const named = next > 0 && /^\d+$/.test(body[next - 1].trim());
      add(cues, notes, times.start, times.end, body.slice(0, named ? next - 1 : next).join('\n'), from);
      times = t2;
      from += next + 1;
      body = body.slice(next + 1);
    }
    add(cues, notes, times.start, times.end, body.join('\n'), from);
  }
  if (cues.length === 0) return { ok: false, message: 'There are no captions in this file.' };
  return { ok: true, cues, notes: [...notes] };
}

/** Adds a caption, keeping its text clean; one with no text, or one that ends before it starts, is skipped with a note. */
function add(cues: Cue[], notes: Set<string>, start: number, end: number, raw: string, line: number) {
  const c = cleanText(raw);
  if (c.dropped) notes.add('Colours, fonts and other marks in the text were left out; bold and slanted text was kept.');
  if (c.positions) notes.add('Position codes such as {\\an8} were left out: captions sit at the bottom, or the top, as the caption track says.');
  if (!c.text.replace(/<\/?[bi]>/g, '').trim()) {
    notes.add('Captions with no text were left out.');
    return;
  }
  if (end <= start) {
    notes.add(`A caption that ends before it starts (line ${line}) was left out.`);
    return;
  }
  cues.push({ start, end, text: c.text });
}

function short(line: string): string {
  const t = line.trim();
  return t.length > 60 ? `${t.slice(0, 57)}…` : t;
}

// ---- writing (stop 3e, docs/Plan_Phase3.md section 3.4) ----
//
// SRT: numbered captions, "00:01:02,345 --> 00:01:04,000", their lines, then a blank line; Windows
// line ends, and UTF-8 with a byte order mark, which Windows programs and most players need to read
// letters beyond ASCII (Ω, accents, emoji). WebVTT: "WEBVTT", then each caption's times
// ("00:01:02.345") and lines, with &, < and > written as &amp;, &lt; and &gt; outside the <b> and <i>
// marks, as the WebVTT rules require. Both keep only <b> and <i>, as importing does.

/** "00:01:02,345" (SRT) or "00:01:02.345" (WebVTT), to the nearest thousandth of a second. */
export function formatTime(seconds: number, format: CaptionFormat): string {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const two = (n: number) => String(n).padStart(2, '0');
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor(ms / 60_000) % 60;
  const s = Math.floor(ms / 1000) % 60;
  return `${two(h)}:${two(m)}:${two(s)}${format === 'srt' ? ',' : '.'}${String(ms % 1000).padStart(3, '0')}`;
}

/** WebVTT text: &, < and > as entities, except in the <b> and <i> marks. */
function escapeVtt(line: string): string {
  return line
    .split(/(<\/?[bi]>)/)
    .map((part) => (/^<\/?[bi]>$/.test(part) ? part : part.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')))
    .join('');
}

/** A caption's lines as they're written: tidied, with empty lines left out (a blank line ends a caption in both formats). */
export function cueLines(text: string, format: CaptionFormat): string[] {
  return text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => balanceMarks(l.replace(/[\u0000-\u0008\u000b-\u001f\u007f\t]/g, ' ').trim()))
    .filter((l) => l.replace(/<\/?[bi]>/g, '').trim() !== '')
    .map((l) => (format === 'vtt' ? escapeVtt(l) : l));
}

/** A caption file's text, from its captions (in order of time). Captions with no letters are left out. */
export function writeCaptions(cues: readonly Cue[], format: CaptionFormat): string {
  const out: string[] = [];
  for (const c of cues) {
    const ls = cueLines(c.text, format);
    if (ls.length === 0 || !(c.end > c.start)) continue;
    const times = `${formatTime(c.start, format)} --> ${formatTime(c.end, format)}`;
    out.push(format === 'srt' ? [String(out.length + 1), times, ...ls].join('\r\n') : [times, ...ls].join('\n'));
  }
  if (format === 'srt') return `﻿${out.map((c) => `${c}\r\n`).join('\r\n')}`;
  return `WEBVTT\n\n${out.map((c) => `${c}\n`).join('\n')}`;
}
