import { useEffect, useState } from 'react';
import type { BackupList } from '../../../shared/api';
import { Dialog } from '../components/Dialog';

const api = window.pixelphant;

/** "Monday 30 November 2026, 14:05:32", in this PC's own way of writing dates. */
export function backupWhen(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

/**
 * File > Open a backup… (stop 4a, docs/Plan_Phase4.md section 3): the open project's backups,
 * newest first. The chosen one opens as a copy; the project file isn't touched.
 */
export function BackupsDialog({ projectPath, name, onOpen, onClose }: { projectPath: string; name: string; onOpen: (backupPath: string) => void; onClose: () => void }) {
  const [list, setList] = useState<BackupList | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  useEffect(() => {
    void api.listBackups(projectPath).then((l) => {
      setList(l);
      if (l.ok && l.items.length) setChosen(l.items[0].path);
    });
  }, [projectPath]);
  return (
    <Dialog title={`Backups of ${name}`} onCancel={onClose} testId="backups-dialog">
      {!list ? (
        <p className="pp-muted">Looking for backups…</p>
      ) : !list.ok ? (
        <p data-testid="backups-message">{list.message}</p>
      ) : list.items.length === 0 ? (
        <p data-testid="backups-message">There are no backups of this project yet. One is kept each time you save it with changes.</p>
      ) : (
        <>
          <p className="pp-muted">The newest is first. The one you choose opens as a copy, so your project file isn't changed: save the copy somewhere to keep it.</p>
          <fieldset className="pp-section">
            <legend className="pp-strong">Saved</legend>
            <div className="pp-stack pp-backup-list" data-testid="backups-list">
              {list.items.map((b) => (
                <label key={b.path} className="pp-choice">
                  <input type="radio" name="backup" checked={chosen === b.path} onChange={() => setChosen(b.path)} data-testid="backup-item" />
                  {backupWhen(b.savedAt)}
                  <span className="pp-muted">{b.clips === null ? "(couldn't be read)" : b.clips === 1 ? '(1 clip)' : `(${b.clips} clips)`}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <p className="pp-muted pp-ellipsis" title={list.folder}>
            In {list.folder}
          </p>
        </>
      )}
      <div className="pp-dialog-buttons">
        <button type="button" className="pp-button" onClick={onClose}>
          {list?.ok && list.items.length ? 'Cancel' : 'Close'}
        </button>
        {list?.ok && list.items.length > 0 && (
          <button type="button" className="pp-button pp-primary" disabled={!chosen} onClick={() => chosen && onOpen(chosen)} data-testid="backup-open">
            Open as a copy
          </button>
        )}
      </div>
    </Dialog>
  );
}
