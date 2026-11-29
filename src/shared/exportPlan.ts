// Export (Resonance, stop 1e; Phase 0 plan, section 11): the presets, and how a project's
// timeline becomes the frames and sound of a file. Pure functions, shared by the export and its
// tests. Stop 2h (docs/Plan_Phase2.md section 2.8) adds WebM, with VP9 or AV1 video and Opus
// sound, at the same sizes; MP4 (H.264 and AAC) stays the default, as it plays everywhere.
import type { FrameRate, Project } from './project';
import { frameRateText } from './project';
import { timelineEnd } from './timeline';

export type ExportCodec = 'avc' | 'hevc' | 'vp9' | 'av1';
export type ExportPresetId = 'match' | '1080p30' | '1080p60' | '4k30' | '4k30-hevc';
export type ExportFormat = 'mp4' | 'webm-vp9' | 'webm-av1';
export type ExportContainer = 'mp4' | 'webm';

/** The kinds of file, in the order they're offered. MP4 is the default. */
export const EXPORT_FORMATS: readonly { id: ExportFormat; label: string; help: string; container: ExportContainer }[] = [
  { id: 'mp4', label: 'MP4: H.264 video and AAC sound', help: 'plays everywhere', container: 'mp4' },
  { id: 'webm-vp9', label: 'WebM: VP9 video and Opus sound', help: 'plays in web browsers, and is free of patent fees', container: 'webm' },
  { id: 'webm-av1', label: 'WebM: AV1 video and Opus sound', help: 'smaller files than VP9 at the same quality, but slower to make', container: 'webm' },
];

/** How much of H.264's bitrate each codec needs for about the same quality. */
const BITRATE_SHARE: Record<ExportCodec, number> = { avc: 1, hevc: 1, vp9: 0.7, av1: 0.5 };
/** Opus sounds as good as AAC at a lower bitrate. */
export const OPUS_BITRATE = 160_000;

export interface ExportSettings {
  format: ExportFormat;
  container: ExportContainer;
  audioCodec: 'aac' | 'opus';
  preset: ExportPresetId;
  width: number;
  height: number;
  frameRate: FrameRate;
  codec: ExportCodec;
  /** Bits a second. */
  videoBitrate: number;
  audioBitrate: number;
  sampleRate: number;
}

export const AUDIO_BITRATE = 192_000;
export const SAMPLE_RATE = 48_000;
/** A keyframe every 2 seconds: easy to scrub and to cut again in other editors. */
export const KEYFRAME_SECONDS = 2;

interface FixedPreset {
  id: Exclude<ExportPresetId, 'match'>;
  label: string;
  width: number;
  height: number;
  frameRate: FrameRate;
  codec: ExportCodec;
  videoBitrate: number;
}

/** The presets with a fixed size (Phase 0 plan, section 11). The HEVC one is offered only where the PC can make it. */
export const FIXED_PRESETS: readonly FixedPreset[] = [
  { id: '1080p30', label: '1080p, 30 frames a second', width: 1920, height: 1080, frameRate: { num: 30, den: 1 }, codec: 'avc', videoBitrate: 16_000_000 },
  { id: '1080p60', label: '1080p, 60 frames a second', width: 1920, height: 1080, frameRate: { num: 60, den: 1 }, codec: 'avc', videoBitrate: 24_000_000 },
  { id: '4k30', label: '4K, 30 frames a second', width: 3840, height: 2160, frameRate: { num: 30, den: 1 }, codec: 'avc', videoBitrate: 45_000_000 },
  { id: '4k30-hevc', label: '4K, 30 frames a second, HEVC (smaller files)', width: 3840, height: 2160, frameRate: { num: 30, den: 1 }, codec: 'hevc', videoBitrate: 30_000_000 },
];

/**
 * A bitrate for any size and frame rate: 16 Mbit/s for 1080p30, growing a little slower than
 * the number of pixels a second (4K30 comes to 45 Mbit/s, as its preset).
 */
export function bitrateFor(width: number, height: number, frameRate: FrameRate): number {
  const load = (width * height * (frameRate.num / frameRate.den)) / (1920 * 1080 * 30);
  const bits = 16_000_000 * load ** 0.75;
  return Math.round(Math.min(100_000_000, Math.max(2_000_000, bits)) / 100_000) * 100_000;
}

/** The presets offered with a format: HEVC only goes in MP4. */
export function presetsFor(format: ExportFormat): ExportPresetId[] {
  return ['match', ...FIXED_PRESETS.map((p) => p.id).filter((id) => format === 'mp4' || id !== '4k30-hevc')];
}

export function exportSettings(project: Project, preset: ExportPresetId, format: ExportFormat = 'mp4'): ExportSettings {
  const webm = format !== 'mp4';
  // HEVC is MP4 only: in WebM, the 4K preset.
  const id = webm && preset === '4k30-hevc' ? '4k30' : preset;
  const codec: ExportCodec | null = format === 'webm-vp9' ? 'vp9' : format === 'webm-av1' ? 'av1' : null;
  const base = {
    format,
    container: (webm ? 'webm' : 'mp4') as ExportContainer,
    audioCodec: (webm ? 'opus' : 'aac') as 'aac' | 'opus',
    audioBitrate: webm ? OPUS_BITRATE : AUDIO_BITRATE,
    sampleRate: SAMPLE_RATE,
  };
  const fixed = FIXED_PRESETS.find((p) => p.id === id);
  const share = (c: ExportCodec, bits: number) => Math.round((bits * BITRATE_SHARE[c]) / 100_000) * 100_000;
  if (fixed) {
    const c = codec ?? fixed.codec;
    return { ...base, preset: id, width: fixed.width, height: fixed.height, frameRate: { ...fixed.frameRate }, codec: c, videoBitrate: share(c, fixed.videoBitrate) };
  }
  const s = project.settings;
  // H.264 needs an even width and height (and so do the others, in practice).
  const width = s.width - (s.width % 2);
  const height = s.height - (s.height % 2);
  const c = codec ?? 'avc';
  return { ...base, preset: 'match', width, height, frameRate: { ...s.frameRate }, codec: c, videoBitrate: share(c, bitrateFor(width, height, s.frameRate)) };
}

/** A format's file extension, without the dot. */
export const extensionOf = (format: ExportFormat) => (format === 'mp4' ? 'mp4' : 'webm');

/** "Same as the project (1920 × 1080, 30 frames a second)". */
export function matchLabel(project: Project): string {
  const s = project.settings;
  return `Same as the project (${s.width} × ${s.height}, ${frameRateText(s.frameRate)} frames a second)`;
}

/** How many frames the file has: as long as the timeline, at the export's frame rate. */
export function outputFrames(project: Project, rate: FrameRate): number {
  const end = timelineEnd(project);
  const p = project.settings.frameRate;
  // end / (p.num / p.den) seconds, times rate.num / rate.den frames a second, in whole numbers.
  const top = end * p.den * rate.num;
  const bottom = p.num * rate.den;
  return Math.max(0, Math.ceil(top / bottom - 1e-9));
}

/** The timeline frame showing at output frame n (they differ when the export's frame rate does). */
export function timelineFrameFor(n: number, project: Project, rate: FrameRate): number {
  const p = project.settings.frameRate;
  return Math.floor((n * rate.den * p.num) / (rate.num * p.den) + 1e-9);
}

/** Output frame n's start, in seconds. */
export function frameTime(n: number, rate: FrameRate): number {
  return (n * rate.den) / rate.num;
}

/** How many sound samples the file has: exactly as long as its pictures. */
export function outputSamples(frames: number, rate: FrameRate, sampleRate = SAMPLE_RATE): number {
  return Math.round((frames * rate.den * sampleRate) / rate.num);
}

const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

/**
 * A file name Windows accepts, from a project's name: characters Windows doesn't allow become
 * "-", and trailing dots and spaces go. Everything else stays, including spaces, Ω and & ( ) ;.
 */
export function exportFileName(projectName: string, extension: 'mp4' | 'webm' | 'srt' | 'vtt' = 'mp4'): string {
  let base = projectName
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
    .replace(/[. ]+$/, '')
    .trim();
  if (!base || RESERVED.test(base)) base = base ? `${base} video` : 'Untitled project';
  return `${base.slice(0, 200)}.${extension}`;
}

/** The caption file written next to an exported video (stop 3e): the same name, ending .srt. */
export function captionFileFor(videoPath: string): string {
  return videoPath.replace(/\.(mp4|webm)$/i, '') + '.srt';
}

/** A chosen caption file name with its extension (.srt or .vtt): added if it has neither, swapped if it has the other. */
export function withCaptionExtension(filePath: string, extension: 'srt' | 'vtt'): string {
  if (filePath.toLowerCase().endsWith(`.${extension}`)) return filePath;
  const swapped = filePath.replace(/\.(srt|vtt)$/i, `.${extension}`);
  return swapped !== filePath ? swapped : `${filePath}.${extension}`;
}

/** Adds .mp4 if a chosen name doesn't end with it. */
export function withMp4(filePath: string): string {
  return withExtension(filePath, 'mp4');
}

/** A chosen name with the format's extension: added if it has none of ours, swapped if it has the other one. */
export function withExtension(filePath: string, extension: 'mp4' | 'webm'): string {
  if (filePath.toLowerCase().endsWith(`.${extension}`)) return filePath;
  const swapped = filePath.replace(/\.(mp4|webm)$/i, `.${extension}`);
  return swapped !== filePath ? swapped : `${filePath}.${extension}`;
}

/** Seconds left, from the speed so far. Null until there's enough to tell. */
export function timeLeftSeconds(done: number, total: number, elapsedMs: number): number | null {
  if (done < 10 || elapsedMs < 1500 || done >= total) return null;
  return ((total - done) * elapsedMs) / done / 1000;
}

/** "About 2 minutes left", from the speed so far. Null until there's enough to tell. */
export function timeLeftText(done: number, total: number, elapsedMs: number): string | null {
  const seconds = timeLeftSeconds(done, total, elapsedMs);
  if (seconds === null) return null;
  if (seconds < 10) return 'A few seconds left';
  if (seconds < 50) return `About ${Math.ceil(seconds / 10) * 10} seconds left`;
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return minutes === 1 ? 'About a minute left' : `About ${minutes} minutes left`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return `About ${hours} hour${hours === 1 ? '' : 's'}${rest ? ` ${rest} minute${rest === 1 ? '' : 's'}` : ''} left`;
}

/** "1 min 12 s", "45 s". */
export function durationText(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ${s % 60} s`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
}
