import { useCallback, useEffect, useState } from 'react';
import { sizeText, type ExplorerEntry, type ExplorerListing, type ExplorerPlace } from '../../../shared/media';
import { Icon, type IconName } from '../components/Icon';
import { setDraggedPaths } from './drag';

const api = window.pixelphant;

/**
 * The built-in file explorer. It only reads folders: nothing here can change, move or delete a
 * file. Clicking a media file previews it without adding it; Add to project (or dragging onto
 * Project media) adds it.
 */
export function ExplorerPanel({
  startFolder,
  inProject,
  onPreview,
  onAdd,
}: {
  startFolder: string;
  /** Whether a path is already in the project. */
  inProject: (path: string) => boolean;
  onPreview: (entry: ExplorerEntry) => void;
  onAdd: (paths: string[]) => void;
}) {
  const [places, setPlaces] = useState<ExplorerPlace[]>([]);
  const [listing, setListing] = useState<ExplorerListing | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [anchor, setAnchor] = useState<number | null>(null);

  const go = useCallback(async (folder: string, all = showAll) => {
    const result = await api.explorerList(folder, all);
    setListing(result);
    setSelected([]);
    setAnchor(null);
    if (result.ok) api.rememberExplorerFolder(result.folder);
  }, [showAll]);

  useEffect(() => {
    void (async () => {
      const p = await api.explorerPlaces();
      setPlaces(p);
      const first = startFolder || p.find((x) => x.name === 'Videos')?.path || p[0]?.path;
      if (first) await go(first);
    })();
    // Only when the tab first opens.
  }, []);

  const entries = listing?.ok ? listing.entries : [];
  const media = (e: ExplorerEntry) => e.kind === 'video' || e.kind === 'audio' || e.kind === 'image' || e.kind === 'lut';
  const selectedMedia = selected.filter((p) => entries.some((e) => e.path === p && media(e)));

  const click = (e: React.MouseEvent, entry: ExplorerEntry, index: number) => {
    if (entry.kind === 'folder') {
      setSelected([entry.path]);
      setAnchor(index);
      return;
    }
    if (e.shiftKey && anchor !== null) {
      const [a, b] = [Math.min(anchor, index), Math.max(anchor, index)];
      setSelected(entries.slice(a, b + 1).filter((x) => x.kind !== 'folder').map((x) => x.path));
    } else if (e.ctrlKey) {
      setSelected((s) => (s.includes(entry.path) ? s.filter((p) => p !== entry.path) : [...s, entry.path]));
      setAnchor(index);
    } else {
      setSelected([entry.path]);
      setAnchor(index);
    }
    if (media(entry) && !e.ctrlKey && !e.shiftKey) onPreview(entry);
  };

  const open = (entry: ExplorerEntry) => {
    if (entry.kind === 'folder') void go(entry.path);
    else if (media(entry)) onPreview(entry);
  };

  const iconFor = (entry: ExplorerEntry): IconName => (entry.kind === 'other' ? 'file' : entry.kind);

  return (
    <div className="pp-explorer" data-testid="explorer">
      <div className="pp-panel-bar">
        <label className="pp-field pp-compact">
          <span className="pp-visually-hidden">Places</span>
          <select
            aria-label="Places"
            value=""
            onChange={(e) => {
              if (e.target.value) void go(e.target.value);
            }}
          >
            <option value="">Go to…</option>
            {places.map((p) => (
              <option key={p.path} value={p.path}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="pp-icon-button"
          aria-label="Up one folder"
          disabled={!listing?.ok || !listing.parent}
          onClick={() => listing?.ok && listing.parent && void go(listing.parent)}
        >
          <Icon name="up" size={18} />
        </button>
        <label className="pp-choice">
          <input
            type="checkbox"
            checked={showAll}
            onChange={(e) => {
              setShowAll(e.target.checked);
              if (listing) void go(listing.folder, e.target.checked);
            }}
          />
          Show all files
        </label>
      </div>
      <p className="pp-explorer-path" data-testid="explorer-folder" title={listing?.folder}>
        {listing?.folder ?? ''}
      </p>
      {listing && !listing.ok && (
        <p className="pp-warning" data-testid="explorer-problem">
          {listing.message}
        </p>
      )}
      {listing?.ok && (
        <>
          <ul className="pp-explorer-list" aria-label="Files in this folder" data-testid="explorer-list">
            {entries.length === 0 && <li className="pp-muted pp-explorer-empty">No folders or media files here.</li>}
            {entries.map((entry, i) => {
              const isMedia = media(entry);
              const already = isMedia && inProject(entry.path);
              return (
                <li key={entry.path}>
                  <button
                    type="button"
                    className="pp-explorer-row"
                    aria-pressed={selected.includes(entry.path)}
                    data-kind={entry.kind}
                    draggable={isMedia}
                    onDragStart={(e) => {
                      const paths = selected.includes(entry.path) ? selectedMedia : [entry.path];
                      setDraggedPaths(e, paths.length ? paths : [entry.path]);
                    }}
                    onClick={(e) => click(e, entry, i)}
                    onDoubleClick={() => open(entry)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        open(entry);
                      }
                    }}
                    disabled={entry.kind === 'other'}
                    title={entry.path}
                  >
                    <Icon name={iconFor(entry)} size={20} />
                    <span className="pp-explorer-name">{entry.name}</span>
                    {already && <span className="pp-tag">In project</span>}
                    <span className="pp-muted pp-explorer-size">{entry.kind === 'folder' ? '' : sizeText(entry.size)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          {(listing.hiddenCount > 0 || listing.truncated) && (
            <p className="pp-muted pp-explorer-note">
              {listing.truncated ? 'Only the first 3,000 items are shown. ' : ''}
              {listing.hiddenCount > 0 ? `${listing.hiddenCount} other ${listing.hiddenCount === 1 ? 'file is' : 'files are'} hidden. Tick "Show all files" to see ${listing.hiddenCount === 1 ? 'it' : 'them'}.` : ''}
            </p>
          )}
        </>
      )}
      <div className="pp-panel-bar pp-panel-foot">
        <span className="pp-muted">Click to preview. Drag onto Project media, or:</span>
        <button type="button" className="pp-button pp-primary" disabled={selectedMedia.length === 0} onClick={() => onAdd(selectedMedia)}>
          <Icon name="new" size={18} />
          {selectedMedia.length > 1 ? `Add ${selectedMedia.length} files to project` : 'Add to project'}
        </button>
      </div>
    </div>
  );
}
