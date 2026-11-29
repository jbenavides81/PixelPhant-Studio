// The SRT and WebVTT rules, checked by the unit tests (tests/unit/captionExport.test.ts) and the
// whole-app tests (tests/e2e/caption-export.spec.ts) against the caption files the app writes
// (stop 3e, docs/Plan_Phase3.md section 3.4).

const SRT_TIME = /^(\d{2,}):([0-5]\d):([0-5]\d),(\d{3}) --> (\d{2,}):([0-5]\d):([0-5]\d),(\d{3})$/;
const VTT_TIME = /^(?:(\d{2,}):)?([0-5]\d):([0-5]\d)\.(\d{3}) --> (?:(\d{2,}):)?([0-5]\d):([0-5]\d)\.(\d{3})(?:[ \t].*)?$/;
const secondsOf = (m: RegExpExecArray, from: number) => Number(m[from] ?? 0) * 3600 + Number(m[from + 1]) * 60 + Number(m[from + 2]) + Number(m[from + 3]) / 1000;

/**
 * SubRip's rules, as players read it (it has no formal standard): numbered captions from 1, each a
 * number, a times line ("hh:mm:ss,mmm --> hh:mm:ss,mmm"), one or more lines of text, then a blank
 * line. Each caption ends after it starts, and none starts before the one above it. Problems found, or none.
 */
export function srtProblems(file: string): string[] {
  const problems: string[] = [];
  const text = file.replace(/^\uFEFF/, '');
  if (!text.endsWith('\r\n')) problems.push('it should end with a line end');
  const blocks = text.replace(/\r\n$/, '').split('\r\n\r\n');
  let last = -1;
  blocks.forEach((block, i) => {
    const ls = block.split('\r\n');
    if (ls[0] !== String(i + 1)) problems.push(`caption ${i + 1}: its number is "${ls[0]}"`);
    const m = SRT_TIME.exec(ls[1] ?? '');
    if (!m) return problems.push(`caption ${i + 1}: "${ls[1]}" isn't a times line`);
    const [start, end] = [secondsOf(m, 1), secondsOf(m, 5)];
    if (!(end > start)) problems.push(`caption ${i + 1}: it ends before it starts`);
    if (start < last) problems.push(`caption ${i + 1}: it starts before the one above`);
    last = start;
    const words = ls.slice(2);
    if (words.length === 0) problems.push(`caption ${i + 1}: it has no text`);
    if (words.some((l) => l.trim() === '')) problems.push(`caption ${i + 1}: it has an empty line`);
    if (words.some((l) => SRT_TIME.test(l))) problems.push(`caption ${i + 1}: a line of text looks like times`);
  });
  if (/\n/.test(text.replace(/\r\n/g, ''))) problems.push('it mixes line ends');
  return problems;
}

/**
 * WebVTT's rules (the W3C WebVTT specification, sections 4.1 and 4.2): "WEBVTT" first, then a blank
 * line, then cues separated by blank lines. A cue is an optional name, a timings line, and its text.
 * Times are [hh:]mm:ss.ttt; each cue ends after it starts and starts no earlier than the one before.
 * Text has no blank lines and no "-->"; "&" begins an escape; "<" begins a tag (of the kinds
 * the specification lists).
 */
export function vttProblems(file: string): string[] {
  const problems: string[] = [];
  const text = file.replace(/^\uFEFF/, '');
  const ls = text.split(/\r\n|\r|\n/);
  if (!/^WEBVTT([ \t].*)?$/.test(ls[0])) problems.push('the first line isn\u2019t WEBVTT');
  if (ls[1] !== '') problems.push('there is no blank line after WEBVTT');
  const blocks = text.split(/\r\n|\r|\n/).slice(2).join('\n').replace(/\n+$/, '').split(/\n\n/).filter((b) => b !== '');
  let last = -1;
  blocks.forEach((block, i) => {
    const bl = block.split('\n');
    const t = bl[0].includes('-->') ? 0 : 1;
    const m = VTT_TIME.exec(bl[t] ?? '');
    if (!m) return problems.push(`cue ${i + 1}: "${bl[t]}" isn't a timings line`);
    const [start, end] = [secondsOf(m, 1), secondsOf(m, 5)];
    if (!(end > start)) problems.push(`cue ${i + 1}: it ends before it starts`);
    if (start < last) problems.push(`cue ${i + 1}: it starts before the one above`);
    last = start;
    for (const l of bl.slice(t + 1)) {
      if (l.includes('-->')) problems.push(`cue ${i + 1}: its text has "-->"`);
      if (/&(?!(amp|lt|gt|lrm|rlm|nbsp|#\d+|#x[0-9a-f]+);)/i.test(l)) problems.push(`cue ${i + 1}: an "&" that isn't an escape`);
      for (const tag of l.match(/<[^>]*>?/g) ?? []) if (!/^<\/?(b|i|u|c|v|lang|ruby|rt)([. \t][^>]*)?>$|^<\d/.test(tag)) problems.push(`cue ${i + 1}: "${tag}" isn't a tag`);
    }
    if (bl.length <= t + 1) problems.push(`cue ${i + 1}: it has no text`);
  });
  return problems;
}
