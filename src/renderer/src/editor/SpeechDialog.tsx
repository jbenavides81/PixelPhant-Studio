import { useState } from 'react';
import { CAPTION_LANGUAGES } from '../../../shared/captions';
import { fileName } from '../../../shared/media';
import type { Project } from '../../../shared/project';
import { clockText, SPEECH_LANGUAGES } from '../../../shared/speech';
import { findClip, mediaOf } from '../../../shared/timeline';
import { Dialog } from '../components/Dialog';
import { speechSpan, type SpeechProgress, type SpeechSource } from '../media/speech';

/** A sound clip's name in the dialog: its file's name. */
function clipName(p: Project, clipId: string): string {
  const c = findClip(p, clipId)?.clip;
  const m = c ? mediaOf(p, c) : undefined;
  return m ? fileName(m.path) : 'the clip';
}

/**
 * Make captions from speech (stop 3f, docs/Plan_Phase3.md section 4.1): what to listen to (the
 * timeline's mix, or one sound clip) and the language (found by itself, or chosen). Starting it
 * closes this window; the work goes on while you keep working (SpeechStrip, below).
 */
export function SpeechDialog({ project, clipId, onStart, onCancel }: { project: Project; clipId?: string; onStart: (source: SpeechSource, language: string | null) => void; onCancel: () => void }) {
  const [kind, setKind] = useState<'mix' | 'clip'>(clipId ? 'clip' : 'mix');
  const [language, setLanguage] = useState('');
  const source: SpeechSource = kind === 'clip' && clipId ? { kind: 'clip', clipId } : { kind: 'mix' };
  const span = speechSpan(project, source);
  const seconds = span ? span.end - span.start : 0;
  // Measured on the build PC: about a fifth as long as the sound (docs/Plan_Phase3.md section 5).
  const minutes = Math.max(1, Math.round(seconds / 5 / 60));
  return (
    <Dialog title="Make captions from speech" onCancel={onCancel} testId="speech-dialog">
      <p className="pp-muted">The speech is turned into captions on a new caption track. It all happens on this PC: nothing is sent anywhere.</p>
      <fieldset className="pp-section">
        <legend className="pp-strong">Listen to</legend>
        <div className="pp-stack">
          <label className="pp-choice">
            <input type="radio" name="speech-source" checked={kind === 'mix'} data-testid="speech-mix" onChange={() => setKind('mix')} />
            The timeline's mix
            <span className="pp-muted">(what you hear)</span>
          </label>
          {clipId && (
            <label className="pp-choice">
              <input type="radio" name="speech-source" checked={kind === 'clip'} data-testid="speech-clip" onChange={() => setKind('clip')} />
              Only this clip, {clipName(project, clipId)}
            </label>
          )}
        </div>
        {span && (
          <p className="pp-muted" data-testid="speech-length">
            {clockText(seconds)} of sound. It takes about {minutes === 1 ? 'a minute' : `${minutes} minutes`}, and you can keep working meanwhile.
          </p>
        )}
      </fieldset>
      <fieldset className="pp-section">
        <legend className="pp-strong">Language</legend>
        <label className="pp-field">
          <span>Spoken in</span>
          <select value={language} data-testid="speech-language" onChange={(e) => setLanguage(e.target.value)}>
            <option value="">Find it by itself</option>
            {CAPTION_LANGUAGES.filter((l) => (SPEECH_LANGUAGES as readonly string[]).includes(l.id)).map((l) => (
              <option key={l.id} value={l.id}>
                {l.label}
              </option>
            ))}
          </select>
        </label>
      </fieldset>
      <p className="pp-muted">Speech to text makes mistakes, especially with names, so check the captions afterwards. The reading speed marks help.</p>
      <div className="pp-dialog-buttons">
        <button type="button" className="pp-button" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="pp-button pp-primary" disabled={!span} onClick={() => onStart(source, language || null)} data-testid="speech-start">
          Start
        </button>
      </div>
    </Dialog>
  );
}

const STAGES: Record<SpeechProgress['stage'], string> = {
  mixing: 'Gathering the sound',
  loading: 'Starting speech to text',
  listening: 'Listening',
};

/** The work going on, under the timeline's toolbar: how far it's got, and Cancel. */
export function SpeechStrip({ progress, onCancel }: { progress: SpeechProgress; onCancel: () => void }) {
  const share = progress.total > 0 ? Math.min(1, progress.done / progress.total) : 0;
  // Gathering the sound is quick; listening is most of the work.
  const overall = progress.stage === 'mixing' ? share * 0.05 : progress.stage === 'loading' ? 0.05 : 0.05 + share * 0.95;
  return (
    <div className="pp-speech-strip" role="status" data-testid="speech-strip" data-stage={progress.stage}>
      <span className="pp-speech-text">
        Making captions from speech. {STAGES[progress.stage]}
        {progress.stage === 'listening' ? `: ${clockText(progress.done)} of ${clockText(progress.total)}` : '…'}
      </span>
      <div className="pp-progress pp-speech-bar" aria-hidden="true">
        <div className="pp-progress-done" style={{ width: `${Math.round(overall * 100)}%` }} />
      </div>
      <button type="button" className="pp-button" onClick={onCancel} data-testid="speech-cancel">
        Cancel
      </button>
    </div>
  );
}
