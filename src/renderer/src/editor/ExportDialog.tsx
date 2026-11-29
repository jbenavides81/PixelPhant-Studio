import { useEffect, useMemo, useRef, useState } from 'react';
import type { ExportSuggestion } from '../../../shared/api';
import { writeCaptions } from '../../../shared/captionFiles';
import { exportableCaptionTracks, languageName, trackCues } from '../../../shared/captions';
import { trackName } from '../../../shared/tracks';
import {
  captionFileFor,
  durationText,
  EXPORT_FORMATS,
  exportSettings,
  extensionOf,
  FIXED_PRESETS,
  matchLabel,
  outputFrames,
  presetsFor,
  timeLeftSeconds,
  timeLeftText,
  type ExportFormat,
  type ExportPresetId,
} from '../../../shared/exportPlan';
import { fileName } from '../../../shared/media';
import type { Project } from '../../../shared/project';
import { allClips } from '../../../shared/timeline';
import { lutsUsed } from '../../../shared/projectMedia';
import { Dialog } from '../components/Dialog';
import { encoderFor, runExport, type ExportOutcome, type ExportProgress } from '../media/exporter';

const api = window.pixelphant;

/** Whether each format and preset can be made, and where: by `${format} ${preset}`. */
type Encoders = Partial<Record<string, 'hardware' | 'software' | null>>;

type Phase = { step: 'setup' } | { step: 'running'; progress: ExportProgress | null } | { step: 'done'; outcome: Extract<ExportOutcome, { ok: true }> } | { step: 'failed'; message: string };

const encoderKey = (format: ExportFormat, preset: ExportPresetId) => `${format} ${preset}`;

/** File > Export (Ctrl+E): the kind of file, its size and frame rate, where it goes, then progress and Cancel. */
export function ExportDialog({
  project,
  projectPath,
  name,
  ready,
  forceSoftware,
  onClose,
}: {
  project: Project;
  projectPath: string | null;
  name: string;
  ready: Set<string>;
  forceSoftware: boolean;
  onClose: () => void;
}) {
  const [preset, setPreset] = useState<ExportPresetId>('match');
  // MP4 by default: it plays everywhere (stop 2h).
  const [format, setFormat] = useState<ExportFormat>('mp4');
  const [target, setTarget] = useState<ExportSuggestion | null>(null);
  const [encoders, setEncoders] = useState<Encoders | null>(null);
  const [phase, setPhase] = useState<Phase>({ step: 'setup' });
  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  // Captions (stop 3e): one caption track, burned into the picture, written next to the video as
  // an .srt file, or both. The file is chosen at first, as it leaves the picture as it is.
  const captionChoices = useMemo(() => exportableCaptionTracks(project), [project]);
  const [captionTrack, setCaptionTrack] = useState<string | null>(() => (captionChoices.find((t) => !t.hidden) ?? captionChoices[0])?.id ?? null);
  const [burnCaptions, setBurnCaptions] = useState(false);
  const [captionFile, setCaptionFile] = useState(captionChoices.length > 0);
  const chosenCaptions = captionChoices.some((t) => t.id === captionTrack) ? captionTrack : null;

  useEffect(() => {
    void api.suggestExport(projectPath, name).then(setTarget);
    void (async () => {
      const found: Encoders = {};
      for (const f of EXPORT_FORMATS) for (const id of presetsFor(f.id)) found[encoderKey(f.id, id)] = await encoderFor(exportSettings(project, id, f.id), forceSoftware);
      setEncoders(found);
    })();
    // Once, when the dialog opens.
  }, []);

  // Files used on the timeline that can't be read now (offline, changed or still being checked).
  const missing = useMemo(() => {
    const names = new Set<string>();
    for (const c of allClips(project)) {
      if (!c.media || ready.has(c.media)) continue;
      const m = project.media.find((x) => x.id === c.media);
      names.add(m ? fileName(m.path) : 'a file that was removed');
    }
    // LUTs (stop 3b): exporting waits for each one used to be found, as for media.
    for (const id of lutsUsed(project, { shownOnly: true })) {
      if (ready.has(id)) continue;
      const m = project.media.find((x) => x.id === id);
      names.add(m ? fileName(m.path) : 'a LUT that was removed');
    }
    return [...names];
  }, [project, ready]);

  const settings = exportSettings(project, preset, format);
  const encoder = encoders?.[encoderKey(format, settings.preset)];
  const frames = outputFrames(project, settings.frameRate);
  const running = phase.step === 'running';

  const change = async () => {
    const chosen = await api.chooseExport(target?.path ?? '', extensionOf(format));
    if (chosen) setTarget(chosen);
  };

  /** Another kind of file: the same name, with its extension (.mp4 or .webm). */
  const chooseFormat = async (next: ExportFormat) => {
    setFormat(next);
    // HEVC is MP4 only: in WebM, 4K is the same size.
    if (next !== 'mp4' && preset === '4k30-hevc') setPreset('4k30');
    if (!target || extensionOf(next) === extensionOf(format)) return;
    const moved = await api.retargetExport(target.path, extensionOf(next));
    if (moved) setTarget(moved);
  };

  const start = async () => {
    if (!target || !encoder) return;
    setProblem(null);
    setNote(null);
    const captionText = chosenCaptions && captionFile ? writeCaptions(trackCues(project, chosenCaptions), 'srt') : undefined;
    const begun = await api.beginExport(target.path, project.media.map((m) => m.path), captionText);
    if (!begun.ok) {
      if (begun.reason === 'failed') setProblem(begun.message);
      return;
    }
    const controller = new AbortController();
    abort.current = controller;
    setPhase({ step: 'running', progress: null });
    const outcome = await runExport({
      project,
      ready,
      settings,
      job: begun.job,
      encoder,
      burnCaptions: chosenCaptions && burnCaptions ? chosenCaptions : null,
      signal: controller.signal,
      onProgress: (progress) => setPhase((p) => (p.step === 'running' ? { step: 'running', progress } : p)),
    });
    abort.current = null;
    if (outcome.ok) setPhase({ step: 'done', outcome });
    else if (outcome.cancelled) {
      setPhase({ step: 'setup' });
      setNote('The export was cancelled. Nothing was saved.');
    }
    else setPhase({ step: 'failed', message: outcome.message });
  };

  const cancel = () => {
    if (abort.current) abort.current.abort();
    else onClose();
  };

  // Closing the editor or the project while exporting stops the export.
  useEffect(() => () => abort.current?.abort(), []);

  const label = (id: ExportPresetId) => (id === 'match' ? matchLabel(project) : FIXED_PRESETS.find((p) => p.id === id)!.label);
  const offered = presetsFor(format).filter((id) => (id === '4k30-hevc' ? encoders?.[encoderKey(format, id)] === 'hardware' : true));
  const can = (id: ExportPresetId) => encoders === null || !!encoders[encoderKey(format, id)];

  return (
    <Dialog title="Export the video" onCancel={cancel} testId="export-dialog" wide>
      {phase.step === 'setup' && (
        <>
          <p className="pp-muted">A video file of the timeline, as it plays. Your media files aren't changed.</p>
          <fieldset className="pp-section">
            <legend className="pp-strong">Kind of file</legend>
            <div className="pp-stack">
              {EXPORT_FORMATS.map((f) => (
                <label key={f.id} className="pp-choice">
                  <input type="radio" name="export-format" value={f.id} checked={format === f.id} data-testid={`export-format-${f.id}`} onChange={() => void chooseFormat(f.id)} />
                  {f.label}
                  <span className="pp-muted">({f.help})</span>
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset className="pp-section">
            <legend className="pp-strong">Size and frame rate</legend>
            <div className="pp-stack">
              {offered.map((id) => (
                <label key={id} className="pp-choice">
                  <input type="radio" name="export-preset" value={id} checked={settings.preset === id} onChange={() => setPreset(id)} disabled={!can(id)} />
                  {label(id)}
                  {!can(id) && <span className="pp-muted">(this PC can't make this one)</span>}
                </label>
              ))}
            </div>
          </fieldset>
          {captionChoices.length > 0 && (
            <fieldset className="pp-section" data-testid="export-captions">
              <legend className="pp-strong">Captions</legend>
              <div className="pp-stack">
                <label className="pp-field">
                  <span>Caption track</span>
                  <select value={chosenCaptions ?? ''} data-testid="export-caption-track" onChange={(e) => setCaptionTrack(e.target.value)}>
                    {captionChoices.map((t) => (
                      <option key={t.id} value={t.id}>
                        {trackName(project, t)}
                        {t.language ? ` (${languageName(t.language)})` : ''}
                        {t.hidden ? ', hidden in the preview' : ''}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="pp-choice">
                  <input type="checkbox" checked={burnCaptions} data-testid="export-burn-captions" onChange={(e) => setBurnCaptions(e.target.checked)} />
                  Burned into the picture
                  <span className="pp-muted">(they show everywhere, and can't be turned off)</span>
                </label>
                <label className="pp-choice">
                  <input type="checkbox" checked={captionFile} data-testid="export-caption-file" onChange={(e) => setCaptionFile(e.target.checked)} />
                  As a separate file, {target ? fileName(captionFileFor(target.path)) : 'an .srt file'}
                  <span className="pp-muted">(players and websites show it when captions are turned on)</span>
                </label>
              </div>
              {captionFile && target?.captionsExist && (
                <p className="pp-warning" data-testid="export-captions-exist">
                  A caption file with this name is already there. You'll be asked before it's replaced.
                </p>
              )}
            </fieldset>
          )}
          <fieldset className="pp-section">
            <legend className="pp-strong">Save as</legend>
            <div className="pp-export-target">
              <span className="pp-ellipsis" data-testid="export-path" title={target?.path ?? ''}>
                {target?.path ?? '…'}
              </span>
              <button type="button" className="pp-button" onClick={() => void change()}>
                Change…
              </button>
            </div>
            {target?.exists && (
              <p className="pp-warning" data-testid="export-exists">
                A file with this name is already there. You'll be asked before it's replaced.
              </p>
            )}
          </fieldset>
          <p className="pp-muted" data-testid="export-summary">
            {frames.toLocaleString()} frames, {durationText((frames * settings.frameRate.den * 1000) / settings.frameRate.num)} long.
            {encoder === 'hardware' ? ' Made on the graphics card.' : encoder === 'software' ? ' Made on the processor (slower).' : ''}
          </p>
          {missing.length > 0 && (
            <div className="pp-warning" data-testid="export-missing">
              <p>These files on the timeline can't be read now, so the export can't start. Find them in Project media first:</p>
              <ul className="pp-plain-list">
                {missing.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            </div>
          )}
          {note && (
            <p className="pp-muted" data-testid="export-note">
              {note}
            </p>
          )}
          {problem && (
            <p className="pp-warning" role="alert">
              {problem}
            </p>
          )}
          <div className="pp-dialog-buttons">
            <button type="button" className="pp-button" onClick={onClose}>
              Cancel
            </button>
            <button type="button" className="pp-button pp-primary" disabled={!target || !encoder || missing.length > 0} onClick={() => void start()}>
              Export
            </button>
          </div>
        </>
      )}
      {running && (
        <>
          <p data-testid="export-progress-text">
            {phase.progress ? `Exporting: frame ${phase.progress.frame.toLocaleString()} of ${phase.progress.total.toLocaleString()}` : 'Starting the export…'}
          </p>
          <div
            className="pp-progress"
            role="progressbar"
            aria-label="Export progress"
            aria-valuemin={0}
            aria-valuemax={frames}
            aria-valuenow={phase.progress?.frame ?? 0}
            data-testid="export-progress"
          >
            <div className="pp-progress-done" style={{ width: `${((phase.progress?.frame ?? 0) / Math.max(1, frames)) * 100}%` }} />
          </div>
          <p
            className="pp-muted"
            data-testid="export-time-left"
            data-seconds={phase.progress ? (timeLeftSeconds(phase.progress.frame, phase.progress.total, phase.progress.elapsedMs)?.toFixed(1) ?? '') : ''}
          >
            {(phase.progress && timeLeftText(phase.progress.frame, phase.progress.total, phase.progress.elapsedMs)) ?? 'Working out the time left…'}
          </p>
          <p className="pp-muted pp-ellipsis" title={target?.path}>
            To {target?.path}
          </p>
          <div className="pp-dialog-buttons">
            {/* Focus moves here, so Escape and Enter work while it runs. */}
            <button type="button" className="pp-button" onClick={cancel} autoFocus>
              Cancel the export
            </button>
          </div>
        </>
      )}
      {phase.step === 'done' && (
        <>
          <p data-testid="export-done">
            Exported {fileName(phase.outcome.path)}
            {phase.outcome.captions?.ok ? ` and its captions, ${fileName(phase.outcome.captions.path)}` : ''}.
          </p>
          {phase.outcome.captions && !phase.outcome.captions.ok && (
            <p className="pp-warning" role="alert" data-testid="export-captions-failed">
              {phase.outcome.captions.message}
            </p>
          )}
          <p className="pp-muted">
            {(phase.outcome.bytes / 1024 / 1024).toFixed(1)} MB, {phase.outcome.frames.toLocaleString()} frames, made in {durationText(phase.outcome.ms)} on the{' '}
            {phase.outcome.hardware ? 'graphics card' : 'processor'}.
          </p>
          <p className="pp-muted pp-ellipsis" title={phase.outcome.path}>
            {phase.outcome.path}
          </p>
          <div className="pp-dialog-buttons">
            <button type="button" className="pp-button" onClick={() => void api.showExport(phase.outcome.path)}>
              Show in folder
            </button>
            <button type="button" className="pp-button pp-primary" onClick={onClose} autoFocus>
              Close
            </button>
          </div>
        </>
      )}
      {phase.step === 'failed' && (
        <>
          <p className="pp-warning" role="alert" data-testid="export-failed">
            {phase.message}
          </p>
          <div className="pp-dialog-buttons">
            <button type="button" className="pp-button" onClick={() => setPhase({ step: 'setup' })}>
              Back
            </button>
            <button type="button" className="pp-button pp-primary" onClick={onClose} autoFocus>
              Close
            </button>
          </div>
        </>
      )}
    </Dialog>
  );
}
