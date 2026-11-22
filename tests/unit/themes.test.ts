import { describe, expect, it } from 'vitest';
import { contrastPairs, contrastRatio, cssVariables, PRESETS, presetFor, THEME_CHOICES } from '../../src/shared/themes';

describe('contrast (BC6 rules: 4.5:1 text, 3:1 outlines and marks)', () => {
  it('matches known WCAG values', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrastRatio('#D6F3F5', '#05090B')).toBeCloseTo(17.14, 2);
    expect(contrastRatio('#4A848C', '#0D181C')).toBeCloseTo(4.27, 2);
  });

  for (const preset of PRESETS) {
    it(`${preset.name}: every pairing passes`, () => {
      const failures = contrastPairs(preset.tokens)
        .filter(([, fg, bg, min]) => contrastRatio(fg, bg) < min)
        .map(([label, fg, bg, min]) => `${label}: ${contrastRatio(fg, bg).toFixed(2)} (needs ${min})`);
      expect(failures).toEqual([]);
    });
  }

  it('checks 18 pairings on each of the 9 presets', () => {
    expect(PRESETS.length).toBe(9);
    expect(contrastPairs(PRESETS[0].tokens).length).toBe(18);
  });
});

describe('presets', () => {
  it("BC6's 7 presets, Megalopolis and High Contrast, in order, plus Match system", () => {
    expect(THEME_CHOICES.map((t) => t.id)).toEqual([
      'graphite',
      'void',
      'signal',
      'eclipse',
      'neon-district',
      'mask',
      'emergence',
      'megalopolis',
      'high-contrast',
      'system',
    ]);
  });

  it("keeps BC6's values exactly (spot checks from BC6 Business Manager's themes.ts)", () => {
    const t = (id: string) => PRESETS.find((p) => p.id === id)!.tokens;
    expect([t('graphite').bg, t('graphite').accent]).toEqual(['#1B1D20', '#8FA9C4']);
    expect([t('void').accent, t('void').link]).toEqual(['#00E5FF', '#C9CED6']);
    expect([t('signal').surface, t('signal').accent]).toEqual(['#2A2A2A', '#5290FF']);
    expect([t('eclipse').bg, t('eclipse').accent]).toEqual(['#1A1020', '#FFB45C']);
    expect([t('neon-district').accent, t('neon-district').secondary]).toEqual(['#FF5FA2', '#35D6FF']);
    expect([t('mask').bg, t('mask').danger]).toEqual(['#F2F2F2', '#B3261E']);
    expect([t('emergence').accent, t('emergence').borderStrong]).toEqual(['#17778F', '#768D95']);
    expect([t('high-contrast').accent, t('high-contrast').danger]).toEqual(['#FFFF00', '#FF8080']);
  });

  it("Megalopolis uses the Phase 0 plan's values", () => {
    const m = PRESETS.find((p) => p.id === 'megalopolis')!.tokens;
    expect(m).toEqual({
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
    });
  });

  it('every preset defines every token as a #RRGGBB colour', () => {
    const keys = Object.keys(PRESETS[0].tokens).sort();
    for (const p of PRESETS) {
      expect(Object.keys(p.tokens).sort()).toEqual(keys);
      for (const v of Object.values(p.tokens)) expect(v).toMatch(/^#[0-9A-F]{6}$/);
    }
  });

  it('Match system uses Graphite in dark mode and Mask in light mode, as BC6 does', () => {
    expect(presetFor('system', true).id).toBe('graphite');
    expect(presetFor('system', false).id).toBe('mask');
    expect(presetFor('megalopolis', false).id).toBe('megalopolis');
  });

  it('turns token names into CSS variable names', () => {
    const vars = cssVariables(PRESETS[0].tokens);
    expect(vars['--pp-bg']).toBe('#1B1D20');
    expect(vars['--pp-on-accent']).toBe('#111214');
    expect(vars['--pp-border-strong']).toBe('#6E7276');
  });
});
