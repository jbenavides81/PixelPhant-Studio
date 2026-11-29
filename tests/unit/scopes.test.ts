import { describe, expect, it } from 'vitest';
import {
  chroma,
  histogram,
  histogramImage,
  LEVELS,
  luma,
  sampleSize,
  SKIN_ANGLE,
  TARGETS,
  targetAt,
  VECTOR_RANGE,
  vectorAt,
  vectorscope,
  vectorscopeImage,
  waveform,
  waveformImage,
  type Pixels,
} from '../../src/shared/scopes';

// Stop 3c: the scopes on generated frames (docs/Plan_Phase3.md section 8): colour bars and a grey
// ramp, each showing the expected shape and positions.

function frame(width: number, height: number, at: (x: number, y: number) => [number, number, number]): Pixels {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const [r, g, b] = at(x, y);
      const i = (y * width + x) * 4;
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = 255;
    }
  return { data, width, height };
}

const BARS: [number, number, number][] = [
  [191, 191, 191],
  [191, 191, 0],
  [0, 191, 191],
  [0, 191, 0],
  [191, 0, 191],
  [191, 0, 0],
  [0, 0, 191],
];
const W = 140;
const H = 40;
const bars = frame(W, H, (x) => BARS[Math.floor((x * 7) / W)]);
const ramp = frame(256, H, (x) => [x, x, x]);

/** The brightness levels lit in a waveform column. */
const litIn = (counts: Uint32Array, x: number) => [...counts.slice(x * LEVELS, (x + 1) * LEVELS)].flatMap((c, l) => (c ? [l] : []));

describe('the frame copy', () => {
  it('is at most 320 across, the same shape', () => {
    expect(sampleSize(1920, 1080)).toEqual({ width: 320, height: 180 });
    expect(sampleSize(3840, 2160)).toEqual({ width: 320, height: 180 });
    expect(sampleSize(1080, 1920)).toEqual({ width: 320, height: 569 });
    expect(sampleSize(200, 100)).toEqual({ width: 200, height: 100 });
    expect(sampleSize(0, 0)).toEqual({ width: 1, height: 1 });
  });
});

describe('brightness and colour', () => {
  it('uses Rec. 709', () => {
    expect(luma(255, 255, 255)).toBeCloseTo(255, 6);
    expect(luma(255, 0, 0)).toBeCloseTo(54.2, 1);
    expect(luma(0, 255, 0)).toBeCloseTo(182.4, 1);
    expect(luma(0, 0, 255)).toBeCloseTo(18.4, 1);
    // Grey has no colour; full red and blue reach the edges of Cr and Cb.
    expect(chroma(0.5, 0.5, 0.5)).toEqual([0, 0]);
    expect(chroma(1, 0, 0)[1]).toBeCloseTo(0.5, 4);
    expect(chroma(0, 0, 1)[0]).toBeCloseTo(0.5, 4);
  });
});

describe('the waveform', () => {
  it('shows a grey ramp as a straight line from bottom left to top right', () => {
    const w = waveform(ramp);
    for (const x of [0, 64, 128, 200, 255]) {
      expect(litIn(w, x)).toEqual([x]);
      expect(w[x * LEVELS + x]).toBe(H);
    }
  });

  it('shows colour bars as seven steps, at each bar’s brightness', () => {
    const w = waveform(bars);
    BARS.forEach(([r, g, b], i) => {
      const x = Math.floor(((i + 0.5) * W) / 7);
      expect(litIn(w, x)).toEqual([Math.round(luma(r, g, b))]);
    });
    // White at 75% is the brightest; blue the darkest.
    expect(litIn(w, 10)).toEqual([191]);
    expect(litIn(w, W - 5)).toEqual([14]);
  });

  it('draws white at the top and black at the bottom', () => {
    const w = waveform(ramp);
    const out = new Uint8ClampedArray(256 * LEVELS * 4);
    waveformImage(w, 256, H, out);
    const at = (x: number, y: number) => out[(y * 256 + x) * 4 + 1];
    expect(at(255, 0)).toBeGreaterThan(200);
    expect(at(0, LEVELS - 1)).toBeGreaterThan(200);
    expect(at(0, 0)).toBe(0);
    expect(at(128, LEVELS - 1 - 128)).toBeGreaterThan(200);
  });
});

describe('the vectorscope', () => {
  it('puts each colour bar on its square, and the white bar in the middle', () => {
    const v = vectorscope(bars, LEVELS);
    const near = (x: number, y: number) => {
      let n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) n += v.counts[(Math.floor(y) + dy) * LEVELS + Math.floor(x) + dx] ?? 0;
      return n;
    };
    const perBar = (W / 7) * H;
    for (const t of TARGETS) {
      const [x, y] = vectorAt(...targetAt(t.rgb, 0.75), LEVELS);
      expect(near(x, y), t.name).toBe(perBar);
    }
    expect(near(LEVELS / 2, LEVELS / 2)).toBe(perBar);
    // Nothing anywhere else.
    expect(v.counts.reduce((a, b) => a + b, 0)).toBe(W * H);
  });

  it('has the colours where a vectorscope has them: red up and a little left, blue right, yellow left', () => {
    const angle = (rgb: readonly number[]) => {
      const [cb, cr] = targetAt(rgb, 1);
      return (Math.atan2(cr, cb) * 180) / Math.PI;
    };
    expect(angle([1, 0, 0])).toBeCloseTo(103, 0);
    expect(angle([1, 0, 1])).toBeCloseTo(50, 0);
    expect(angle([0, 0, 1])).toBeCloseTo(-5, 0);
    expect(angle([0, 1, 1])).toBeCloseTo(-77, 0);
    expect(angle([0, 1, 0])).toBeCloseTo(-130, 0);
    expect(angle([1, 1, 0])).toBeCloseTo(175, 0);
    // The skin tone line runs between red and yellow.
    expect(SKIN_ANGLE).toBeGreaterThan(angle([1, 0, 0]));
    expect(SKIN_ANGLE).toBeLessThan(angle([1, 1, 0]));
  });

  it('keeps every colour video can hold inside it', () => {
    for (const t of TARGETS) {
      const [cb, cr] = targetAt(t.rgb, 1);
      expect(Math.hypot(cb, cr)).toBeLessThan(VECTOR_RANGE);
    }
    const all = frame(64, 64, (x, y) => [x * 4, y * 4, (x * y) % 256]);
    expect(vectorscope(all).counts.reduce((a, b) => a + b, 0)).toBe(64 * 64);
  });

  it('draws each point in the colour that falls there, and grey in the middle', () => {
    const v = vectorscope(bars, LEVELS);
    const out = new Uint8ClampedArray(LEVELS * LEVELS * 4);
    vectorscopeImage(v, W * H, out);
    const px = (x: number, y: number) => [...out.slice((Math.floor(y) * LEVELS + Math.floor(x)) * 4, (Math.floor(y) * LEVELS + Math.floor(x)) * 4 + 3)];
    const [rx, ry] = vectorAt(...targetAt([1, 0, 0], 0.75), LEVELS);
    const red = px(rx, ry);
    expect(red[0]).toBeGreaterThan(200);
    expect(red[1]).toBe(0);
    const mid = px(LEVELS / 2, LEVELS / 2);
    expect(mid[0]).toBeGreaterThan(200);
    expect(mid[0]).toBe(mid[1]);
    expect(px(10, 10)).toEqual([0, 0, 0]);
  });
});

describe('the histogram', () => {
  it('counts each value, for red, green and blue', () => {
    const one = frame(10, 10, () => [200, 40, 40]);
    const h = histogram(one);
    expect(h.red[200]).toBe(100);
    expect(h.green[40]).toBe(100);
    expect(h.blue[40]).toBe(100);
    expect(h.red.reduce((a, b) => a + b, 0)).toBe(100);
  });

  it('shows a grey ramp as flat, the same for all three', () => {
    const h = histogram(ramp);
    for (let i = 0; i < 256; i++) {
      expect(h.red[i]).toBe(H);
      expect(h.green[i]).toBe(H);
      expect(h.blue[i]).toBe(H);
    }
  });

  it('shows colour bars at 0 and 191 only', () => {
    const h = histogram(bars);
    const used = (c: Uint32Array) => [...c].flatMap((n, i) => (n ? [i] : []));
    expect(used(h.red)).toEqual([0, 191]);
    expect(used(h.green)).toEqual([0, 191]);
    expect(used(h.blue)).toEqual([0, 191]);
    // Red is on in white, yellow, magenta and red: four bars of seven.
    expect(h.red[191]).toBe((4 * W * H) / 7);
  });

  it('draws red, green and blue added together', () => {
    const h = histogram(frame(10, 10, () => [200, 40, 40]));
    const out = new Uint8ClampedArray(LEVELS * 64 * 4);
    histogramImage(h, 64, out);
    const px = (x: number, y: number) => [...out.slice((y * LEVELS + x) * 4, (y * LEVELS + x) * 4 + 3)];
    expect(px(200, 63)).toEqual([230, 0, 0]);
    expect(px(200, 0)).toEqual([230, 0, 0]);
    // Green and blue overlap at 40: cyan.
    expect(px(40, 32)).toEqual([0, 220, 255]);
    expect(px(100, 63)).toEqual([0, 0, 0]);
  });
});
