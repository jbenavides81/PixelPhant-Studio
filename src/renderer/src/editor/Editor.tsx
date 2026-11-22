import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fileName, type ExplorerEntry } from '../../../shared/media';
import { frameRateText, presetOf, PROJECT_PRESETS, type Project } from '../../../shared/project';
import { findByPath, folderOf, type MediaItem } from '../../../shared/projectMedia';
import { Dialog } from '../components/Dialog';
import { Icon } from '../components/Icon';
import { carriesFiles, droppedPaths } from './drag';
import { ExplorerPanel } from './ExplorerPanel';
import { MediaPanel } from './MediaPanel';
import { Preview, type PreviewHandle, type PreviewSource } from './Preview';
import { useProjectMedia, type ImportReport } from './useProjectMedia';

const api = window.pixelphant;

type Tab = 'media' | 'explorer';

export interface EditorMessage {
  text: string;
  detail?: string[];
}

/** The editing screen: tabs (Project media, Explorer) on the left, the preview on the right, the timeline below. */
export function Editor({
  visible,
  project,
  name,
  path,
  unsaved,
  explorerFolder,
  importRequests,
  cacheGeneration,
  update,
  onSave,
  onMessage,
}: {
  visible: boolean;
  project: Project;
  name: string;
  path: string | null;
  unsaved: boolean;
  explorerFolder: string;
  /** Bumped by File > Import media. */
  importRequests: number;
  /** Bumped when the cache is cleared. */
  cacheGeneration: number;
  update: (change: (p: Project) => Project, note?: string) => void;
  onSave: () => void;
  onMessage: (m: EditorMessage | null) => void;
}) {
  const [tab, setTab] = useState<Tab>('media');
  const [preview, setPreview] = useState<PreviewSource | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tabDrop, setTabDrop] = useState(false);
  const [confirm, setConfirm] = useState<{ item: MediaItem; path: string; why: 'different' | 'changed' } | null>(null);
  const handle = useMemo<PreviewHandle>(() => ({ player: null }), []);
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  // Leaving the editor pauses playback.
  useEffect(() => {
    if (!visible) handle.player?.pause();
  }, [visible, handle]);
  const media = useProjectMedia(project, path, update, cacheGeneration);

  const report = useCallback(
    (r: ImportReport) => {
      if (r.added.length === 0 && r.skipped.length === 0) return;
      const parts: string[] = [];
      if (r.added.length) parts.push(`Added ${r.added.length === 1 ? r.added[0] : `${r.added.length} files`} to the project.`);
      if (r.skipped.length) parts.push(`${r.skipped.length === 1 ? '1 file was' : `${r.skipped.length} files were`} not added.`);
      onMessage({ text: parts.join(' '), detail: r.skipped.map((s) => `${s.name}: ${s.why}`) });
    },
    [onMessage],
  );

  const addPaths = useCallback(
    async (paths: string[]) => {
      if (paths.length === 0) return;
      const r = await media.importPaths(paths);
      report(r);
      if (r.added.length) setTab('media');
    },
    [media, report],
  );

  const importDialog = useCallback(async () => {
    await addPaths(await api.chooseMedia());
  }, [addPaths]);

  useEffect(() => {
    if (importRequests > 0) void importDialog();
    // Only when File > Import media is chosen.
  }, [importRequests]); // Not importDialog: it changes on every render.

  const showItem = (item: MediaItem) => {
    setSelectedId(item.id);
    setPreview({ path: item.path, name: fileName(item.path), kind: item.kind, inProject: true, wave: media.views[item.id]?.wave ?? null });
  };

  const showExplorerEntry = (entry: ExplorerEntry) => {
    if (entry.kind !== 'video' && entry.kind !== 'audio' && entry.kind !== 'image') return;
    const item = findByPath(project, entry.path);
    setSelectedId(item?.id ?? null);
    setPreview({ path: entry.path, name: entry.name, kind: entry.kind, inProject: !!item });
  };

  // Keep the preview's "Not in the project" up to date after adding.
  useEffect(() => {
    if (preview && !preview.inProject && findByPath(project, preview.path)) setPreview({ ...preview, inProject: true });
  }, [project, preview]);

  const find = async (item: MediaItem) => {
    const chosen = await api.chooseReplacement(fileName(item.path), folderOf(item.path));
    if (!chosen) return;
    const fp = await api.fingerprint(chosen);
    if (fp === item.fingerprint) {
      const r = await media.relink(item.id, chosen);
      onMessage({ text: r.ok ? `${fileName(chosen)} is linked again.` : (r.message ?? "That file couldn't be used.") });
    } else {
      setConfirm({ item, path: chosen, why: chosen.toLowerCase() === item.path.toLowerCase() ? 'changed' : 'different' });
    }
  };

  const remove = (item: MediaItem) => {
    if (!media.remove(item.id)) return;
    if (selectedId === item.id) {
      setSelectedId(null);
      setPreview(null);
    }
    onMessage({ text: `Removed ${fileName(item.path)} from the project. The file itself hasn't been touched.` });
  };

  // Player keys: Space, J/K/L, arrows, Home/End, as in other editors: they work wherever the
  // focus is, except while typing, in a dialog, or in the Explorer's list (which uses Enter and
  // the arrows itself). Buttons still work with Enter.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!visibleRef.current) return;
      const t = e.target as HTMLElement;
      if (t.closest('input, select, textarea, .pp-explorer-list, [role="dialog"]') || e.ctrlKey || e.altKey || e.metaKey) return;
      const p = handle.player;
      if (!p) return;
      const k = e.key.toLowerCase();
      if (k === ' ') p.toggle();
      else if (k === 'j' || k === 'k' || k === 'l') p.shuttle(k);
      else if (k === 'arrowleft') p.stepFrame(-1);
      else if (k === 'arrowright') p.stepFrame(1);
      else if (k === 'home') p.goToStart();
      else if (k === 'end') p.goToEnd();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handle]);

  const s = project.settings;
  const preset = presetOf(s);

  return (
    <div
      className="pp-editor"
      hidden={!visible}
      data-testid="project-screen"
      onDragOver={(e) => {
        if (carriesFiles(e)) e.preventDefault();
      }}
      onDrop={(e) => {
        // Files dropped anywhere on the editor (not on a panel that takes them itself) are imported.
        if (!carriesFiles(e)) return;
        e.preventDefault();
        e.stopPropagation();
        const paths = droppedPaths(e);
        const projects = paths.filter((p) => /\.pphant$/i.test(p));
        if (projects.length && projects.length === paths.length) {
          onMessage({ text: 'To open another project, use Open a project (Ctrl+O). Projects can\'t be added as media.' });
          return;
        }
        void addPaths(paths.filter((p) => !/\.pphant$/i.test(p)));
      }}
    >
      <header className="pp-editor-head">
        <div className="pp-editor-title">
          <div className="pp-editor-name">
            <h1 data-testid="project-name">{name}</h1>
            <span data-testid="save-state" className={unsaved ? 'pp-warning' : 'pp-muted'}>
              {unsaved ? 'Unsaved changes' : 'All changes saved'}
            </span>
          </div>
          <span className="pp-muted pp-ellipsis pp-editor-path" data-testid="project-path" title={path ?? ''}>
            {path ?? 'Not saved yet.'}
          </span>
        </div>
        <label className="pp-field pp-compact">
          <span>Size and frame rate</span>
          <select
            value={preset?.id ?? 'custom'}
            onChange={(e) => {
              const p = PROJECT_PRESETS.find((x) => x.id === e.target.value);
              if (p) update((q) => ({ ...q, settings: { ...q.settings, width: p.width, height: p.height, frameRate: { ...p.frameRate } } }));
            }}
            data-testid="project-preset"
            title={`Exports use this unless you choose otherwise. Now: ${s.width} × ${s.height}, ${frameRateText(s.frameRate)} frames a second.`}
          >
            {!preset && (
              <option value="custom">
                Custom ({s.width} × {s.height}, {frameRateText(s.frameRate)})
              </option>
            )}
            {PROJECT_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="pp-button pp-primary" onClick={onSave}>
          <Icon name="save" />
          Save project
        </button>
      </header>

      <div className="pp-editor-body">
        <section className="pp-side" aria-label="Media and files">
          <div className="pp-tabs" role="tablist" aria-label="Media and files">
            <button
              type="button"
              role="tab"
              id="tab-media"
              aria-selected={tab === 'media'}
              aria-controls="panel-media"
              className="pp-tab"
              data-dropping={tabDrop ? 'true' : undefined}
              onClick={() => setTab('media')}
              onDragOver={(e) => {
                if (!carriesFiles(e)) return;
                e.preventDefault();
                e.stopPropagation();
                setTabDrop(true);
              }}
              onDragLeave={() => setTabDrop(false)}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setTabDrop(false);
                void addPaths(droppedPaths(e));
              }}
            >
              <Icon name="project" size={18} />
              Project media
              <span className="pp-count">{project.media.length}</span>
            </button>
            <button type="button" role="tab" id="tab-explorer" aria-selected={tab === 'explorer'} aria-controls="panel-explorer" className="pp-tab" onClick={() => setTab('explorer')}>
              <Icon name="folder" size={18} />
              Explorer
            </button>
          </div>
          <div role="tabpanel" id="panel-media" aria-labelledby="tab-media" hidden={tab !== 'media'} className="pp-tabpanel">
            <MediaPanel
              project={project}
              views={media.views}
              selectedId={selectedId}
              busy={media.busy}
              onSelect={showItem}
              onImport={() => void importDialog()}
              onAddPaths={(p) => void addPaths(p)}
              onRemove={remove}
              onFind={(item) => void find(item)}
            />
          </div>
          {/* The Explorer stays mounted once opened, so it keeps its folder when switching tabs. */}
          <ExplorerTab show={tab === 'explorer'}>
            <ExplorerPanel startFolder={explorerFolder} inProject={(p) => !!findByPath(project, p)} onPreview={showExplorerEntry} onAdd={(p) => void addPaths(p)} />
          </ExplorerTab>
        </section>

        <Preview source={preview} onAdd={(p) => void addPaths([p])} handle={handle} />
      </div>

      <section className="pp-timeline-area" aria-label="Timeline" data-testid="timeline-area">
        <p className="pp-muted">The timeline comes in the next version. You'll drag clips here from Project media, the Explorer tab or File Explorer.</p>
      </section>

      {confirm && (
        <Dialog title={confirm.why === 'changed' ? 'This file has changed' : "This isn't the same file"} onCancel={() => setConfirm(null)} testId="relink-dialog">
          <p>
            {confirm.why === 'changed'
              ? `${fileName(confirm.path)} has changed since it was added to the project. Clips using it may show different pictures or sound.`
              : `${fileName(confirm.path)} isn't the same as ${fileName(confirm.item.path)}, which was added to the project. Clips using it may show different pictures or sound.`}
          </p>
          <p className="pp-muted">Nothing is changed in either file.</p>
          <div className="pp-dialog-buttons">
            <button type="button" className="pp-button" onClick={() => setConfirm(null)}>
              Cancel
            </button>
            <button
              type="button"
              className="pp-button pp-primary"
              onClick={() => {
                const c = confirm;
                setConfirm(null);
                void media.relink(c.item.id, c.path).then((r) =>
                  onMessage({ text: r.ok ? `The project now uses ${fileName(c.path)}.` : (r.message ?? "That file couldn't be used.") }),
                );
              }}
            >
              Use this file
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

function ExplorerTab({ show, children }: { show: boolean; children: React.ReactNode }) {
  const [opened, setOpened] = useState(show);
  useEffect(() => {
    if (show) setOpened(true);
  }, [show]);
  return (
    <div role="tabpanel" id="panel-explorer" aria-labelledby="tab-explorer" hidden={!show} className="pp-tabpanel">
      {opened && children}
    </div>
  );
}
