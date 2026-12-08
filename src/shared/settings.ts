import { z } from 'zod';
import { BACKUPS_KEEP_CHOICES, DEFAULT_BACKUPS_KEEP } from './backups';
import { DEFAULT_THEME, PRESETS, type TextSize, type ThemeId } from './themes';

// settings.json, checked with zod when it's read (Phase 0 plan, section 7). Anything missing or
// invalid falls back to its default, field by field, and is listed in `problems`.

export const MAX_RECENT = 10;
export const AUTOSAVE_MINUTES = [1, 2, 5, 10] as const;
export const MAX_TIMELINE_HEIGHT = 10000;
export const CACHE_LIMIT_GB = [1, 2, 5, 10, 20] as const;

export interface Settings {
  version: 1;
  theme: ThemeId;
  textSize: TextSize;
  rememberRecent: boolean;
  /** Project files, most recent first. Paths only. */
  recentProjects: string[];
  autosaveMinutes: (typeof AUTOSAVE_MINUTES)[number];
  cacheLimitGb: (typeof CACHE_LIMIT_GB)[number];
  /** Where exports go by default. Empty: the project file's folder. */
  exportFolder: string;
  /** The Explorer tab's last folder. Forgotten with the recent projects. */
  explorerFolder: string;
  /** How loud the preview plays, 0 to 100 (%). Only what you hear while editing, never the export. */
  previewVolume: number;
  previewMuted: boolean;
  /** The timeline's height in pixels, set with the bar above it. 0: its usual height. */
  timelineHeight: number;
  /** True once the first-time note on adding envelope points has been seen. */
  envelopeHintSeen: boolean;
  /** Make preview copies of footage bigger than 1080p by themselves (stop 2g). */
  previewCopies: boolean;
  /** How sharp the timeline's preview is drawn: smaller is smoother on slower PCs. Never the export. */
  previewQuality: PreviewQuality;
  /** Keep a copy of each project in `backupFolder` each time it's saved with changes (stop 4a). Off at first. */
  backupsOn: boolean;
  /** The folder the backups go in (a "PixelPhant Studio backups" folder is made inside it). Empty: none chosen. */
  backupFolder: string;
  /** How many copies of each project are kept. */
  backupsKeep: (typeof BACKUPS_KEEP_CHOICES)[number];
}

export type PreviewQuality = 'full' | 'half' | 'quarter';
export const PREVIEW_QUALITIES: readonly { id: PreviewQuality; label: string; scale: number }[] = [
  { id: 'full', label: 'Full', scale: 1 },
  { id: 'half', label: 'Half', scale: 0.5 },
  { id: 'quarter', label: 'Quarter', scale: 0.25 },
];

export const DEFAULT_SETTINGS: Settings = {
  version: 1,
  theme: DEFAULT_THEME,
  textSize: 'default',
  rememberRecent: true,
  recentProjects: [],
  autosaveMinutes: 1,
  cacheLimitGb: 5,
  exportFolder: '',
  explorerFolder: '',
  previewVolume: 100,
  previewMuted: false,
  timelineHeight: 0,
  envelopeHintSeen: false,
  previewCopies: true,
  previewQuality: 'full',
  backupsOn: false,
  backupFolder: '',
  backupsKeep: DEFAULT_BACKUPS_KEEP,
};

const THEME_IDS = [...PRESETS.map((p) => p.id), 'system'] as unknown as [ThemeId, ...ThemeId[]];
const path = z.string().min(1).max(4096);

const FIELDS = {
  theme: z.enum(THEME_IDS),
  textSize: z.enum(['small', 'default', 'large']),
  rememberRecent: z.boolean(),
  recentProjects: z.array(path),
  autosaveMinutes: z.union(AUTOSAVE_MINUTES.map((n) => z.literal(n)) as [z.ZodLiteral<1>, ...z.ZodLiteral<number>[]]),
  cacheLimitGb: z.union(CACHE_LIMIT_GB.map((n) => z.literal(n)) as [z.ZodLiteral<1>, ...z.ZodLiteral<number>[]]),
  exportFolder: z.string().max(4096),
  explorerFolder: z.string().max(4096),
  previewVolume: z.number().int().min(0).max(100),
  previewMuted: z.boolean(),
  timelineHeight: z.number().int().min(0).max(MAX_TIMELINE_HEIGHT),
  envelopeHintSeen: z.boolean(),
  previewCopies: z.boolean(),
  previewQuality: z.enum(['full', 'half', 'quarter']),
  backupsOn: z.boolean(),
  backupFolder: z.string().max(4096),
  backupsKeep: z.union(BACKUPS_KEEP_CHOICES.map((n) => z.literal(n)) as [z.ZodLiteral<5>, ...z.ZodLiteral<number>[]]),
} as const;

type Field = keyof typeof FIELDS;

export function validateSettings(raw: unknown): { settings: Settings; problems: string[] } {
  const settings: Settings = { ...DEFAULT_SETTINGS, recentProjects: [] };
  const problems: string[] = [];
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { settings, problems: ['the settings were not a list of values'] };
  }
  const r = raw as Record<string, unknown>;
  for (const key of Object.keys(FIELDS) as Field[]) {
    if (r[key] === undefined) continue;
    const parsed = FIELDS[key].safeParse(r[key]);
    if (parsed.success) (settings as unknown as Record<string, unknown>)[key] = parsed.data;
    else problems.push(key);
  }
  settings.recentProjects = dedupePaths(settings.recentProjects).slice(0, MAX_RECENT);
  // Backups need a folder.
  if (!settings.backupFolder) settings.backupsOn = false;
  if (!settings.rememberRecent) {
    settings.recentProjects = [];
    settings.explorerFolder = '';
  }
  return { settings, problems };
}

/** Windows paths are case-insensitive. */
export function samePath(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

function dedupePaths(paths: string[]): string[] {
  const out: string[] = [];
  for (const p of paths) if (!out.some((q) => samePath(p, q))) out.push(p);
  return out;
}

/** Puts `path` first in the list, without duplicates, keeping at most MAX_RECENT. */
export function addRecent(list: readonly string[], path: string): string[] {
  return [path, ...list.filter((p) => !samePath(p, path))].slice(0, MAX_RECENT);
}

export function removeRecent(list: readonly string[], path: string): string[] {
  return list.filter((p) => !samePath(p, path));
}

export type SettingsChange = Partial<
  Pick<Settings, 'theme' | 'textSize' | 'rememberRecent' | 'autosaveMinutes' | 'cacheLimitGb' | 'previewVolume' | 'previewMuted' | 'timelineHeight' | 'envelopeHintSeen' | 'previewCopies' | 'previewQuality' | 'backupsOn' | 'backupsKeep'>
>;

/** How loud the preview is, as a gain. The slider follows a square curve, so it feels even to the ear. */
export function previewGain(volume: number, muted: boolean): number {
  if (muted) return 0;
  const v = Math.min(100, Math.max(0, volume)) / 100;
  return v * v;
}

/** Applies a change from the Settings screen or the preview's volume. Turning recent projects off also clears the list, and the Explorer tab's last folder. */
export function applyChange(current: Settings, change: SettingsChange): Settings {
  const allowed = ['theme', 'textSize', 'rememberRecent', 'autosaveMinutes', 'cacheLimitGb', 'previewVolume', 'previewMuted', 'timelineHeight', 'envelopeHintSeen', 'previewCopies', 'previewQuality', 'backupsOn', 'backupsKeep'] as const;
  const picked = Object.fromEntries(allowed.filter((k) => change[k] !== undefined).map((k) => [k, change[k]]));
  return validateSettings({ ...current, ...picked }).settings;
}
