// BC6 app kit: where a test-run window goes. A plain function with no Electron, so it can be
// tested on its own. placement.ts uses it.

export interface Area {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Centred in `area`, and never bigger than it. `screen` is the <PREFIX>_TEST_SCREEN setting, like
 * "1024x728": the tests then run in a space that size, as on GitHub's Windows machines, whose
 * screen is 1024 by 768, so problems with small screens show up on a bigger one too.
 */
export function testWindowBounds(workArea: Area, size: readonly [number, number], screen: string | undefined): Area {
  const m = /^(\d+)x(\d+)$/.exec(screen ?? '');
  const area = m
    ? { ...workArea, width: Math.min(workArea.width, Number(m[1])), height: Math.min(workArea.height, Number(m[2])) }
    : workArea;
  const [w, h] = size;
  return {
    x: area.x + Math.max(0, Math.floor((area.width - w) / 2)),
    y: area.y + Math.max(0, Math.floor((area.height - h) / 2)),
    width: Math.min(w, area.width),
    height: Math.min(h, area.height),
  };
}

/** The left-most of the displays' areas. */
export function leftMost<T extends { bounds: Area }>(displays: readonly T[]): T {
  return displays.reduce((a, b) => (b.bounds.x < a.bounds.x ? b : a), displays[0]);
}
