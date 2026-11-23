import { describe, expect, it } from 'vitest';
import { LABEL_GAP_PX, rulerLabel, rulerSteps, TICK_GAP_PX } from '../../src/shared/ruler';

describe('ruler labels', () => {
  it('shows whole seconds as minutes and seconds, and hours only past an hour', () => {
    expect(rulerLabel(0, 30)).toBe('0:00');
    expect(rulerLabel(150, 30)).toBe('0:05');
    expect(rulerLabel(90 * 30, 30)).toBe('1:30');
    expect(rulerLabel(3720 * 30, 30)).toBe('1:02:00');
    expect(rulerLabel(36000 * 25, 25)).toBe('10:00:00');
  });

  it('shows the frame between seconds', () => {
    expect(rulerLabel(45, 30)).toBe('15f');
    expect(rulerLabel(31, 30)).toBe('1f');
  });

  it('counts 29.97 frames a second like the timecode: 30 frames a second', () => {
    expect(rulerLabel(30, 30000 / 1001)).toBe('0:01');
    expect(rulerLabel(1800, 30000 / 1001)).toBe('1:00');
    expect(rulerLabel(24, 24000 / 1001)).toBe('0:01');
  });
});

describe('ruler spacing', () => {
  const rates = [24000 / 1001, 24, 25, 30000 / 1001, 30, 50, 60000 / 1001, 60];
  const zooms = [0.001, 0.01, 0.05, 0.2, 0.5, 1, 2, 5, 10, 20, 40, 80, 120];

  it('keeps labels apart and ticks evenly between them at every zoom', () => {
    for (const fps of rates) {
      for (const zoom of zooms) {
        const { label, tick } = rulerSteps(fps, zoom);
        // Labels are far enough apart, unless even the largest step can't manage it.
        if (label < 36000 * Math.round(fps)) expect(label * zoom).toBeGreaterThanOrEqual(LABEL_GAP_PX);
        if (tick !== null) {
          expect(label % tick).toBe(0);
          expect(label / tick).toBeLessThanOrEqual(10);
          expect(tick * zoom).toBeGreaterThanOrEqual(TICK_GAP_PX);
        }
        expect(Number.isInteger(label)).toBe(true);
      }
    }
  });

  it('picks the smallest steps that fit', () => {
    // 2 pixels a frame at 30 fps: 60 pixels a second, so labels every 2 seconds, ticks every half second.
    expect(rulerSteps(30, 2)).toEqual({ label: 60, tick: 15 });
    // 0.5 pixels a frame: labels every 10 seconds, ticks every second.
    expect(rulerSteps(30, 0.5)).toEqual({ label: 300, tick: 30 });
    // 40 pixels a frame: a label every 3 frames, a tick on each frame.
    expect(rulerSteps(30, 40)).toEqual({ label: 3, tick: 1 });
  });
});
