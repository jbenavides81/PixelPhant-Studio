import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { SettingsStore } from '../../src/main/settingsStore';
import { addRecent, applyChange, DEFAULT_SETTINGS, MAX_RECENT, previewGain, removeRecent, validateSettings } from '../../src/shared/settings';

describe('settings', () => {
  it('starts with Megalopolis, default text, recent projects on, autosave every minute and a 5 GB cache', () => {
    expect(DEFAULT_SETTINGS).toMatchObject({ theme: 'megalopolis', textSize: 'default', rememberRecent: true, autosaveMinutes: 1, cacheLimitGb: 5 });
  });

  it('keeps good values and replaces bad ones with defaults, one by one', () => {
    const { settings, problems } = validateSettings({ theme: 'void', textSize: 'huge', autosaveMinutes: 3, cacheLimitGb: 10, recentProjects: ['C:\\a.pphant', 5] });
    expect(settings.theme).toBe('void');
    expect(settings.textSize).toBe('default');
    expect(settings.autosaveMinutes).toBe(1);
    expect(settings.cacheLimitGb).toBe(10);
    expect(settings.recentProjects).toEqual([]);
    expect(problems.sort()).toEqual(['autosaveMinutes', 'recentProjects', 'textSize']);
  });

  it('something that is not a list of values gives the defaults', () => {
    expect(validateSettings('nonsense').settings).toEqual(DEFAULT_SETTINGS);
    expect(validateSettings([1, 2]).problems.length).toBe(1);
  });

  it('recent projects: newest first, no duplicates (ignoring case), at most 10', () => {
    let list: string[] = [];
    for (let i = 0; i < 12; i++) list = addRecent(list, `C:\\p${i}.pphant`);
    expect(list.length).toBe(MAX_RECENT);
    expect(list[0]).toBe('C:\\p11.pphant');
    list = addRecent(list, 'c:\\P5.PPHANT');
    expect(list.filter((p) => p.toLowerCase() === 'c:\\p5.pphant').length).toBe(1);
    expect(list[0]).toBe('c:\\P5.PPHANT');
    expect(removeRecent(list, 'C:\\p5.pphant')).not.toContain('c:\\P5.PPHANT');
  });

  it('turning recent projects off clears the list', () => {
    const on = { ...DEFAULT_SETTINGS, recentProjects: ['C:\\a.pphant'] };
    expect(applyChange(on, { rememberRecent: false }).recentProjects).toEqual([]);
  });

  it('the Settings screen can only change what it shows', () => {
    const next = applyChange(DEFAULT_SETTINGS, { theme: 'mask', recentProjects: ['C:\\sneaky.pphant'] } as never);
    expect(next.theme).toBe('mask');
    expect(next.recentProjects).toEqual([]);
  });

  it('preview volume: 100% and not muted by default, kept between 0 and 100, and remembered', () => {
    expect(DEFAULT_SETTINGS.previewVolume).toBe(100);
    expect(DEFAULT_SETTINGS.previewMuted).toBe(false);
    expect(applyChange(DEFAULT_SETTINGS, { previewVolume: 40, previewMuted: true })).toMatchObject({ previewVolume: 40, previewMuted: true });
    const { settings, problems } = validateSettings({ previewVolume: 150, previewMuted: 'yes' });
    expect(settings.previewVolume).toBe(100);
    expect(settings.previewMuted).toBe(false);
    expect(problems).toEqual(['previewVolume', 'previewMuted']);
    expect(validateSettings({ previewVolume: -1 }).settings.previewVolume).toBe(100);
  });

  it('preview gain: full at 100%, silent at 0% or muted, and a square curve between', () => {
    expect(previewGain(100, false)).toBe(1);
    expect(previewGain(0, false)).toBe(0);
    expect(previewGain(100, true)).toBe(0);
    expect(previewGain(50, false)).toBeCloseTo(0.25);
    expect(previewGain(250, false)).toBe(1);
  });
});

describe('the settings file', () => {
  it('a damaged file is set aside, never deleted, and defaults are used with a message', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'pixelphant-unit-'));
    writeFileSync(path.join(dir, 'settings.json'), '{ "theme": "void", oops');
    const store = new SettingsStore(dir, () => new Date('2026-11-22T10:00:00Z'));
    expect(store.get().theme).toBe('megalopolis');
    expect(store.notice).toContain("couldn't be read");
    const aside = readdirSync(dir).find((f) => f.startsWith('settings.damaged-'))!;
    expect(readFileSync(path.join(dir, aside), 'utf8')).toBe('{ "theme": "void", oops');
  });

  it('saves and reads back', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'pixelphant-unit-'));
    new SettingsStore(dir).set({ ...DEFAULT_SETTINGS, theme: 'eclipse', textSize: 'large' });
    const again = new SettingsStore(dir);
    expect(again.get()).toMatchObject({ theme: 'eclipse', textSize: 'large' });
    expect(again.notice).toBeNull();
  });
  it('keeps the timeline height, and falls back to the usual height on bad values', () => {
    expect(DEFAULT_SETTINGS.timelineHeight).toBe(0);
    expect(applyChange(DEFAULT_SETTINGS, { timelineHeight: 420 }).timelineHeight).toBe(420);
    const { settings, problems } = validateSettings({ timelineHeight: -5 });
    expect(settings.timelineHeight).toBe(0);
    expect(problems).toEqual(['timelineHeight']);
    expect(validateSettings({ timelineHeight: 12.5 }).problems).toEqual(['timelineHeight']);
  });
});
