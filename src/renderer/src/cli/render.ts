import { writeCaptions } from '../../../shared/captionFiles';
import { trackCues } from '../../../shared/captions';
import { EXPORT_FORMATS, FIXED_PRESETS, exportSettings, matchLabel, timeLeftText } from '../../../shared/exportPlan';
import { encoderFor, runExport } from '../media/exporter';

// The hidden window's side of rendering from the command line (stop 4b, src/main/cli.ts): the
// same export as File > Export, with the choices made on the command line. It reports how far
// it's got, and how it ended, to the main process, which prints it.

const api = window.pixelphant;

export async function renderFromCommandLine(): Promise<void> {
  const job = await api.cliJob();
  if (!job) return;
  const { project } = job;
  try {
    const settings = exportSettings(project, job.preset, job.format);
    const encoder = await encoderFor(settings, job.software);
    const kind = EXPORT_FORMATS.find((f) => f.id === job.format)!.label;
    const size = job.preset === 'match' ? matchLabel(project) : FIXED_PRESETS.find((p) => p.id === job.preset)!.label;
    if (!encoder) {
      api.cliReport({ type: 'done', ok: false, code: 3, message: `This PC can't make ${kind} at ${size}. Try another --preset or --kind.` });
      return;
    }
    api.cliReport({ type: 'start', line: `${size}, ${kind}, on the ${encoder === 'hardware' ? 'graphics card' : 'processor'}.` });
    const captionText = job.captionFile ? writeCaptions(trackCues(project, job.captionFile), 'srt') : undefined;
    const begun = await api.beginExport(job.target, project.media.map((m) => m.path), captionText);
    if (!begun.ok) {
      api.cliReport({ type: 'done', ok: false, code: 2, message: begun.reason === 'failed' ? begun.message : 'The video is already there. Add --replace to replace it.' });
      return;
    }
    const outcome = await runExport({
      project,
      // The main process found every file the project uses before starting.
      ready: new Set(project.media.map((m) => m.id)),
      settings,
      job: begun.job,
      encoder,
      burnCaptions: job.burnCaptions,
      signal: new AbortController().signal,
      onProgress: (p) => api.cliReport({ type: 'progress', frame: p.frame, total: p.total, left: timeLeftText(p.frame, p.total, p.elapsedMs) }),
    });
    if (outcome.ok) api.cliReport({ type: 'done', ok: true, path: outcome.path, bytes: outcome.bytes, ...(outcome.captions ? { captions: outcome.captions } : {}) });
    else api.cliReport({ type: 'done', ok: false, code: 3, message: outcome.cancelled ? 'The render was stopped. Nothing was saved.' : `The video couldn't be made: ${outcome.message}` });
  } catch (e) {
    api.cliReport({ type: 'done', ok: false, code: 3, message: `The video couldn't be made: ${e instanceof Error ? e.message : String(e)}` });
  }
}
