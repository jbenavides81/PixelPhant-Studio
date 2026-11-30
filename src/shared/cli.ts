// Rendering from the command line (stop 4b, docs/Plan_Phase4.md section 4):
//   pixelphant --render "My film.pphant" --out "My film.mp4"
// Which words start it, what they ask for, and the help. Plain functions with no Electron, so the
// unit tests can check every case. The render itself is src/main/cli.ts and
// src/renderer/src/cli/render.ts, with the same export code as File > Export.
import { parseArgs } from 'node:util';
import type { ExportFormat, ExportPresetId } from './exportPlan';

/** Exit codes, for scripts. */
export const EXIT = {
  /** Made. */
  done: 0,
  /** The words couldn't be followed. */
  usage: 1,
  /** A problem with a file: the project, its media, or where the video goes. */
  file: 2,
  /** The export couldn't be made, or stopped. */
  failed: 3,
} as const;

export const PRESET_WORDS: Record<string, ExportPresetId> = {
  project: 'match',
  '1080p30': '1080p30',
  '1080p60': '1080p60',
  '4k30': '4k30',
  '4k30-hevc': '4k30-hevc',
};
export const KIND_WORDS: Record<string, ExportFormat> = { mp4: 'mp4', 'webm-vp9': 'webm-vp9', 'webm-av1': 'webm-av1' };

export interface RenderRequest {
  project: string;
  /** Where the video goes; missing: next to the project, named after it. */
  out?: string;
  preset: ExportPresetId;
  kind: ExportFormat;
  /** A caption track's name, burned into the picture. */
  burn?: string;
  /** A caption track's name, written as an .srt file next to the video. */
  captionFile?: string;
  /** Replace the video (and its .srt) if they're already there. */
  replace: boolean;
}

export type CliCommand = { name: 'help' } | { name: 'version' } | { name: 'render'; request: RenderRequest };
export type CliParsed = { ok: true; command: CliCommand } | { ok: false; error: string };

/**
 * The words given after the program, when they ask for the command line; otherwise null and the
 * app opens as usual. Electron's own switches (added by tools such as test runners) are skipped.
 * In development, the word after the program is the app's folder. pixelphant.cmd starts with
 * --cli, so a mistyped word gets a message, not the app's window.
 */
export function cliWords(argv: readonly string[], defaultApp: boolean): string[] | null {
  const words = argv.filter((w) => !/^--(inspect|remote-debugging-port)(=|$)/.test(w)).slice(defaultApp ? 2 : 1);
  const first = words[0];
  if (first === '--cli') return words.slice(1);
  if (first === '--render' || first === '--version' || first === '--help' || first === '/?') return words;
  return null;
}

export function parseCli(words: readonly string[]): CliParsed {
  if (words.length === 0 || words.includes('--help') || words.includes('-h') || words.includes('/?')) return { ok: true, command: { name: 'help' } };
  if (words.length === 1 && words[0] === '--version') return { ok: true, command: { name: 'version' } };
  let values: Record<string, string | boolean | undefined>;
  let positionals: string[];
  try {
    const parsed = parseArgs({
      args: [...words],
      allowPositionals: true,
      strict: true,
      options: {
        render: { type: 'string' },
        out: { type: 'string', short: 'o' },
        preset: { type: 'string' },
        kind: { type: 'string' },
        captions: { type: 'string' },
        'caption-file': { type: 'string' },
        replace: { type: 'boolean' },
        version: { type: 'boolean' },
      },
    });
    values = parsed.values;
    positionals = parsed.positionals;
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    const unknown = /Unknown option '([^']+)'/.exec(message);
    if (unknown) return { ok: false, error: `"${unknown[1]}" isn't one of the choices.` };
    const missing = /Option '(?:-\w, )?(--[\w-]+)[^']*' argument missing/.exec(message);
    if (missing) return { ok: false, error: `${missing[1]} needs a value after it.` };
    return { ok: false, error: "The words couldn't be read." };
  }
  if (positionals.length) return { ok: false, error: `"${positionals[0]}" isn't one of the choices. Put a project after --render, and the video's name after --out, in quotes if they have spaces.` };
  if (values.version) return { ok: true, command: { name: 'version' } };
  const project = values.render;
  if (typeof project !== 'string' || !project.trim()) return { ok: false, error: 'Say which project to render: --render "My film.pphant".' };
  const presetWord = typeof values.preset === 'string' ? values.preset.toLowerCase() : 'project';
  const preset = PRESET_WORDS[presetWord];
  if (!preset) return { ok: false, error: `--preset must be one of: ${Object.keys(PRESET_WORDS).join(', ')}.` };
  const kindWord = typeof values.kind === 'string' ? values.kind.toLowerCase() : 'mp4';
  const kind = KIND_WORDS[kindWord];
  if (!kind) return { ok: false, error: `--kind must be one of: ${Object.keys(KIND_WORDS).join(', ')}.` };
  if (preset === '4k30-hevc' && kind !== 'mp4') return { ok: false, error: 'The 4k30-hevc preset is for MP4 only.' };
  const out = typeof values.out === 'string' ? values.out : undefined;
  if (out !== undefined) {
    const ext = /\.([^.\\/]+)$/.exec(out)?.[1]?.toLowerCase();
    const want = kind === 'mp4' ? 'mp4' : 'webm';
    if (ext !== want) return { ok: false, error: `--out must end in .${want} for --kind ${kindWord}.` };
  }
  const request: RenderRequest = { project, preset, kind, replace: values.replace === true };
  if (out !== undefined) request.out = out;
  if (typeof values.captions === 'string') request.burn = values.captions;
  if (typeof values['caption-file'] === 'string') request.captionFile = values['caption-file'];
  return { ok: true, command: { name: 'render', request } };
}

export const CLI_HELP = `PixelPhant Studio: render a project to a video file, without opening the window.

  pixelphant --render "My film.pphant" [--out "My film.mp4"] [choices]

Choices:
  --out FILE             Where the video goes. Without it, next to the project, named after it.
  --preset NAME          project (the project's own size and frame rate; the usual),
                         1080p30, 1080p60, 4k30, or 4k30-hevc (MP4 only, where the PC
                         can make HEVC).
  --kind NAME            mp4 (H.264 and AAC; the usual), webm-vp9 or webm-av1 (Opus sound).
  --captions TRACK       Burn this caption track into the picture (its name on the timeline).
  --caption-file TRACK   Write this caption track as an .srt file next to the video.
  --replace              Replace the video (and its .srt) if they're already there. Without it,
                         nothing is ever replaced.
  --help                 This help.
  --version              The version.

It uses the same export as File > Export, so the video is the same. It makes no network
requests, only ever reads the project and its media, and writes the video as "<name>.partial"
until it's finished.

Exit codes: 0 made; 1 the words couldn't be followed; 2 a problem with a file (the project, its
media, or where the video goes); 3 the video couldn't be made.`;
