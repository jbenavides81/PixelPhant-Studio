import type { RecentProject, RecoveryItem } from '../../../shared/api';
import { PROJECT_EXTENSION } from '../../../shared/project';
import { Icon } from '../components/Icon';
import { RecoveryList } from './Recover';

export function Start({
  recent,
  rememberRecent,
  onNew,
  onOpen,
  onOpenRecent,
  onRemoveRecent,
  onClearRecent,
  recoverable,
  onRecover,
  onDiscardRecovered,
}: {
  recent: RecentProject[];
  rememberRecent: boolean;
  onNew: () => void;
  onOpen: () => void;
  onOpenRecent: (path: string) => void;
  onRemoveRecent: (path: string) => void;
  onClearRecent: () => void;
  recoverable: RecoveryItem[];
  onRecover: (id: string) => void;
  onDiscardRecovered: (id: string) => void;
}) {
  return (
    <div className="pp-screen pp-start">
      <h1>Start a project</h1>
      <p className="pp-muted">PixelPhantΩ Studio works entirely on this computer. It never connects to the internet and never changes your video files.</p>

      <div className="pp-dropzone" data-testid="dropzone">
        <div className="pp-row">
          <button type="button" className="pp-button pp-primary" onClick={onNew}>
            <Icon name="new" />
            New project…
          </button>
          <button type="button" className="pp-button" onClick={onOpen}>
            <Icon name="open" />
            Open a project…
          </button>
        </div>
        <p>or drag a .{PROJECT_EXTENSION} project file here</p>
        <p className="pp-muted">Shortcuts: Ctrl+N new, Ctrl+O open</p>
      </div>

      {recoverable.length > 0 && (
        <section className="pp-section" aria-labelledby="recover-heading">
          <h2 id="recover-heading">Work you can recover</h2>
          <p className="pp-muted">PixelPhantΩ Studio didn't close properly, and autosave kept these changes that weren't saved.</p>
          <RecoveryList items={recoverable} onRecover={onRecover} onDiscard={onDiscardRecovered} />
        </section>
      )}

      <section className="pp-section" aria-labelledby="recent-heading">
        <div className="pp-section-head">
          <h2 id="recent-heading">Recent projects</h2>
          {rememberRecent && recent.length > 0 && (
            <button type="button" className="pp-button" onClick={onClearRecent}>
              Clear the list
            </button>
          )}
        </div>
        {!rememberRecent && <p className="pp-muted">Recent projects are turned off in Settings.</p>}
        {rememberRecent && recent.length === 0 && <p className="pp-muted">Projects you save or open will appear here.</p>}
        {rememberRecent && recent.length > 0 && (
          <ul className="pp-recent" data-testid="recent-list">
            {recent.map((file) => (
              <li key={file.path}>
                <button type="button" className="pp-recent-open" onClick={() => onOpenRecent(file.path)} disabled={!file.exists} title={file.path}>
                  <Icon name="project" />
                  <span className="pp-recent-text">
                    <span className="pp-recent-name">{file.name}</span>
                    <span className="pp-muted">{file.exists ? file.folder : `Not found: ${file.folder}`}</span>
                  </span>
                </button>
                <button type="button" className="pp-icon-button" aria-label={`Remove ${file.name} from the list`} onClick={() => onRemoveRecent(file.path)}>
                  <Icon name="remove" size={18} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
