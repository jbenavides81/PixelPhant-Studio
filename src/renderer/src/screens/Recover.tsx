import type { RecoveryItem } from '../../../shared/api';
import { Dialog } from '../components/Dialog';
import { Icon } from '../components/Icon';

// Recovering work after a crash or forced close (stop 1d, the Custodian): a dialog when the app
// opens, and the same list on the Start screen until each copy is recovered or discarded.

/** "Saved today at 3:42 PM", "Saved on 21 Nov 2026 at 9:05 AM". */
export function savedWhen(iso: string, now = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Saved at an unknown time';
  const time = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const sameDay = d.toDateString() === now.toDateString();
  return sameDay ? `Saved today at ${time}` : `Saved on ${d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })} at ${time}`;
}

function what(item: Extract<RecoveryItem, { ok: true }>): string {
  const clips = item.clips === 1 ? '1 clip' : `${item.clips} clips`;
  const media = item.media === 1 ? '1 media file' : `${item.media} media files`;
  return `${clips}, ${media}`;
}

export function RecoveryList({ items, onRecover, onDiscard }: { items: RecoveryItem[]; onRecover: (id: string) => void; onDiscard: (id: string) => void }) {
  return (
    <ul className="pp-recover-list" data-testid="recovery-list">
      {items.map((item) => (
        <li key={item.id} data-id={item.id} data-ok={item.ok ? 'true' : 'false'}>
          <Icon name="project" />
          <span className="pp-recent-text">
            <span className="pp-recent-name">{item.ok ? item.name : 'A damaged recovery copy'}</span>
            <span className="pp-muted" data-testid="recovery-when">
              {savedWhen(item.savedAt)}
              {item.ok ? `. ${what(item)}` : ''}
            </span>
            {item.ok && item.projectPath && <span className="pp-muted">{item.projectPath}</span>}
            {item.ok && !item.projectPath && <span className="pp-muted">Never saved as a project file</span>}
            {!item.ok && <span className="pp-muted">{item.message}</span>}
          </span>
          <span className="pp-row">
            {item.ok && (
              <button type="button" className="pp-button pp-primary" onClick={() => onRecover(item.id)}>
                Recover
              </button>
            )}
            <button
              type="button"
              className="pp-button"
              aria-label={item.ok ? `Discard the recovered work for ${item.name}` : 'Discard the damaged recovery copy'}
              onClick={() => onDiscard(item.id)}
            >
              Discard
            </button>
          </span>
        </li>
      ))}
    </ul>
  );
}

export function RecoverDialog({
  items,
  onRecover,
  onDiscard,
  onLater,
}: {
  items: RecoveryItem[];
  onRecover: (id: string) => void;
  onDiscard: (id: string) => void;
  onLater: () => void;
}) {
  return (
    <Dialog title="Recover your work" onCancel={onLater} testId="recover-dialog" wide>
      <p>PixelPhantΩ Studio didn't close properly last time. Autosave kept a copy of the changes that weren't saved.</p>
      <p className="pp-muted">Recovering opens the copy so you can check it and save it. Your project files haven't been changed.</p>
      <RecoveryList items={items} onRecover={onRecover} onDiscard={onDiscard} />
      <div className="pp-dialog-buttons">
        <button type="button" className="pp-button" onClick={onLater}>
          Decide later
        </button>
      </div>
      <p className="pp-muted">If you decide later, the copies stay on the Start screen until you recover or discard them.</p>
    </Dialog>
  );
}
