// The only file in the app's screens allowed to contain colour values (the style-guard test
// enforces it). Every screen uses these through CSS variables named --pp-<token>.
//
// BC6 Business Manager's 7 presets and High Contrast are copied exactly from its
// src/shared/themes.ts, with its token names (Phase 0 plan, section 2). Megalopolis is
// PixelPhantΩ Studio's own preset (Phase 0 plan, section 8).

export type PresetId =
  | 'graphite'
  | 'void'
  | 'signal'
  | 'eclipse'
  | 'neon-district'
  | 'mask'
  | 'emergence'
  | 'megalopolis'
  | 'high-contrast';
export type ThemeId = PresetId | 'system';

export interface ThemeTokens {
  bg: string;
  surface: string;
  text: string;
  muted: string;
  /** Active nav item and primary button fill. */
  accent: string;
  /** Label colour on top of the accent fill. */
  onAccent: string;
  /** Link text (links are also always underlined). */
  link: string;
  /** Keyboard focus ring. */
  focus: string;
  /** Charts and secondary marks only. */
  secondary: string;
  /** Quiet dividers between sections. */
  border: string;
  /** Outlines of inputs and other controls (needs 3:1). */
  borderStrong: string;
  warning: string;
  danger: string;
}

export interface ThemePreset {
  id: PresetId;
  name: string;
  description: string;
  scheme: 'dark' | 'light';
  tokens: ThemeTokens;
}

export const PRESETS: readonly ThemePreset[] = [
  {
    id: 'graphite',
    name: 'Graphite',
    description: 'Soft light text on charcoal',
    scheme: 'dark',
    tokens: {
      bg: '#1B1D20',
      surface: '#26282B',
      text: '#E6E9EC',
      muted: '#95989B',
      accent: '#8FA9C4',
      onAccent: '#111214',
      link: '#8FA9C4',
      focus: '#8FA9C4',
      secondary: '#D4B483',
      border: '#34373B',
      borderStrong: '#6E7276',
      warning: '#E5C07B',
      danger: '#F28B82',
    },
  },
  {
    id: 'void',
    name: 'Void',
    description: 'The quietest: near-black with one cyan accent',
    scheme: 'dark',
    tokens: {
      bg: '#050507',
      surface: '#101014',
      text: '#C9CED6',
      muted: '#81848A',
      accent: '#00E5FF',
      onAccent: '#000000',
      link: '#C9CED6',
      focus: '#C9CED6',
      secondary: '#7C8CFF',
      border: '#1E1E24',
      borderStrong: '#646770',
      warning: '#E3C565',
      danger: '#FF8A80',
    },
  },
  {
    id: 'signal',
    name: 'Signal',
    description: 'Black with a bright blue accent',
    scheme: 'dark',
    tokens: {
      bg: '#000000',
      surface: '#2A2A2A',
      text: '#F2F4F7',
      muted: '#A3A4A6',
      accent: '#5290FF',
      onAccent: '#000000',
      link: '#5290FF',
      focus: '#5290FF',
      secondary: '#00E5FF',
      border: '#3A3A3A',
      borderStrong: '#808080',
      warning: '#FFD447',
      danger: '#FF7B72',
    },
  },
  {
    id: 'eclipse',
    name: 'Eclipse',
    description: 'Deep plum with an amber accent',
    scheme: 'dark',
    tokens: {
      bg: '#1A1020',
      surface: '#2A1830',
      text: '#F3E9EE',
      muted: '#A595A3',
      accent: '#FFB45C',
      onAccent: '#1A1020',
      link: '#FFB45C',
      focus: '#FFB45C',
      secondary: '#D9468F',
      border: '#3D2745',
      borderStrong: '#85718A',
      warning: '#F5D76E',
      danger: '#FF8A8A',
    },
  },
  {
    id: 'neon-district',
    name: 'Neon District',
    description: 'Midnight blue with a pink accent',
    scheme: 'dark',
    tokens: {
      bg: '#0D1226',
      surface: '#171E3A',
      text: '#E8ECF8',
      muted: '#959AAE',
      accent: '#FF5FA2',
      onAccent: '#0D1226',
      link: '#FF5FA2',
      focus: '#FF5FA2',
      secondary: '#35D6FF',
      border: '#26305A',
      borderStrong: '#6A7499',
      warning: '#FFD166',
      danger: '#FF8A80',
    },
  },
  {
    id: 'mask',
    name: 'Mask',
    description: 'Black on light grey',
    scheme: 'light',
    tokens: {
      bg: '#F2F2F2',
      surface: '#FFFFFF',
      text: '#111111',
      muted: '#636363',
      accent: '#111111',
      onAccent: '#FFFFFF',
      link: '#111111',
      focus: '#111111',
      secondary: '#5A5A5A',
      border: '#DDDDDD',
      borderStrong: '#858585',
      warning: '#7A4F00',
      danger: '#B3261E',
    },
  },
  {
    id: 'emergence',
    name: 'Emergence',
    description: 'Dark text on pale teal',
    scheme: 'light',
    tokens: {
      bg: '#EAF4F7',
      surface: '#FFFFFF',
      text: '#1E2428',
      muted: '#5C6266',
      accent: '#17778F',
      onAccent: '#FFFFFF',
      link: '#17778F',
      focus: '#17778F',
      secondary: '#1A86A3',
      border: '#D3E3E8',
      borderStrong: '#768D95',
      warning: '#7A4F00',
      danger: '#B3261E',
    },
  },
  {
    id: 'megalopolis',
    name: 'Megalopolis',
    description: 'Teal and cyan on black, hard light',
    scheme: 'dark',
    tokens: {
      bg: '#05090B',
      surface: '#0D181C',
      text: '#D6F3F5',
      muted: '#86A9AE',
      accent: '#1FC8D8',
      onAccent: '#001316',
      link: '#5FE3EE',
      focus: '#5FE3EE',
      secondary: '#F2B45A',
      border: '#16282D',
      borderStrong: '#4A848C',
      warning: '#F2C46D',
      danger: '#FF8A80',
    },
  },
  {
    id: 'high-contrast',
    name: 'High Contrast',
    description: 'White and yellow on black',
    scheme: 'dark',
    tokens: {
      bg: '#000000',
      surface: '#000000',
      text: '#FFFFFF',
      muted: '#E0E0E0',
      accent: '#FFFF00',
      onAccent: '#000000',
      link: '#FFFF00',
      focus: '#FFFF00',
      secondary: '#00FFFF',
      border: '#FFFFFF',
      borderStrong: '#FFFFFF',
      warning: '#FFFF00',
      danger: '#FF8080',
    },
  },
];

export const DEFAULT_THEME: ThemeId = 'megalopolis';

export const THEME_CHOICES: readonly { id: ThemeId; name: string; description: string }[] = [
  ...PRESETS.map(({ id, name, description }) => ({ id, name, description })),
  { id: 'system', name: 'Match system', description: 'Graphite or Mask, following Windows' },
];

/** "Match system" uses Graphite in dark mode and Mask in light mode, as BC6 does. */
export function presetFor(theme: ThemeId, systemPrefersDark: boolean): ThemePreset {
  const id: PresetId = theme === 'system' ? (systemPrefersDark ? 'graphite' : 'mask') : theme;
  return PRESETS.find((p) => p.id === id) ?? PRESETS[0];
}

/** CSS custom properties for a preset, e.g. { '--pp-bg': '#05090B', '--pp-on-accent': ... } */
export function cssVariables(tokens: ThemeTokens): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const [key, value] of Object.entries(tokens)) {
    vars[`--pp-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`] = value;
  }
  return vars;
}

export type TextSize = 'small' | 'default' | 'large';
/** BC6's three text sizes. */
export const TEXT_SIZE_PX: Record<TextSize, number> = { small: 14, default: 16, large: 18 };

// ---- contrast (WCAG 2), as in BC6 ----

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function luminance(hex: string): number {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) throw new Error(`Not a #RRGGBB colour: ${hex}`);
  const [r, g, b] = [m[1], m[2], m[3]].map((h) => channel(parseInt(h, 16)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** WCAG AA: 4.5:1 for text, 3:1 for control outlines, focus rings and marks. BC6's pairs. */
export function contrastPairs(t: ThemeTokens): [string, string, string, number][] {
  return [
    ['text on bg', t.text, t.bg, 4.5],
    ['text on surface', t.text, t.surface, 4.5],
    ['muted on bg', t.muted, t.bg, 4.5],
    ['muted on surface', t.muted, t.surface, 4.5],
    ['link on bg', t.link, t.bg, 4.5],
    ['link on surface', t.link, t.surface, 4.5],
    ['active nav (accent) on bg', t.accent, t.bg, 4.5],
    ['button label on accent', t.onAccent, t.accent, 4.5],
    ['warning on bg', t.warning, t.bg, 4.5],
    ['warning on surface', t.warning, t.surface, 4.5],
    ['danger on bg', t.danger, t.bg, 4.5],
    ['danger on surface', t.danger, t.surface, 4.5],
    ['focus ring on bg', t.focus, t.bg, 3],
    ['focus ring on surface', t.focus, t.surface, 3],
    ['control outline on surface', t.borderStrong, t.surface, 3],
    ['control outline on bg', t.borderStrong, t.bg, 3],
    ['secondary on bg', t.secondary, t.bg, 3],
    ['secondary on surface', t.secondary, t.surface, 3],
  ];
}
