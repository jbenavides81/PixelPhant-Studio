import { useCallback, useEffect, useRef, useState } from 'react';
import { copies } from './media/copies';
import type { AppInfo, MenuCommand, OpenProjectResult, RecentProject, RecoveryItem } from '../../shared/api';
import { DEFAULT_PRESET, newProject, PROJECT_EXTENSION, PROJECT_PRESETS, projectName, type Project } from '../../shared/project';
import { BIG_EDIT_CHANGES } from '../../shared/recovery';
import { emptyHistory, record, redo as redoStep, undo as undoStep, type History } from '../../shared/history';
import type { Settings as SettingsType, SettingsChange } from '../../shared/settings';
import { applyAppearance, onSystemThemeChange } from './appearance';
import { Dialog } from './components/Dialog';
import { Icon, type IconName } from './components/Icon';
import { About } from './screens/About';
import { Editor } from './editor/Editor';
import { RecoverDialog } from './screens/Recover';
import { BackupsDialog } from './screens/BackupsDialog';
import { forgetAll } from './media/thumbs';
import { Settings } from './screens/Settings';
import { Shortcuts } from './screens/Shortcuts';
import { Start } from './screens/Start';
import { useSmallWindow } from './smallWindow';

const api = window.pixelphant;
let sessions = 0;

type Screen = 'start' | 'project' | 'settings' | 'about';

interface OpenProject {
  /** A new number each time a project is created or opened (the editor starts fresh for it). */
  session: number;
  data: Project;
  path: string | null;
  /** The project as last saved or opened (null if never saved): any other data is unsaved. */
  saved: Project | null;
  history: History;
  /** Its recovery copy's name in the data folder's Recovery folder (autosave writes it). */
  recoveryId: string;
  /** A backup opened as a copy (stop 4a): where it was read from, for finding media by relative path, and where Save starts. */
  backup?: { base: string; suggest: string };
}

const newRecoveryId = () => crypto.randomUUID();

/** Options for a change to the project. */
export interface UpdateOptions {
  /** False for changes the app makes itself (like finding moved files): they aren't undo steps. */
  history?: boolean;
  /**
   * For the end of a drag that changed the project as it went (with history: false): the project
   * from before the drag, so the whole drag is one undo step.
   */
  historyFrom?: Project;
}

export type Update = (change: (p: Project) => Project, note?: string, options?: UpdateOptions) => void;

const isUnsaved = (p: OpenProject | null) => !!p && p.data !== p.saved;

interface Message {
  text: string;
  detail?: string[];
}

const NAV: { id: Screen; label: string; icon: IconName }[] = [
  { id: 'start', label: 'Start', icon: 'start' },
  { id: 'project', label: 'Project', icon: 'project' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
  { id: 'about', label: 'About', icon: 'about' },
];

export function App() {
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [settings, setSettings] = useState<SettingsType | null>(null);
  const [recent, setRecent] = useState<RecentProject[]>([]);
  const small = useSmallWindow();
  const [screen, setScreen] = useState<Screen>('start');
  const [project, setProject] = useState<OpenProject | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const [choosingPreset, setChoosingPreset] = useState(false);
  const [importRequests, setImportRequests] = useState(0);
  const [captionRequests, setCaptionRequests] = useState(0);
  const [exportRequests, setExportRequests] = useState(0);
  const [captionExportRequests, setCaptionExportRequests] = useState(0);
  /** Bumped by Captions > Add a caption, and Captions > Make captions from speech. */
  const [addCaptionRequests, setAddCaptionRequests] = useState(0);
  const [speechRequests, setSpeechRequests] = useState(0);
  const [cacheGeneration, setCacheGeneration] = useState(0);
  const [showShortcuts, setShowShortcuts] = useState(false);
  /** Recovery copies left by a crash or forced close. */
  const [recoverable, setRecoverable] = useState<RecoveryItem[]>([]);
  /** The Recover dialog shown when the app opens, if there's anything to recover. */
  const [offerRecovery, setOfferRecovery] = useState(false);
  const projectRef = useRef<OpenProject | null>(null);
  projectRef.current = project;

  useEffect(() => {
    void (async () => {
      const [i, s, r, left] = await Promise.all([api.appInfo(), api.getSettings(), api.recentProjects(), api.listRecovery()]);
      setInfo(i);
      setSettings(s);
      setRecent(r);
      setRecoverable(left);
      if (left.length > 0) setOfferRecovery(true);
      applyAppearance(s);
      if (i.settingsNotice) setMessage({ text: i.settingsNotice });
    })();
  }, []);

  useEffect(() => {
    if (!settings) return;
    applyAppearance(settings);
    return onSystemThemeChange(() => applyAppearance(settings));
  }, [settings]);

  useEffect(() => {
    api.setUnsaved(isUnsaved(project));
  }, [project]);

  // ---- autosave (the Custodian) ----
  // While the project has unsaved changes, a copy goes to its recovery file about every minute
  // (Settings), and straight away after a big edit. Saving, or discarding the changes, removes it.
  // Writes go one after another, so a late write never brings back a copy that was removed.
  const autosave = useRef({
    chain: Promise.resolve(),
    /** The project as last written to the recovery copy (null: there's no copy). */
    written: null as Project | null,
    /** A copy may be on disk for this project (written, being written, or recovered). */
    onDisk: false,
    id: '',
    /** Changes since the last copy. */
    changes: 0,
    warned: false,
    /** A recovered project about to open: its copy is already on disk. */
    recovered: null as { id: string; data: Project } | null,
  });
  const queue = useCallback((job: () => Promise<void>) => {
    const a = autosave.current;
    a.chain = a.chain.then(job, job);
    return a.chain;
  }, []);
  const writeCopy = useCallback(() => {
    const p = projectRef.current;
    const a = autosave.current;
    if (!p || !isUnsaved(p) || a.written === p.data) return;
    // A new project with nothing in it yet has nothing worth recovering.
    if (!p.path && p.data.media.length === 0) return;
    a.changes = 0;
    a.onDisk = true;
    const { recoveryId, path, data } = p;
    void queue(async () => {
      // Only if it's still the open project with unsaved changes.
      const now = projectRef.current;
      if (!now || now.recoveryId !== recoveryId || !isUnsaved(now)) return;
      const ok = await api.writeRecovery(recoveryId, path, data);
      if (ok) {
        a.written = data;
      } else if (!a.warned) {
        a.warned = true;
        setMessage({ text: "Autosave couldn't write its recovery copy. Save the project now to keep your changes safe (Ctrl+S)." });
      }
    });
  }, [queue]);
  const dropCopy = useCallback(
    (id: string) => {
      void queue(async () => {
        setRecoverable(await api.discardRecovery(id));
      });
    },
    [queue],
  );

  useEffect(() => {
    const a = autosave.current;
    if (a.id && a.id !== project?.recoveryId) {
      // Another project, or none: the last one's changes were saved or discarded.
      if (a.onDisk) dropCopy(a.id);
      a.onDisk = false;
      a.written = null;
      a.changes = 0;
      a.warned = false;
    }
    if (project && a.recovered?.id === project.recoveryId) {
      a.written = a.recovered.data;
      a.onDisk = true;
      a.recovered = null;
    }
    a.id = project?.recoveryId ?? '';
    if (!project) return;
    if (!isUnsaved(project)) {
      if (a.onDisk) dropCopy(project.recoveryId);
      a.onDisk = false;
      a.written = null;
      a.changes = 0;
      return;
    }
    // A big edit: many changes since the last copy, or media added or removed. The first copy is
    // written as soon as the project has a file in it, without waiting for the timer
    // (docs/Plan_ReloadRecovery.md).
    if (a.changes >= BIG_EDIT_CHANGES || (a.written ? a.written.media.length !== project.data.media.length : !a.onDisk && project.data.media.length > 0)) writeCopy();
  }, [project, dropCopy, writeCopy]);

  const autosaveMs = info?.autosaveSeconds ? info.autosaveSeconds * 1000 : (settings?.autosaveMinutes ?? 1) * 60_000;
  useEffect(() => {
    const timer = window.setInterval(writeCopy, autosaveMs);
    return () => window.clearInterval(timer);
  }, [autosaveMs, writeCopy]);

  const changeSettings = useCallback(async (change: SettingsChange) => {
    setSettings(await api.changeSettings(change));
    setRecent(await api.recentProjects());
  }, []);

  /** Asks first if the open project has unsaved changes. */
  const mayReplace = useCallback(async () => {
    if (!isUnsaved(projectRef.current)) return true;
    return api.confirmDiscard();
  }, []);

  const startNew = useCallback(async () => {
    if (!(await mayReplace())) return;
    setChoosingPreset(true);
  }, [mayReplace]);

  const createProject = useCallback((presetId: string) => {
    const preset = PROJECT_PRESETS.find((p) => p.id === presetId) ?? DEFAULT_PRESET;
    setChoosingPreset(false);
    setProject({ session: ++sessions, data: newProject(preset), path: null, saved: null, history: emptyHistory(), recoveryId: newRecoveryId() });
    setMessage(null);
    setScreen('project');
  }, []);

  const showOpened = useCallback(async (result: OpenProjectResult) => {
    setRecent(await api.recentProjects());
    if (result.ok) {
      setProject({ session: ++sessions, data: result.project, path: result.path, saved: result.project, history: emptyHistory(), recoveryId: newRecoveryId() });
      setMessage(null);
      setScreen('project');
    } else if (result.reason !== 'cancelled') {
      setMessage({ text: result.message, detail: result.detail });
    }
  }, []);

  const open = useCallback(async () => {
    if (!(await mayReplace())) return;
    await showOpened(await api.openProjectDialog());
  }, [mayReplace, showOpened]);

  const openPath = useCallback(
    async (path: string) => {
      if (!(await mayReplace())) return;
      await showOpened(await api.openProjectPath(path));
    },
    [mayReplace, showOpened],
  );

  /** Opens a recovery copy as the project, with its changes still unsaved. The project file isn't touched. */
  const recover = useCallback(
    async (id: string) => {
      setOfferRecovery(false);
      if (!(await mayReplace())) return;
      const result = await api.readRecovery(id);
      if (!result.ok) {
        setMessage({ text: result.message });
        setRecoverable(await api.listRecovery());
        return;
      }
      // It keeps its recovery id: autosave goes on writing the same copy, and saving removes it.
      autosave.current.recovered = { id, data: result.project };
      setProject({ session: ++sessions, data: result.project, path: result.projectPath, saved: null, history: emptyHistory(), recoveryId: id });
      setRecoverable((list) => list.filter((r) => r.id !== id));
      setMessage({
        text: result.projectPath
          ? `Recovered ${projectName(result.projectPath)}. The project file hasn't been changed: save to keep the recovered work (Ctrl+S).`
          : 'Recovered the untitled project. Save it to keep the recovered work (Ctrl+S).',
      });
      setScreen('project');
    },
    [mayReplace],
  );

  /** Discarding a recovery copy asks first: it can't be undone. */
  const [discarding, setDiscarding] = useState<RecoveryItem | null>(null);
  const discardRecovered = useCallback((id: string) => {
    setDiscarding(recoverableRef.current.find((r) => r.id === id) ?? null);
  }, []);
  const recoverableRef = useRef(recoverable);
  recoverableRef.current = recoverable;

  const save = useCallback(async (saveAs: boolean) => {
    const current = projectRef.current;
    if (!current) return;
    const result = await api.saveProject({ project: current.data, path: current.path, saveAs, ...(current.backup ? { suggest: current.backup.suggest } : {}) });
    if (result.ok) {
      // The saved copy has the media paths relative to the new place: that's now the project. It
      // replaces the current data in place, so undo steps still lead back from it.
      setProject((p) => (p && p.data === current.data ? { ...p, data: result.project, path: result.path, saved: result.project, backup: undefined } : p && { ...p, path: result.path, backup: undefined }));
      const b = result.backup;
      setMessage({
        text: `Saved ${projectName(result.path)}${b?.ok && b.made ? ', and kept a backup' : ''}.${b && !b.ok ? ` The backup couldn't be made: ${b.message}` : ''}`,
      });
      setRecent(await api.recentProjects());
    } else if (result.reason === 'failed') {
      setMessage({ text: result.message });
    }
  }, []);

  // ---- backups (stop 4a) ----

  const [showBackups, setShowBackups] = useState(false);
  const openBackups = useCallback(() => {
    const current = projectRef.current;
    if (!current?.path) {
      setMessage({ text: current ? 'Save the project first: backups are kept for saved projects.' : 'Open a project first, then open one of its backups.' });
      return;
    }
    setShowBackups(true);
  }, []);

  /** Opens a backup as a copy: unsaved, with no project file, so the project file isn't touched. */
  const openBackup = useCallback(
    async (backupPath: string) => {
      const current = projectRef.current;
      if (!current?.path) return;
      setShowBackups(false);
      if (!(await mayReplace())) return;
      const result = await api.openBackup(current.path, backupPath);
      if (!result.ok) {
        setMessage({ text: result.message });
        return;
      }
      const stamp = /(\d{4}-\d{2}-\d{2} \d{2})\.(\d{2})\.\d{2}\.pphant$/i.exec(backupPath);
      const name = projectName(current.path);
      const suggest = current.path.replace(/[^\\/]+$/, `${name} (backup${stamp ? ` ${stamp[1]}.${stamp[2]}` : ''}).pphant`);
      setProject({ session: ++sessions, data: result.project, path: null, saved: null, history: emptyHistory(), recoveryId: newRecoveryId(), backup: { base: result.base, suggest } });
      setMessage({ text: `Opened a backup of ${name} as a copy. Your project file hasn't been changed: save the copy to keep it (Ctrl+S).` });
      setScreen('project');
    },
    [mayReplace],
  );

  const close = useCallback(async () => {
    if (!projectRef.current || !(await mayReplace())) return;
    setProject(null);
    setScreen('start');
  }, [mayReplace]);

  /** Every change to the open project goes through here. */
  const update = useCallback<Update>((change, note, options) => {
    setProject((p) => {
      if (!p) return p;
      const data = change(p.data);
      if (options?.historyFrom) {
        if (options.historyFrom === data) return p;
        autosave.current.changes++;
        return { ...p, data, history: record(p.history, options.historyFrom) };
      }
      if (data === p.data) return p;
      if (options?.history !== false) autosave.current.changes++;
      return { ...p, data, history: options?.history === false ? p.history : record(p.history, p.data) };
    });
    if (note) setMessage({ text: note });
  }, []);

  const undo = useCallback(() => {
    autosave.current.changes++;
    setProject((p) => {
      const step = p && undoStep(p.history, p.data);
      return step ? { ...p!, data: step.project, history: step.history } : p;
    });
  }, []);

  const redo = useCallback(() => {
    autosave.current.changes++;
    setProject((p) => {
      const step = p && redoStep(p.history, p.data);
      return step ? { ...p!, data: step.project, history: step.history } : p;
    });
  }, []);

  // Ctrl+Z, Ctrl+Y and Ctrl+Shift+Z undo and redo project edits, except in a text box, where
  // they act on the text as usual.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k !== 'z' && k !== 'y') return;
      if ((e.target as HTMLElement).closest('input[type="text"], input[type="search"], textarea, [role="dialog"]')) return;
      e.preventDefault();
      if (k === 'y' || e.shiftKey) redo();
      else undo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);

  const importMedia = useCallback(() => {
    if (!projectRef.current) {
      setMessage({ text: 'Create or open a project first, then import media into it.' });
      return;
    }
    setScreen('project');
    setImportRequests((n) => n + 1);
  }, []);

  const importCaptions = useCallback(() => {
    if (!projectRef.current) {
      setMessage({ text: 'Create or open a project first, then import captions into it.' });
      return;
    }
    setScreen('project');
    setCaptionRequests((n) => n + 1);
  }, []);

  const exportVideo = useCallback(() => {
    if (!projectRef.current) {
      setMessage({ text: 'Create or open a project first, then export it.' });
      return;
    }
    setScreen('project');
    setExportRequests((n) => n + 1);
  }, []);

  const exportCaptions = useCallback(() => {
    if (!projectRef.current) {
      setMessage({ text: 'Create or open a project first, then export its captions.' });
      return;
    }
    setScreen('project');
    setCaptionExportRequests((n) => n + 1);
  }, []);

  /** Captions > Add a caption, or Make captions from speech: in the open project. */
  const captionsMenu = useCallback((what: 'add' | 'speech') => {
    if (!projectRef.current) {
      setMessage({ text: what === 'add' ? 'Create or open a project first, then add captions to it.' : 'Create or open a project first, then make captions from its speech.' });
      return;
    }
    setScreen('project');
    if (what === 'add') setAddCaptionRequests((n) => n + 1);
    else setSpeechRequests((n) => n + 1);
  }, []);

  useEffect(
    () =>
      api.onMenu((command: MenuCommand) => {
        if (command === 'new-project') void startNew();
        else if (command === 'open-project') void open();
        else if (command === 'open-backup') openBackups();
        else if (command === 'save-project') void save(false);
        else if (command === 'save-project-as') void save(true);
        else if (command === 'close-project') void close();
        else if (command === 'import-media') importMedia();
        else if (command === 'import-captions') importCaptions();
        else if (command === 'export') exportVideo();
        else if (command === 'export-captions') exportCaptions();
        else if (command === 'add-caption') captionsMenu('add');
        else if (command === 'captions-from-speech') captionsMenu('speech');
        else if (command === 'show-settings') setScreen('settings');
        else if (command === 'show-about') setScreen('about');
        else if (command === 'undo') undo();
        else if (command === 'redo') redo();
        else if (command === 'show-shortcuts') setShowShortcuts(true);
      }),
    [startNew, open, openBackups, save, close, importMedia, importCaptions, exportVideo, exportCaptions, captionsMenu, undo, redo],
  );

  // Drops the editor doesn't take itself: a project file opens; media needs a project first.
  const onDrop = (event: React.DragEvent) => {
    event.preventDefault();
    const paths = [...event.dataTransfer.files].map((f) => api.pathForFile(f)).filter(Boolean);
    const projectFile = paths.find((p) => /\.pphant$/i.test(p));
    if (projectFile) void openPath(projectFile);
    else if (paths.length) setMessage({ text: projectRef.current ? 'To add media, go to the Project screen and drop it there.' : 'Create or open a project first, then drag media into it.' });
  };

  if (!info || !settings) return <div className="pp-app" />;

  return (
    <div className="pp-app" onDragOver={(e) => e.preventDefault()} onDrop={onDrop}>
      <nav className="pp-nav" aria-label="Main">
        <div className="pp-brand">
          <span className="pp-brand-logo">
            <Icon name="logo" size={48} />
          </span>
          <span className="pp-brand-name">PixelPhantΩ Studio</span>
        </div>
        <ul>
          {NAV.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className="pp-nav-item"
                aria-current={screen === item.id ? 'page' : undefined}
                disabled={item.id === 'project' && !project}
                onClick={() => setScreen(item.id)}
                // In a small window the menu shows only its icons: the name shows on hover.
                title={small ? item.label : undefined}
              >
                <Icon name={item.icon} />
                <span className="pp-nav-label">{item.label}</span>
              </button>
            </li>
          ))}
        </ul>
        {info.trial && (
          <p className="pp-trial" data-testid="trial-badge" title={small ? 'Trial mode: separate test data' : undefined}>
            Trial<span className="pp-trial-more"> mode: separate test data</span>
          </p>
        )}
      </nav>

      <main className="pp-main">
        {message && (
          <div className="pp-message" role="status" data-testid="message">
            <div>
              <p>{message.text}</p>
              {message.detail && message.detail.length > 0 && (
                <details>
                  <summary>Details</summary>
                  <ul className="pp-plain-list">
                    {message.detail.map((d) => (
                      <li key={d}>{d}</li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
            <button type="button" className="pp-icon-button" aria-label="Dismiss the message" onClick={() => setMessage(null)}>
              <Icon name="remove" size={18} />
            </button>
          </div>
        )}

        {screen === 'start' && (
          <Start
            recent={recent}
            rememberRecent={settings.rememberRecent}
            onNew={() => void startNew()}
            onOpen={() => void open()}
            onOpenRecent={(p) => void openPath(p)}
            onRemoveRecent={(p) => void api.removeRecent(p).then(setRecent)}
            onClearRecent={() => void api.clearRecent().then(setRecent)}
            recoverable={recoverable}
            onRecover={(id) => void recover(id)}
            onDiscardRecovered={discardRecovered}
          />
        )}
        {/* The editor stays loaded on other screens, so its preview and tabs are as you left them. */}
        {project && (
          <Editor
            key={project.session}
            visible={screen === 'project'}
            project={project.data}
            name={project.backup ? projectName(project.backup.suggest) : projectName(project.path)}
            path={project.path}
            mediaBase={project.backup?.base ?? null}
            unsaved={isUnsaved(project)}
            canUndo={project.history.past.length > 0}
            canRedo={project.history.future.length > 0}
            onUndo={undo}
            onRedo={redo}
            onShortcuts={() => setShowShortcuts(true)}
            explorerFolder={settings.explorerFolder}
            previewVolume={settings.previewVolume}
            previewMuted={settings.previewMuted}
            onPreviewVolume={(c) => void changeSettings(c)}
            timelineHeight={settings.timelineHeight}
            onTimelineHeight={(h) => void changeSettings({ timelineHeight: h })}
            envelopeHintSeen={settings.envelopeHintSeen}
            onEnvelopeHintSeen={() => void changeSettings({ envelopeHintSeen: true })}
            previewCopies={settings.previewCopies}
            previewQuality={settings.previewQuality}
            onPreviewQuality={(q) => void changeSettings({ previewQuality: q })}
            importRequests={importRequests}
            captionRequests={captionRequests}
            exportRequests={exportRequests}
            captionExportRequests={captionExportRequests}
            addCaptionRequests={addCaptionRequests}
            speechRequests={speechRequests}
            onSaveCopy={writeCopy}
            exportSoftware={info.exportSoftware}
            cacheGeneration={cacheGeneration}
            update={update}
            onSave={() => void save(false)}
            onMessage={setMessage}
          />
        )}
        {screen === 'settings' && (
          <Settings
            settings={settings}
            onChange={(c) => void changeSettings(c)}
            onSettings={setSettings}
            onClearCache={async () => {
              await api.cacheClear();
              forgetAll();
              // Preview copies went too: the preview goes back to the original files until they're made again.
              copies.reset();
              setCacheGeneration((n) => n + 1);
              setMessage({ text: 'The cache is cleared. Thumbnails, waveforms and preview copies are made again when they are next needed.' });
            }}
          />
        )}
        {screen === 'about' && <About version={info.version} trial={info.trial} />}
      </main>

      {showShortcuts && <Shortcuts onClose={() => setShowShortcuts(false)} />}
      {showBackups && project?.path && <BackupsDialog projectPath={project.path} name={projectName(project.path)} onOpen={(p) => void openBackup(p)} onClose={() => setShowBackups(false)} />}
      {offerRecovery && recoverable.length > 0 && (
        <RecoverDialog items={recoverable} onRecover={(id) => void recover(id)} onDiscard={discardRecovered} onLater={() => setOfferRecovery(false)} />
      )}
      {discarding && (
        <Dialog title="Discard the recovered work?" onCancel={() => setDiscarding(null)} testId="discard-recovery-dialog">
          <p>
            {discarding.ok
              ? `The changes autosave kept for ${discarding.name} are deleted. This can't be undone.`
              : "The damaged recovery copy is deleted. This can't be undone."}
          </p>
          {discarding.ok && discarding.projectPath && <p className="pp-muted">The project file itself isn't changed.</p>}
          <div className="pp-dialog-buttons">
            <button type="button" className="pp-button" onClick={() => setDiscarding(null)}>
              Keep it
            </button>
            <button
              type="button"
              className="pp-button pp-primary"
              onClick={() => {
                const id = discarding.id;
                setDiscarding(null);
                void api.discardRecovery(id).then((list) => {
                  setRecoverable(list);
                  if (list.length === 0) setOfferRecovery(false);
                });
              }}
            >
              Discard
            </button>
          </div>
        </Dialog>
      )}
      {choosingPreset && <NewProjectDialog onCreate={createProject} onCancel={() => setChoosingPreset(false)} />}
    </div>
  );
}

function NewProjectDialog({ onCreate, onCancel }: { onCreate: (presetId: string) => void; onCancel: () => void }) {
  const [choice, setChoice] = useState(DEFAULT_PRESET.id);
  return (
    <Dialog title="New project" onCancel={onCancel} testId="new-project-dialog">
      <p className="pp-muted">Choose the size and frame rate the project works in. You can change it later. It's saved as a .{PROJECT_EXTENSION} file when you first save.</p>
      <fieldset className="pp-section">
        <legend className="pp-strong">Size and frame rate</legend>
        <div className="pp-stack">
          {PROJECT_PRESETS.map((p) => (
            <label key={p.id} className="pp-choice">
              <input type="radio" name="new-preset" value={p.id} checked={choice === p.id} onChange={() => setChoice(p.id)} />
              {p.label}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="pp-dialog-buttons">
        <button type="button" className="pp-button" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="pp-button pp-primary" onClick={() => onCreate(choice)}>
          Create project
        </button>
      </div>
    </Dialog>
  );
}
