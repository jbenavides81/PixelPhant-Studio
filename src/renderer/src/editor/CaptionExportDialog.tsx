import { useState } from 'react';
import { writeCaptions, type CaptionFormat } from '../../../shared/captionFiles';
import { exportableCaptionTracks, languageName, trackCues } from '../../../shared/captions';
import { fileName } from '../../../shared/media';
import type { Project } from '../../../shared/project';
import { trackName } from '../../../shared/tracks';
import { Dialog } from '../components/Dialog';

const api = window.pixelphant;

/**
 * Captions > Export captions (stop 3e, docs/Plan_Phase3.md section 3.4): one caption track written as
 * an SRT or WebVTT file, without making a video. Its times are from the start of the timeline.
 */
export function CaptionExportDialog({ project, projectPath, name, onClose }: { project: Project; projectPath: string | null; name: string; onClose: () => void }) {
  const choices = exportableCaptionTracks(project);
  const [trackId, setTrackId] = useState<string | null>(() => (choices.find((t) => !t.hidden) ?? choices[0])?.id ?? null);
  const [format, setFormat] = useState<CaptionFormat>('srt');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const track = choices.find((t) => t.id === trackId) ?? null;
  const count = track ? trackCues(project, track.id).length : 0;

  const save = async () => {
    if (!track) return;
    setBusy(true);
    setProblem(null);
    // "My film.en.srt" when the track has a language, so players can tell which it is.
    const base = track.language ? `${name}.${track.language}` : name;
    const r = await api.saveCaptions(projectPath, base, format, writeCaptions(trackCues(project, track.id), format));
    setBusy(false);
    if (r.ok) setSaved(r.path);
    else if (r.reason === 'failed') setProblem(r.message);
  };

  return (
    <Dialog title="Export captions" onCancel={onClose} testId="caption-export-dialog">
      {choices.length === 0 ? (
        <>
          <p>There are no captions to export. Add a caption (Ctrl+Shift+K) or import a caption file (Ctrl+Shift+I) first.</p>
          <div className="pp-dialog-buttons">
            <button type="button" className="pp-button pp-primary" onClick={onClose}>
              Close
            </button>
          </div>
        </>
      ) : saved ? (
        <>
          <p data-testid="caption-export-done">Exported {fileName(saved)}.</p>
          <p className="pp-muted pp-ellipsis" title={saved}>
            {saved}
          </p>
          <div className="pp-dialog-buttons">
            <button type="button" className="pp-button" onClick={() => void api.showExport(saved)}>
              Show in folder
            </button>
            <button type="button" className="pp-button pp-primary" onClick={onClose} autoFocus>
              Close
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="pp-muted">A caption file of one caption track, with its times from the start of the timeline. No video is made.</p>
          <fieldset className="pp-section">
            <legend className="pp-strong">Captions</legend>
            <label className="pp-field">
              <span>Caption track</span>
              <select value={trackId ?? ''} data-testid="caption-export-track" onChange={(e) => setTrackId(e.target.value)}>
                {choices.map((t) => (
                  <option key={t.id} value={t.id}>
                    {trackName(project, t)}
                    {t.language ? ` (${languageName(t.language)})` : ''}
                    {t.hidden ? ', hidden in the preview' : ''}
                  </option>
                ))}
              </select>
            </label>
            {track && (
              <p className="pp-muted" data-testid="caption-export-count">
                {count === 1 ? '1 caption' : `${count} captions`}. Bold and slanted text is kept.
              </p>
            )}
          </fieldset>
          <fieldset className="pp-section">
            <legend className="pp-strong">Kind of file</legend>
            <div className="pp-stack">
              <label className="pp-choice">
                <input type="radio" name="caption-format" checked={format === 'srt'} data-testid="caption-export-srt" onChange={() => setFormat('srt')} />
                SRT (.srt)
                <span className="pp-muted">(most players and websites take it)</span>
              </label>
              <label className="pp-choice">
                <input type="radio" name="caption-format" checked={format === 'vtt'} data-testid="caption-export-vtt" onChange={() => setFormat('vtt')} />
                WebVTT (.vtt)
                <span className="pp-muted">(for web pages)</span>
              </label>
            </div>
          </fieldset>
          {problem && (
            <p className="pp-warning" role="alert">
              {problem}
            </p>
          )}
          <div className="pp-dialog-buttons">
            <button type="button" className="pp-button" onClick={onClose}>
              Cancel
            </button>
            <button type="button" className="pp-button pp-primary" disabled={!track || busy} onClick={() => void save()} data-testid="caption-export-save">
              Export…
            </button>
          </div>
        </>
      )}
    </Dialog>
  );
}
