// The timeline's ruler (docs/Plan_TimelineLayout.md, part A): short labels on a row of their own,
// tick marks under them, spaced so labels never crowd at any zoom. Seconds count as in the
// timecode under the preview: a whole number of frames each (30 at 29.97 frames a second).

/** The least space between two labels, in pixels. */
export const LABEL_GAP_PX = 90;
/** The least space between two tick marks, in pixels. */
export const TICK_GAP_PX = 8;

const TICK_PARTS = [10, 5, 4, 2, 6, 3];
const FRAME_STEPS = [1, 2, 3, 4, 5, 6, 8, 10, 12, 15];
const SECOND_STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 18000, 36000];

/** Frames in one second of timecode. */
export function framesPerSecond(fps: number): number {
  return Math.max(1, Math.round(fps));
}

function candidates(fps: number): number[] {
  const base = framesPerSecond(fps);
  return [...FRAME_STEPS.filter((s) => s < base && base % s === 0), ...SECOND_STEPS.map((s) => s * base)];
}

/**
 * How far apart labels and tick marks are, in frames, at `zoom` pixels a frame. Labels are at
 * least LABEL_GAP_PX apart; ticks split the space between labels evenly into round parts (null: no ticks between).
 */
export function rulerSteps(fps: number, zoom: number): { label: number; tick: number | null } {
  const all = candidates(fps);
  const label = all.find((s) => s * zoom >= LABEL_GAP_PX) ?? all[all.length - 1];
  // Ticks split a label's space into 10, 5, 4 or 2 (then 6 or 3) parts: the most that fit. Between
  // labels a second or more apart, ticks are on whole or half seconds.
  const base = framesPerSecond(fps);
  const round = (t: number) => label < base || t % base === 0 || t * 2 === base;
  let tick: number | null = null;
  for (const parts of TICK_PARTS) {
    const t = label / parts;
    if (all.includes(t) && round(t) && t * zoom >= TICK_GAP_PX) {
      tick = t;
      break;
    }
  }
  return { label, tick };
}

/** A label for the ruler: `0:05`, `1:30` or `1:02:00` on a whole second, and `15f` between seconds. */
export function rulerLabel(frame: number, fps: number): string {
  const base = framesPerSecond(fps);
  const f = Math.round(frame);
  if (f % base !== 0) return `${f % base}f`;
  const total = f / base;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}
