// The only file in the app's screens allowed to contain colour values (the style-guard test
// enforces it). Every screen uses these through CSS variables named --pp-<token>.
//
// BC6's 7 presets and High Contrast, their token names and the contrast check are the BC6 app
// kit's (src/kit/themes.ts), copied exactly from BC6 Business Manager (Phase 0 plan, section 2).
// Megalopolis is PixelPhantΩ Studio's own preset (Phase 0 plan, section 8).
import { BC6_PRESETS, cssVariables as kitCssVariables, SYSTEM_PRESETS, type Bc6PresetId, type ThemePreset as KitThemePreset, type ThemeTokens } from '../kit/themes';

export { contrastPairs, contrastRatio, luminance, type ThemeTokens } from '../kit/themes';

export type PresetId = Bc6PresetId | 'megalopolis';
export type ThemeId = PresetId | 'system';
export type ThemePreset = KitThemePreset<PresetId>;

const MEGALOPOLIS: ThemePreset = {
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
};

/** BC6's presets, with Megalopolis before High Contrast. */
export const PRESETS: readonly ThemePreset[] = [
  ...BC6_PRESETS.filter((p) => p.id !== 'high-contrast'),
  MEGALOPOLIS,
  ...BC6_PRESETS.filter((p) => p.id === 'high-contrast'),
];

export const DEFAULT_THEME: ThemeId = 'megalopolis';

export const THEME_CHOICES: readonly { id: ThemeId; name: string; description: string }[] = [
  ...PRESETS.map(({ id, name, description }) => ({ id, name, description })),
  { id: 'system', name: 'Match system', description: 'Graphite or Mask, following Windows' },
];

/** "Match system" uses Graphite in dark mode and Mask in light mode, as BC6 does. */
export function presetFor(theme: ThemeId, systemPrefersDark: boolean): ThemePreset {
  const id: PresetId = theme === 'system' ? SYSTEM_PRESETS[systemPrefersDark ? 'dark' : 'light'] : theme;
  return PRESETS.find((p) => p.id === id) ?? PRESETS[0];
}

/** CSS custom properties for a preset, e.g. { '--pp-bg': '#05090B', '--pp-on-accent': ... } */
export function cssVariables(tokens: ThemeTokens): Record<string, string> {
  return kitCssVariables(tokens, 'pp');
}

export type TextSize = 'small' | 'default' | 'large';
/** BC6's three text sizes. */
export const TEXT_SIZE_PX: Record<TextSize, number> = { small: 14, default: 16, large: 18 };
