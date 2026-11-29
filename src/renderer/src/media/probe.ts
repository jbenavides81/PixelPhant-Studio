import { EncodedPacketSink, type InputVideoTrack } from 'mediabunny';
import { frameRateFraction, kindOf, MAX_IMAGE_BYTES, type MediaKind } from '../../../shared/media';
import type { Project } from '../../../shared/project';
import { MediaOpenError, openInput, readWhole } from './source';
import { MAX_LUT_BYTES, parseCube } from '../../../shared/lut';

// Finding out what a media file holds, without changing it: its kind, length, picture size,
// frame rate and codecs, and whether this PC can play it.

export interface MediaInfo {
  kind: MediaKind;
  /** Seconds. Pictures have none. */
  duration: number | null;
  video?: { codec: string; width: number; height: number; frameRate: { num: number; den: number }; variableRate: boolean };
  /** LUTs: which kind, and how many points. */
  lut?: { dimension: '1d' | '3d'; size: number };
  audio?: { codec: string; channels: number; sampleRate: number };
}

export type ProbeResult = { ok: true; info: MediaInfo } | { ok: false; message: string };

const CODEC_NAMES: Record<string, string> = {
  avc: 'H.264',
  hevc: 'HEVC (H.265)',
  vp8: 'VP8',
  vp9: 'VP9',
  av1: 'AV1',
  aac: 'AAC',
  opus: 'Opus',
  mp3: 'MP3',
  vorbis: 'Vorbis',
  flac: 'FLAC',
};

export function codecName(codec: string): string {
  const family = codec.split('.')[0].toLowerCase();
  if (family.startsWith('avc')) return 'H.264';
  if (family.startsWith('hvc') || family.startsWith('hev')) return 'HEVC (H.265)';
  if (family.startsWith('vp09')) return 'VP9';
  if (family.startsWith('av01')) return 'AV1';
  if (family.startsWith('mp4a')) return 'AAC';
  if (family.startsWith('pcm')) return 'WAV (PCM)';
  return CODEC_NAMES[family] ?? codec;
}

export async function probe(path: string): Promise<ProbeResult> {
  const kind = kindOf(path);
  if (!kind) return { ok: false, message: "PixelPhantΩ Studio doesn't read this kind of file." };
  if (kind === 'image') return probeImage(path);
  if (kind === 'lut') return probeLut(path);
  let opened;
  try {
    opened = await openInput(path);
  } catch (error) {
    return { ok: false, message: error instanceof MediaOpenError ? error.message : "This file couldn't be read." };
  }
  try {
    const { input } = opened;
    if (!(await input.canRead().catch(() => false))) {
      return { ok: false, message: "This file isn't a video or sound file PixelPhantΩ Studio can read, or it's damaged." };
    }
    const videoTrack = await input.getPrimaryVideoTrack().catch(() => null);
    const audioTrack = await input.getPrimaryAudioTrack().catch(() => null);
    if (!videoTrack && !audioTrack) return { ok: false, message: 'This file has no picture or sound in it.' };
    const info: MediaInfo = { kind: videoTrack ? 'video' : 'audio', duration: null };
    if (videoTrack) {
      const codec = (await videoTrack.getCodecParameterString().catch(() => null)) ?? String(videoTrack.codec ?? 'unknown');
      if (!(await videoTrack.canDecode().catch(() => false))) {
        return { ok: false, message: `This video's format (${codecName(codec)}) isn't supported yet, so it can't be added.` };
      }
      const timing = await frameTiming(videoTrack);
      info.video = {
        codec,
        width: videoTrack.displayWidth,
        height: videoTrack.displayHeight,
        frameRate: frameRateFraction(timing.fps ?? (await videoTrack.computePacketStats(120)).averagePacketRate),
        variableRate: timing.variable,
      };
    }
    if (audioTrack) {
      const codec = (await audioTrack.getCodecParameterString().catch(() => null)) ?? String(audioTrack.codec ?? 'unknown');
      if (await audioTrack.canDecode().catch(() => false)) {
        info.audio = { codec, channels: audioTrack.numberOfChannels, sampleRate: audioTrack.sampleRate };
      } else if (!videoTrack) {
        return { ok: false, message: `This sound's format (${codecName(codec)}) isn't supported yet, so it can't be added.` };
      }
    }
    info.duration = await input.computeDuration();
    if (!(info.duration > 0)) return { ok: false, message: 'This file is empty or damaged: it has no length.' };
    // A file cut short (a copy or recording that didn't finish) can still have a complete index
    // at its start. Reading the very last frame and sound shows whether the data is all there.
    const incomplete = { ok: false as const, message: "This file is incomplete: it ends before its last frame. It may not have finished copying or recording, so it can't be added." };
    for (const track of [videoTrack, audioTrack]) {
      if (!track) continue;
      try {
        const last = await new EncodedPacketSink(track).getPacket(Infinity);
        if (!last || last.data.length === 0 || last.data.length !== last.byteLength) return incomplete;
      } catch {
        return incomplete;
      }
    }
    return { ok: true, info };
  } catch {
    return { ok: false, message: "This file is damaged, so it can't be added. The file hasn't been changed." };
  } finally {
    await opened.close();
  }
}

/**
 * The frame rate from the usual gap between the first 120 frames (the median, so one odd gap
 * doesn't matter), and whether the gaps vary: phones and screen recordings often record at a
 * variable frame rate.
 */
export async function frameTiming(track: InputVideoTrack): Promise<{ fps: number | null; variable: boolean }> {
  try {
    const times: number[] = [];
    for await (const p of new EncodedPacketSink(track).packets(undefined, undefined, { metadataOnly: true })) {
      times.push(p.timestamp);
      if (times.length >= 120) break;
    }
    times.sort((a, b) => a - b);
    const gaps = times
      .slice(1)
      .map((t, i) => t - times[i])
      .filter((g) => g > 0);
    if (gaps.length < 2) return { fps: null, variable: false };
    const sorted = [...gaps].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    return { fps: 1 / median, variable: sorted[sorted.length - 1] - sorted[0] > 0.002 };
  } catch {
    return { fps: null, variable: false };
  }
}

async function probeImage(path: string): Promise<ProbeResult> {
  try {
    const bitmap = await createImageBitmap(new Blob([(await readWhole(path, MAX_IMAGE_BYTES)) as Uint8Array<ArrayBuffer>]));
    const info: MediaInfo = { kind: 'image', duration: null, video: { codec: 'picture', width: bitmap.width, height: bitmap.height, frameRate: { num: 30, den: 1 }, variableRate: false } };
    bitmap.close();
    return { ok: true, info };
  } catch (error) {
    return { ok: false, message: error instanceof MediaOpenError ? error.message : "This picture couldn't be read. It may be damaged." };
  }
}

async function probeLut(path: string): Promise<ProbeResult> {
  try {
    const r = parseCube(await readWhole(path, MAX_LUT_BYTES, 'This LUT file is too big to be a LUT (the most is 100 MB).'));
    if (!r.ok) return r;
    return { ok: true, info: { kind: 'lut', duration: null, lut: { dimension: r.lut.dimension, size: r.lut.size } } };
  } catch (error) {
    return { ok: false, message: error instanceof MediaOpenError ? error.message : "This LUT file couldn't be read." };
  }
}

/** The project's record of a newly imported file. */
export function mediaEntry(id: string, path: string, size: number, modified: string, fp: string, info: MediaInfo): Project['media'][number] {
  return {
    id,
    kind: info.kind,
    path,
    relativePath: '',
    size,
    modified,
    fingerprint: fp,
    duration: info.duration,
    ...(info.video && info.kind !== 'image'
      ? {
          video: {
            codec: info.video.codec,
            width: info.video.width,
            height: info.video.height,
            frameRate: info.video.frameRate,
            ...(info.video.variableRate ? { variableRate: true } : {}),
          },
        }
      : info.kind === 'image' && info.video
        ? { video: { codec: 'picture', width: info.video.width, height: info.video.height, frameRate: { num: 30, den: 1 } } }
        : {}),
    ...(info.audio ? { audio: info.audio } : {}),
    ...(info.lut ? { lut: info.lut } : {}),
  };
}
