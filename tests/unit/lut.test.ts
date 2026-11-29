import { describe, expect, it } from 'vitest';
import { applyColourWith, changeColour, colourSummary, dropLut, isNeutral, setColour, setTrackColour, tidyColour } from '../../src/shared/colour';
import { applyLut, cubeText, lookUp, MAX_LUT_BYTES, parseCube, parseCubeText, type Lut } from '../../src/shared/lut';
import { newProject, parseProject, PROJECT_VERSION, serializeProject, type Project } from '../../src/shared/project';
import { isUsed, lutsUsed } from '../../src/shared/projectMedia';
import { insertMedia, placementLength, tracksFor } from '../../src/shared/timeline';

const enc = (s: string) => new TextEncoder().encode(s);
const ok = (text: string): Lut => {
  const r = parseCubeText(text);
  if (!r.ok) throw new Error(r.message);
  return r.lut;
};
const near = (a: readonly number[], b: readonly number[], tol = 1 / 255) => a.forEach((v, i) => expect(Math.abs(v - b[i])).toBeLessThanOrEqual(tol));

/** A known colour shift: warmer and a little lifted, smooth, so a 33-point LUT holds it closely. */
const shift = (r: number, g: number, b: number): [number, number, number] => [0.03 + 0.9 * r + 0.05 * Math.sin(3 * r), 0.98 * g, 0.85 * b + 0.05 * g];

describe('reading .cube files', () => {
  it('reads a 3D LUT, its title and size', () => {
    const lut = ok(cubeText('3d', 17, (r, g, b) => [r, g, b], 'Identity'));
    expect(lut.dimension).toBe('3d');
    expect(lut.size).toBe(17);
    expect(lut.title).toBe('Identity');
    expect(lut.data.length).toBe(17 ** 3 * 3);
  });

  it('an identity LUT leaves every colour as it is', () => {
    const lut = ok(cubeText('3d', 33, (r, g, b) => [r, g, b]));
    for (const c of [[0, 0, 0], [1, 1, 1], [0.5, 0.25, 0.75], [0.123, 0.987, 0.456]] as const) near(lookUp(lut, c), c, 1e-5);
  });

  it('a known colour shift gives the expected colours, to within one step in 255', () => {
    const lut = ok(cubeText('3d', 33, shift));
    for (let i = 0; i < 200; i++) {
      const c: [number, number, number] = [((i * 37) % 101) / 100, ((i * 53) % 101) / 100, ((i * 71) % 101) / 100];
      near(lookUp(lut, c), shift(...c));
    }
  });

  it('a 1D LUT changes each channel by its own curve', () => {
    const lut = ok(cubeText('1d', 1024, (r, g, b) => [r ** 2, g ** 0.5, 1 - b]));
    expect(lut.dimension).toBe('1d');
    for (const v of [0, 0.1, 0.33, 0.5, 0.9, 1]) near(lookUp(lut, [v, v, v]), [v ** 2, v ** 0.5, 1 - v]);
  });

  it('a 1D LUT of 65,536 points is read', () => {
    const lut = ok(cubeText('1d', 65536, (r, g, b) => [r, g, b]));
    expect(lut.size).toBe(65536);
    near(lookUp(lut, [0.3, 0.6, 0.9]), [0.3, 0.6, 0.9], 1e-5);
  });

  it('keeps to the input range (DOMAIN_MIN and DOMAIN_MAX, and LUT_3D_INPUT_RANGE)', () => {
    const body = cubeText('3d', 2, (r, g, b) => [r, g, b]).replace('LUT_3D_SIZE 2', 'LUT_3D_SIZE 2\nDOMAIN_MIN 0 0 0\nDOMAIN_MAX 2 2 2');
    const lut = ok(body);
    near(lookUp(lut, [1, 1, 1]), [0.5, 0.5, 0.5], 1e-6);
    const ranged = ok(cubeText('3d', 2, (r, g, b) => [r, g, b]).replace('LUT_3D_SIZE 2', 'LUT_3D_SIZE 2\nLUT_3D_INPUT_RANGE 0 4'));
    near(lookUp(ranged, [1, 1, 1]), [0.25, 0.25, 0.25], 1e-6);
  });

  it('reads comments, blank lines, Windows line ends, a byte-order mark and other programs’ keywords', () => {
    const text = `\ufeff# made by a test\r\nTITLE "x"\r\nLUT_3D_SIZE 2\r\nLUT_IN_VIDEO_RANGE\r\n\r\n${cubeText('3d', 2, (r, g, b) => [r, g, b]).split('\n').slice(2).join('\r\n')}`;
    expect(parseCube(enc(text)).ok).toBe(true);
  });

  it('red changes fastest, as the format says', () => {
    const lut = ok(cubeText('3d', 2, (r, g, b) => [r, g, b]));
    expect([...lut.data.slice(3, 6)]).toEqual([1, 0, 0]);
  });
});

describe('damaged, huge and wrongly-encoded .cube files give plain messages', () => {
  const bad = (bytes: Uint8Array | string) => {
    const r = parseCube(typeof bytes === 'string' ? enc(bytes) : bytes);
    expect(r.ok).toBe(false);
    if (r.ok) return '';
    expect(r.message.length).toBeGreaterThan(10);
    expect(r.message).not.toMatch(/undefined|NaN|Error|\{/);
    return r.message;
  };
  it('empty', () => expect(bad('')).toMatch(/empty/));
  it('not a LUT', () => expect(bad('<html><body>hello</body></html>')).toMatch(/isn't a LUT/));
  it('a picture, renamed', () => expect(bad(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0xff, 0xfe, 0x00]))).toMatch(/plain text/));
  it('UTF-16', () => expect(bad(new Uint8Array([0xff, 0xfe, 0x4c, 0x00]))).toMatch(/UTF-16/));
  it('missing points', () => {
    const lines = cubeText('3d', 5, (r, g, b) => [r, g, b]).trim().split('\n');
    expect(bad(lines.slice(0, -3).join('\n'))).toMatch(/cut short/);
  });
  it('too many points', () => expect(bad(`${cubeText('3d', 2, (r, g, b) => [r, g, b])}0 0 0\n`)).toMatch(/more points/));
  it('stopping part-way through a line', () => {
    const text = cubeText('3d', 5, (r, g, b) => [r, g, b]);
    expect(bad(text.slice(0, Math.floor(text.length * 0.6) + 3))).toMatch(/cut short/);
  });
  it('a missing number', () => expect(bad(cubeText('3d', 2, (r, g, b) => [r, g, b]).replace('1.000000 0.000000 0.000000', '1.0 0.0'))).toMatch(/three numbers/));
  it('something that isn’t a number', () => expect(bad(cubeText('3d', 2, (r, g, b) => [r, g, b]).replace(/\n0\.000000 0\.000000 0\.000000/, '\n0.0 nan 0.0'))).toMatch(/isn't a number/));
  it('too big a size', () => expect(bad('LUT_3D_SIZE 129\n0 0 0\n')).toMatch(/too big.*65/));
  it('too big a 1D size', () => expect(bad('LUT_1D_SIZE 1000000\n0 0 0\n')).toMatch(/too big.*65,536/));
  it('a size that isn’t a whole number', () => expect(bad('LUT_3D_SIZE 2.5\n')).toMatch(/whole number/));
  it('a huge size number', () => expect(bad('LUT_3D_SIZE 99999999999999999999\n')).toMatch(/too big/));
  it('numbers before the size', () => expect(bad('0 0 0\nLUT_3D_SIZE 2\n')).toMatch(/before its size/));
  it('a size, but no points', () => expect(bad('LUT_3D_SIZE 2\n')).toMatch(/no points/));
  it('both a 1D and a 3D table', () => expect(bad('LUT_1D_SIZE 2\nLUT_3D_SIZE 2\n0 0 0\n')).toMatch(/both/));
  it('an endless line', () => expect(bad(`LUT_3D_SIZE 2\n${'0'.repeat(1_000_000)}\n`)).toMatch(/too long/));
  it('a file over 100 MB', () => expect(bad(new Uint8Array(MAX_LUT_BYTES + 1))).toMatch(/100 MB/));
  it('a backwards input range', () => expect(bad(cubeText('3d', 2, (r, g, b) => [r, g, b]).replace('LUT_3D_SIZE 2', 'LUT_3D_SIZE 2\nDOMAIN_MIN 1 1 1\nDOMAIN_MAX 0 0 0'))).toMatch(/input range/));
  it('huge values', () => expect(bad(cubeText('3d', 2, (r, g, b) => [r, g, b]).replace('1.000000 1.000000 1.000000', '1e300 1 1'))).toMatch(/isn't a number/));
  it('random bytes never throw', () => {
    let seed = 7;
    for (let n = 0; n < 200; n++) {
      const bytes = new Uint8Array(1 + (n * 31) % 500);
      for (let i = 0; i < bytes.length; i++) bytes[i] = (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % 128;
      expect(() => parseCube(bytes)).not.toThrow();
    }
  });
});

describe('a LUT in the colour settings', () => {
  const lut = ok(cubeText('3d', 33, shift));
  const of = (id: string) => (id === 'm9' ? lut : undefined);

  it('strength mixes the look with the picture', () => {
    near(applyLut(lut, [0.5, 0.5, 0.5], 0), [0.5, 0.5, 0.5], 1e-9);
    near(applyLut(lut, [0.5, 0.5, 0.5], 50), [0.5, 0.5, 0.5].map((v, i) => (v + shift(0.5, 0.5, 0.5)[i]) / 2), 1 / 255);
  });

  it('goes after the other settings, or before them when it goes first', () => {
    const c = { exposure: 1, lut: { media: 'm9' } };
    const after = applyColourWith([0.4, 0.4, 0.4], of, c);
    const before = applyColourWith([0.4, 0.4, 0.4], of, { ...c, lut: { media: 'm9', first: true as const } });
    near(after, applyLut(lut, applyColourWith([0.4, 0.4, 0.4], of, { exposure: 1 })), 1e-6);
    near(before, applyColourWith(applyLut(lut, [0.4, 0.4, 0.4]), of, { exposure: 1 }), 1e-6);
    expect(Math.abs(after[0] - before[0])).toBeGreaterThan(0.01);
  });

  it('a LUT that can’t be found is left out, as the preview leaves it out', () => {
    near(applyColourWith([0.3, 0.6, 0.9], () => undefined, { lut: { media: 'm9' } }), [0.3, 0.6, 0.9], 0);
  });

  it('is kept tidy: strength 100 and "after" are left out, and strength 0 changes nothing', () => {
    expect(tidyColour({ lut: { media: 'm9', strength: 100 } })).toEqual({ lut: { media: 'm9' } });
    expect(tidyColour({ lut: { media: 'm9', strength: 140.4 } })).toEqual({ lut: { media: 'm9' } });
    expect(tidyColour({ lut: { media: 'm9', strength: 33.6 } })).toEqual({ lut: { media: 'm9', strength: 34 } });
    expect(isNeutral({ lut: { media: 'm9', strength: 0 } })).toBe(true);
    expect(isNeutral({ lut: { media: 'm9' } })).toBe(false);
  });

  it('changes: a LUT chosen, its strength, where it goes, and taken off', () => {
    let c = changeColour({ contrast: 10 }, { lut: { media: 'm9' } });
    expect(c).toEqual({ contrast: 10, lut: { media: 'm9' } });
    c = changeColour(c, { lut: { strength: 40 } });
    c = changeColour(c, { lut: { first: true } });
    expect(c).toEqual({ contrast: 10, lut: { media: 'm9', strength: 40, first: true } });
    c = changeColour(c, { lut: { media: 'm8' } });
    expect(c?.lut).toEqual({ media: 'm8', strength: 40, first: true });
    c = changeColour(c, { lut: { first: false } });
    expect(c?.lut).toEqual({ media: 'm8', strength: 40 });
    expect(changeColour(c, { lut: null })).toEqual({ contrast: 10 });
    // A strength alone, with no LUT chosen, does nothing.
    expect(changeColour(undefined, { lut: { strength: 50 } })).toBeUndefined();
    expect(colourSummary({ lut: { media: 'm9', strength: 40 } })).toBe('a LUT at 40%');
  });
});

/** A project with a picture clip and a LUT. */
function withLut(): Project {
  const p = newProject();
  return {
    ...p,
    media: [
      { id: 'm1', kind: 'image', path: 'C:\\x\\a.png', relativePath: '', size: 10, modified: '', fingerprint: 'f1', duration: null, video: { codec: 'picture', width: 100, height: 100, frameRate: { num: 30, den: 1 } } },
      { id: 'm2', kind: 'lut', path: 'C:\\x\\look.cube', relativePath: '', size: 10, modified: '', fingerprint: 'f2', duration: null, lut: { dimension: '3d', size: 33 } },
    ],
    tracks: [
      { id: 'v1', kind: 'video', clips: [{ id: 'c1', media: 'm1', in: 0, out: 90, at: 0 }] },
      { id: 'v2', kind: 'video', clips: [], hidden: true },
      { id: 'a1', kind: 'audio', clips: [] },
    ],
  };
}

describe('LUTs in the project', () => {
  it('a clip and a track with a LUT save and open again, in the current format', () => {
    let p = setColour(withLut(), ['c1'], { lut: { media: 'm2', strength: 60 } });
    p = setTrackColour(p, 'v1', { lut: { media: 'm2', first: true } });
    const text = serializeProject(p);
    expect(JSON.parse(text).version).toBe(PROJECT_VERSION);
    const back = parseProject(text);
    expect(back.ok).toBe(true);
    if (back.ok) {
      expect(back.project.tracks[0].clips[0].colour).toEqual({ lut: { media: 'm2', strength: 60 } });
      expect(back.project.tracks[0].colour).toEqual({ lut: { media: 'm2', first: true } });
    }
  });

  it('version 9 projects open unchanged', () => {
    const p = JSON.parse(serializeProject(setColour(withLut(), ['c1'], { exposure: 1 })));
    p.version = 9;
    p.media = p.media.filter((m: { kind: string }) => m.kind !== 'lut');
    const back = parseProject(JSON.stringify(p));
    expect(back.ok).toBe(true);
    if (back.ok) expect(back.project.tracks[0].clips[0].colour).toEqual({ exposure: 1 });
  });

  it('rejects a LUT that isn’t in the project, a clip whose media is a LUT, and a LUT without its details', () => {
    const p = JSON.parse(serializeProject(withLut()));
    const broken = (f: (q: typeof p) => void) => {
      const q = structuredClone(p);
      f(q);
      const r = parseProject(JSON.stringify(q));
      expect(r.ok).toBe(false);
      return r.ok ? [] : r.detail;
    };
    expect(broken((q) => (q.tracks[0].clips[0].colour = { lut: { media: 'm7' } })).join(' ')).toMatch(/isn't a LUT in the project/);
    expect(broken((q) => (q.tracks[0].clips[0].colour = { lut: { media: 'm1' } })).join(' ')).toMatch(/isn't a LUT/);
    expect(broken((q) => (q.tracks[0].clips[0].media = 'm2')).join(' ')).toMatch(/as its media/);
    expect(broken((q) => delete q.media[1].lut).join(' ')).toMatch(/without its details/);
    expect(broken((q) => (q.tracks[2].colour = { lut: { media: 'm2' } })).join(' ')).toMatch(/sound/);
  });

  it('a LUT in use counts as used, and comes off everything when it’s removed', () => {
    let p = setColour(withLut(), ['c1'], { lut: { media: 'm2' }, contrast: 20 });
    p = setTrackColour(p, 'v2', { lut: { media: 'm2' } });
    expect(isUsed(p, 'm2')).toBe(true);
    expect([...lutsUsed(p)]).toEqual(['m2']);
    // The hidden track's LUT isn't in the export.
    expect([...lutsUsed(setColour(p, ['c1'], { lut: null }), { shownOnly: true })]).toEqual([]);
    const r = dropLut(p, 'm2');
    expect(r.count).toBe(2);
    expect(r.project.tracks[0].clips[0].colour).toEqual({ contrast: 20 });
    expect(r.project.tracks[1].colour).toBeUndefined();
    expect(isUsed(r.project, 'm2')).toBe(false);
  });

  it('a LUT is never placed as a clip', () => {
    const p = withLut();
    expect([...tracksFor(p, ['m2'])]).toEqual([]);
    expect(placementLength(p, ['m2'])).toBe(0);
    expect(insertMedia(p, ['m2'], 0).clipIds).toEqual([]);
    expect(insertMedia(p, ['m2', 'm1'], 0).clipIds.length).toBe(1);
  });

  it('a look keeps the LUT; Put back takes it off', () => {
    let p = setColour(withLut(), ['c1'], { lut: { media: 'm2' } });
    const lutNow = p.tracks[0].clips[0].colour?.lut ?? null;
    p = setColour(p, ['c1'], { saturation: 0, lut: lutNow }, true);
    expect(p.tracks[0].clips[0].colour).toEqual({ saturation: 0, lut: { media: 'm2' } });
    p = setColour(p, ['c1'], {}, true);
    expect(p.tracks[0].clips[0].colour).toBeUndefined();
  });
});
