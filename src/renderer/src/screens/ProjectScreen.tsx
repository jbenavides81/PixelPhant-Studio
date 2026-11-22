import { frameRateText, presetOf, PROJECT_PRESETS, type Project } from '../../../shared/project';
import { Icon } from '../components/Icon';

export function ProjectScreen({
  project,
  name,
  path,
  unsaved,
  onChangePreset,
  onSave,
}: {
  project: Project;
  name: string;
  path: string | null;
  unsaved: boolean;
  onChangePreset: (presetId: string) => void;
  onSave: () => void;
}) {
  const s = project.settings;
  const preset = presetOf(s);
  return (
    <div className="pp-screen pp-project" data-testid="project-screen">
      <div className="pp-section-head">
        <h1 data-testid="project-name">{name}</h1>
        <button type="button" className="pp-button pp-primary" onClick={onSave}>
          <Icon name="save" />
          Save project
        </button>
      </div>
      <p className="pp-muted" data-testid="project-path">
        {path ?? 'Not saved yet.'}
      </p>
      <p data-testid="save-state" className={unsaved ? 'pp-warning' : 'pp-muted'}>
        {unsaved ? 'Unsaved changes' : 'All changes saved'}
      </p>

      <section className="pp-section" aria-labelledby="project-settings-heading">
        <h2 id="project-settings-heading">Project size and frame rate</h2>
        <p className="pp-muted">
          Exports use this size and frame rate unless you choose otherwise. Now: {s.width} × {s.height}, {frameRateText(s.frameRate)} frames a second.
        </p>
        <label className="pp-field">
          <span>Size and frame rate</span>
          <select value={preset?.id ?? 'custom'} onChange={(e) => onChangePreset(e.target.value)} data-testid="project-preset">
            {!preset && <option value="custom">Custom ({s.width} × {s.height}, {frameRateText(s.frameRate)})</option>}
            {PROJECT_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
      </section>

      <section className="pp-section" aria-labelledby="media-heading">
        <h2 id="media-heading">Media</h2>
        <p className="pp-muted" data-testid="media-empty">
          {project.media.length === 0 ? 'No media yet. Importing videos, sound and pictures comes in the next version.' : `${project.media.length} files`}
        </p>
      </section>
    </div>
  );
}
