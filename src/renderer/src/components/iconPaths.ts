// Line icons on a 64 × 64 grid, drawn in the current text colour. Shapes marked `fill` are solid.
// The logo is the PixelPhantΩ mask (Phase 0 plan, section 9): an oval face, two solid eyes and
// three slits. Below 32 px the small version has one thicker slit, because three blur together.

export interface IconShape {
  d: string;
  fill?: boolean;
}

const circle = (cx: number, cy: number, r: number) => `M${cx - r} ${cy} a${r} ${r} 0 1 0 ${r * 2} 0 a${r} ${r} 0 1 0 ${-r * 2} 0 Z`;

const FACE = 'M32 5 C46 5 53 16 53 29 C53 44 43 55 32 59 C21 55 11 44 11 29 C11 16 18 5 32 5 Z';

export const PATHS = {
  logo: [{ d: FACE }, { d: circle(23, 26, 6.5), fill: true }, { d: circle(41, 26, 6.5), fill: true }, { d: 'M32 39 V51' }, { d: 'M26.5 42 V49' }, { d: 'M37.5 42 V49' }],
  logoSmall: [{ d: FACE }, { d: circle(23, 26, 7.5), fill: true }, { d: circle(41, 26, 7.5), fill: true }, { d: 'M32 40 V50' }],
  start: [{ d: 'M10 30 L32 12 L54 30' }, { d: 'M16 26 V52 H48 V26' }, { d: 'M27 52 V38 H37 V52' }],
  project: [{ d: 'M8 14 H56 V50 H8 Z' }, { d: 'M8 22 H56' }, { d: 'M8 42 H56' }, { d: 'M18 14 V22 M30 14 V22 M42 14 V22 M18 42 V50 M30 42 V50 M42 42 V50' }],
  settings: [{ d: circle(32, 32, 8) }, { d: 'M32 8 V16 M32 48 V56 M8 32 H16 M48 32 H56 M15 15 L21 21 M43 43 L49 49 M15 49 L21 43 M43 21 L49 15' }],
  about: [{ d: circle(32, 32, 23) }, { d: 'M32 29 V45' }, { d: 'M32 20 V21' }],
  new: [{ d: 'M32 12 V52' }, { d: 'M12 32 H52' }],
  open: [{ d: 'M8 18 H26 L31 24 H56 V50 H8 Z' }],
  save: [{ d: 'M12 10 H44 L54 20 V54 H12 Z' }, { d: 'M20 10 V24 H42 V10' }, { d: 'M20 54 V38 H44 V54' }],
  remove: [{ d: 'M18 18 L46 46' }, { d: 'M46 18 L18 46' }],
  import: [{ d: 'M32 8 V38' }, { d: 'M20 26 L32 38 L44 26' }, { d: 'M10 42 V54 H54 V42' }],
  export: [{ d: 'M32 40 V8' }, { d: 'M20 20 L32 8 L44 20' }, { d: 'M10 30 V54 H54 V30' }],
  folder: [{ d: 'M8 16 H26 L31 22 H56 V50 H8 Z' }],
  drive: [{ d: 'M8 22 H56 V44 H8 Z' }, { d: 'M44 33 H48' }],
  up: [{ d: 'M32 52 V14' }, { d: 'M18 28 L32 14 L46 28' }],
  video: [{ d: 'M8 18 H42 V46 H8 Z' }, { d: 'M42 28 L56 20 V44 L42 36' }],
  audio: [{ d: 'M26 46 V14 L50 9 V40' }, { d: circle(20, 46, 6) }, { d: circle(44, 40, 6) }],
  image: [{ d: 'M8 12 H56 V52 H8 Z' }, { d: 'M8 44 L24 30 L36 40 L44 33 L56 44' }, { d: circle(42, 22, 4) }],
  file: [{ d: 'M16 8 H38 L48 18 V56 H16 Z' }, { d: 'M38 8 V18 H48' }],
  play: [{ d: 'M20 12 L52 32 L20 52 Z', fill: true }],
  pause: [{ d: 'M18 12 H28 V52 H18 Z', fill: true }, { d: 'M36 12 H46 V52 H36 Z', fill: true }],
  stepBack: [{ d: 'M46 14 L24 32 L46 50 Z', fill: true }, { d: 'M18 14 V50' }],
  stepForward: [{ d: 'M18 14 L40 32 L18 50 Z', fill: true }, { d: 'M46 14 V50' }],
  toStart: [{ d: 'M14 12 V52' }, { d: 'M52 14 L22 32 L52 50 Z', fill: true }],
  toEnd: [{ d: 'M50 12 V52' }, { d: 'M12 14 L42 32 L12 50 Z', fill: true }],
  warning: [{ d: 'M32 8 L58 54 H6 Z' }, { d: 'M32 24 V38' }, { d: 'M32 46 V47' }],
  find: [{ d: circle(27, 27, 15) }, { d: 'M38 38 L54 54' }],
  split: [{ d: 'M32 6 V58' }, { d: 'M8 20 H24 V44 H8' }, { d: 'M56 20 H40 V44 H56' }],
  undo: [{ d: 'M22 14 L10 26 L22 38' }, { d: 'M10 26 H40 A14 14 0 0 1 40 54 H26' }],
  redo: [{ d: 'M42 14 L54 26 L42 38' }, { d: 'M54 26 H24 A14 14 0 0 0 24 54 H38' }],
  zoomIn: [{ d: circle(27, 27, 15) }, { d: 'M38 38 L54 54' }, { d: 'M20 27 H34 M27 20 V34' }],
  zoomOut: [{ d: circle(27, 27, 15) }, { d: 'M38 38 L54 54' }, { d: 'M20 27 H34' }],
  fit: [{ d: 'M8 32 H56' }, { d: 'M18 22 L8 32 L18 42' }, { d: 'M46 22 L56 32 L46 42' }],
  snap: [{ d: 'M16 10 V34 A16 16 0 0 0 48 34 V10' }, { d: 'M28 10 V34 A4 4 0 0 0 36 34 V10' }, { d: 'M16 18 H28 M36 18 H48' }],
  link: [{ d: 'M28 22 H18 A10 10 0 0 0 18 42 H28' }, { d: 'M36 22 H46 A10 10 0 0 1 46 42 H36' }, { d: 'M24 32 H40' }],
  volume: [{ d: 'M8 24 H18 L32 12 V52 L18 40 H8 Z' }, { d: 'M40 24 A10 10 0 0 1 40 40' }, { d: 'M46 16 A20 20 0 0 1 46 48' }],
  muted: [{ d: 'M8 24 H18 L32 12 V52 L18 40 H8 Z' }, { d: 'M40 24 L56 40 M56 24 L40 40' }],
  mixer: [{ d: 'M16 10 V54 M32 10 V54 M48 10 V54' }, { d: 'M10 38 H22 M26 20 H38 M42 30 H54' }],
  fade: [{ d: 'M8 52 C24 52 28 12 56 12' }, { d: 'M8 52 H56' }],
  keyboard: [{ d: 'M6 18 H58 V46 H6 Z' }, { d: 'M14 26 H16 M22 26 H24 M30 26 H32 M38 26 H40 M46 26 H48 M14 32 H16 M46 32 H48 M20 39 H44' }],
  lock: [{ d: 'M14 30 H50 V56 H14 Z' }, { d: 'M22 30 V20 A10 10 0 0 1 42 20 V30' }, { d: 'M32 40 V46' }],
  unlock: [{ d: 'M14 30 H50 V56 H14 Z' }, { d: 'M22 30 V20 A10 10 0 0 1 41 16' }, { d: 'M32 40 V46' }],
  eye: [{ d: 'M6 32 C16 16 48 16 58 32 C48 48 16 48 6 32 Z' }, { d: circle(32, 32, 7), fill: true }],
  eyeOff: [{ d: 'M6 32 C16 16 48 16 58 32 C48 48 16 48 6 32 Z' }, { d: 'M12 52 L52 12' }],
  solo: [{ d: 'M12 40 V32 A20 20 0 0 1 52 32 V40' }, { d: 'M12 38 H20 V54 H12 Z' }, { d: 'M44 38 H52 V54 H44 Z' }],
  crop: [{ d: 'M18 6 V46 H58' }, { d: 'M6 18 H46 V58' }],
  envelope: [{ d: 'M6 46 H20 L42 18 H58' }, { d: circle(20, 46, 5), fill: true }, { d: circle(42, 18, 5), fill: true }],
  safe: [{ d: 'M6 10 H58 V54 H6 Z' }, { d: 'M14 18 H50 V46 H14 Z' }],
  /** Before and after: a frame split down the middle. */
  compare: [{ d: 'M6 12 H58 V52 H6 Z' }, { d: 'M32 6 V58' }, { d: 'M12 46 L26 22', }, { d: 'M38 22 H52 M38 34 H52 M38 46 H52' }],
  /** Colour: three overlapping circles. */
  colour: [{ d: circle(32, 22, 13) }, { d: circle(23, 38, 13) }, { d: circle(41, 38, 13) }],
  scopes: [{ d: 'M8 10 H56 V54 H8 Z' }, { d: 'M14 44 C22 44 24 22 32 22 C40 22 42 36 50 36' }],
  /** Captions: a screen with two lines of text near its bottom. */
  captions: [{ d: 'M8 14 H56 V50 H8 Z' }, { d: 'M16 32 H34' }, { d: 'M40 32 H48' }, { d: 'M16 41 H26' }, { d: 'M32 41 H48' }],
  /** LUT: a cube. */
  lut: [{ d: 'M32 6 L56 19 V45 L32 58 L8 45 V19 Z' }, { d: 'M8 19 L32 32 L56 19' }, { d: 'M32 32 V58' }],
  title: [{ d: 'M10 12 H54' }, { d: 'M32 12 V52' }, { d: 'M24 52 H40' }],
  transition: [{ d: 'M6 14 H38 V50 H6 Z' }, { d: 'M26 14 H58 V50 H26 Z' }],
  tDissolve: [{ d: 'M6 10 H40 V40 H6 Z' }, { d: 'M24 24 H58 V54 H24 Z' }],
  tDip: [{ d: 'M6 18 H24 V46 H6 Z' }, { d: 'M40 18 H58 V46 H40 Z' }, { d: circle(32, 32, 5), fill: true }],
  tWipe: [{ d: 'M8 12 H56 V52 H8 Z' }, { d: 'M28 12 V52' }, { d: 'M34 32 H50 M44 26 L50 32 L44 38' }],
  tPush: [{ d: 'M4 16 H30 V48 H4 Z' }, { d: 'M34 16 H60 V48 H34 Z' }, { d: 'M10 32 H24 M18 26 L24 32 L18 38' }],
  grid: [{ d: 'M8 8 H56 V56 H8 Z' }, { d: 'M24 8 V56 M40 8 V56 M8 24 H56 M8 40 H56' }],
  more: [{ d: circle(14, 32, 3), fill: true }, { d: circle(32, 32, 3), fill: true }, { d: circle(50, 32, 3), fill: true }],
} satisfies Record<string, IconShape[]>;

export type IconName = keyof typeof PATHS;
