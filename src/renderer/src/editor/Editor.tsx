import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fileName, type ExplorerEntry } from '../../../shared/media';
import { frameRateText, presetOf, PROJECT_PRESETS, type Project } from '../../../shared/project';
import { findByPath, folderOf, type MediaItem } from '../../../shared/projectMedia';
import { Dialog } from '../components/Dialog';
import { Icon } from '../components/Icon';
import { carriesFiles, droppedPaths } from './drag';
import { ExplorerPanel } from './ExplorerPanel';
import { ExportDialog } from './ExportDialog';
import { CaptionExportDialog } from './CaptionExportDialog';
import { SpeechDialog, SpeechStrip } from './SpeechDialog';
import { captionsFromSpeech, type SpeechProgress, type SpeechSource } from '../media/speech';
import { CAPTION_LANGUAGES, languageName } from '../../../shared/captions';
import { MediaPanel } from './MediaPanel';
import { allClips, clipEnd, deleteClips, findClip, insertMedia, timelineEnd } from '../../../shared/timeline';
import type { Update } from '../App';
import type { TimelineState } from '../media/timelinePlayer';
import { Mixer } from './Mixer';
import { Scopes } from './Scopes';
import type { EnvelopeKind } from '../../../shared/envelopes';
import { ClipPanel, pictureOf } from './ClipPanel';
import { trackName } from '../../../shared/tracks';
import { Preview, type PreviewHandle, type PreviewMode, type PreviewSource, type Transport } from './Preview';
import { useTimelineHeight } from './Splitter';
import { Timeline, type LutTarget, type TimelineControls } from './Timeline';
import { dropLut, setColour, setTrackColour } from '../../../shared/colour';
import { useProjectMedia, type ImportReport } from './useProjectMedia';
import { TransitionsPanel } from './TransitionsPanel';
import { copies, wantsCopy } from '../media/copies';
import type { PreviewQuality } from '../../../shared/settings';
import { TitlesPanel } from './TitlesPanel';
import { insertTitle } from '../../../shared/titles';
import { transitionNearPlayhead } from '../../../shared/transitions';
import { captionFormatOf, MAX_CAPTION_BYTES, readCaptions, type Cue } from '../../../shared/captionFiles';
import { captionTracks, insertCaption, languageFromFile, neighbourCaption, placeCues, setCaptionLanguage, trackNameFromFile } from '../../../shared/captions';
import { MAX_CAPTION_TRACKS } from '../../../shared/project';
import { timecode } from '../../../shared/media';
import { useSmallWindow } from '../smallWindow';

const api = window.pixelphant;

type Tab = 'media' | 'explorer' | 'mixer' | 'scopes' | 'clip' | 'transitions' | 'titles';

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
  mediaBase = null,
  unsaved,
  explorerFolder,
  previewVolume,
  previewMuted,
  onPreviewVolume,
  timelineHeight,
  onTimelineHeight,
  envelopeHintSeen,
  previewCopies = true,
  previewQuality = 'full',
  onPreviewQuality,
  onEnvelopeHintSeen,
  importRequests,
  captionRequests = 0,
  exportRequests,
  captionExportRequests = 0,
  addCaptionRequests = 0,
  speechRequests = 0,
  onSaveCopy,
  exportSoftware,
  cacheGeneration,
  update,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onShortcuts,
  onSave,
  onMessage,
}: {
  visible: boolean;
  project: Project;
  name: string;
  path: string | null;
  /** Where a backup opened as a copy was read from (stop 4a): its media's relative paths are from there. */
  mediaBase?: string | null;
  unsaved: boolean;
  explorerFolder: string;
  previewVolume: number;
  previewMuted: boolean;
  onPreviewVolume: (change: { previewVolume?: number; previewMuted?: boolean }) => void;
  /** The timeline's height from the settings (0: its usual height). */
  timelineHeight: number;
  onTimelineHeight: (height: number) => void;
  /** Whether the first-time note on envelope points has been seen (a setting), and saying it has. */
  envelopeHintSeen: boolean;
  /** Make preview copies of footage bigger than 1080p by themselves (stop 2g, Settings). */
  previewCopies?: boolean;
  /** How sharp the timeline's preview is drawn (stop 2g). Never the export. */
  previewQuality?: PreviewQuality;
  onPreviewQuality?: (q: PreviewQuality) => void;
  onEnvelopeHintSeen: () => void;
  /** Bumped by File > Import media. */
  importRequests: number;
  /** Bumped by Captions > Import captions (stop 3d). */
  captionRequests?: number;
  /** Bumped by File > Export. */
  exportRequests: number;
  /** Bumped by Captions > Export captions (stop 3e). */
  captionExportRequests?: number;
  /** Bumped by Captions > Add a caption, and Make captions from speech (docs/Plan_PreviewCopyFixes.md). */
  addCaptionRequests?: number;
  speechRequests?: number;
  /** Writes the project's recovery copy now, before something long (docs/Plan_ReloadRecovery.md). */
  onSaveCopy?: () => void;
  /** Whole-app tests only: export on the processor. */
  exportSoftware: boolean;
  /** Bumped when the cache is cleared. */
  cacheGeneration: number;
  update: Update;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onShortcuts: () => void;
  onSave: () => void;
  onMessage: (m: EditorMessage | null) => void;
}) {
  const [tab, setTab] = useState<Tab>('media');
  const editorRef = useRef<HTMLDivElement>(null);
  const splitter = useTimelineHeight(editorRef, timelineHeight, onTimelineHeight);
  const small = useSmallWindow();
  const [preview, setPreview] = useState<PreviewSource | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // The clips selected on the timeline, for the Clip tab and the picture's outline in the preview.
  const [selectedClips, setSelectedClips] = useState<string[]>([]);
  // A track chosen from its menu (Opacity and blend mode), shown in the Clip tab.
  const [layerTrack, setLayerTrack] = useState<string | null>(null);
  // Which envelope the timeline's clips show (stop 2c); the Clip tab and the Mixer can show one too.
  const [envelope, setEnvelope] = useState<EnvelopeKind | null>(null);
  const picture = useMemo(() => pictureOf(project, selectedClips), [project, selectedClips]);
  // The clip the Position and crop view shows (docs/Plan_PanCrop.md), while it's open.
  const [panCrop, setPanCrop] = useState<string | null>(null);
  const [tabDrop, setTabDrop] = useState(false);
  const [confirm, setConfirm] = useState<{ item: MediaItem; path: string; why: 'different' | 'changed' } | null>(null);
  const handle = useMemo<PreviewHandle>(() => ({ player: null, timeline: null }), []);
  const [mode, setMode] = useState<PreviewMode>('timeline');
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const [tl, setTl] = useState<TimelineState | null>(null);
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  // Leaving the editor pauses playback.
  useEffect(() => {
    if (!visible) {
      handle.player?.pause();
      handle.timeline?.pause();
    }
  }, [visible, handle]);
  const media = useProjectMedia(project, path ?? mediaBase, update, cacheGeneration);
  const readyKey = Object.entries(media.views)
    .filter(([, v]) => v.state === 'ready')
    .map(([id]) => id)
    .sort()
    .join('|');
  const readyMedia = useMemo(() => new Set(readyKey ? readyKey.split('|') : []), [readyKey]);
  // A project opened: copies stopped with their Stop button may be made by themselves again.
  useEffect(() => copies.forgetStopped(), []);
  // Preview copies (stop 2g): copies made before are found for every video, and footage bigger than
  // 1080p gets one made in the background, unless that's turned off in Settings.
  useEffect(() => {
    // Copies of files taken out of the project stop (docs/Plan_PreviewCopyFixes.md).
    copies.keepOnly(project.media);
    for (const m of project.media) if (readyMedia.has(m.id)) void copies.ensure(m, previewCopies && wantsCopy(m));
  }, [project.media, readyMedia, previewCopies, cacheGeneration]);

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

  // ---- importing captions (stop 3d) ----

  /** Caption files read and waiting for the question of where they start. */
  const [captionImport, setCaptionImport] = useState<{ files: { name: string; cues: Cue[]; notes: string[]; language?: string }[]; problems: string[] } | null>(null);
  const [captionStart, setCaptionStart] = useState<'start' | 'playhead'>('start');

  /** Reads one caption file through the bridge (only ever read), with its size limit. */
  const readCaptionFile = useCallback(async (filePath: string): Promise<{ ok: true; name: string; cues: Cue[]; notes: string[]; language?: string } | { ok: false; name: string; message: string }> => {
    const name = fileName(filePath);
    const format = captionFormatOf(filePath);
    if (!format) return { ok: false, name, message: 'Only SRT (.srt) and WebVTT (.vtt) caption files can be imported.' };
    const opened = await api.openMedia(filePath);
    if (!opened.ok) return { ok: false, name, message: opened.message };
    try {
      if (opened.size > MAX_CAPTION_BYTES) return { ok: false, name, message: `It's too big to be captions (over ${MAX_CAPTION_BYTES / 1024 / 1024} MB).` };
      const bytes = await api.readMedia(opened.handle, 0, opened.size);
      const r = readCaptions(bytes, format);
      if (!r.ok) return { ok: false, name, message: r.message };
      return { ok: true, name, cues: r.cues, notes: r.notes, language: languageFromFile(name) };
    } catch {
      return { ok: false, name, message: "It couldn't be read. Check it isn't open in another program." };
    } finally {
      await api.closeMedia(opened.handle);
    }
  }, []);

  /** Reads caption files (from Captions > Import captions, or dropped on the timeline), then asks where they start. */
  const loadCaptions = useCallback(
    async (paths: string[]) => {
      if (paths.length === 0) return;
      const room = MAX_CAPTION_TRACKS - captionTracks(project).length;
      if (room <= 0) return onMessage({ text: `There are already ${MAX_CAPTION_TRACKS} caption tracks, the most there can be. Remove one to import more captions.` });
      const read = await Promise.all(paths.slice(0, room).map(readCaptionFile));
      const problems = read.flatMap((r) => (r.ok ? [] : [`${r.name}: ${r.message}`]));
      if (paths.length > room) problems.push(`Only ${room === 1 ? '1 more caption track fits' : `${room} more caption tracks fit`}, so ${paths.length - room === 1 ? '1 file was' : `${paths.length - room} files were`} left out.`);
      const files = read.flatMap((r) => (r.ok ? [r] : []));
      if (files.length === 0) {
        const one = read.length === 1 && !read[0].ok ? read[0] : null;
        return onMessage(one ? { text: `${one.name} couldn't be imported. ${one.message}` } : { text: "The caption files couldn't be imported.", detail: problems });
      }
      setCaptionStart('start');
      setCaptionImport({ files, problems });
    },
    [project, readCaptionFile, onMessage],
  );

  const chooseCaptions = useCallback(async () => {
    const chosen = await api.chooseCaptions();
    if (chosen) await loadCaptions([chosen]);
  }, [loadCaptions]);

  useEffect(() => {
    if (captionRequests > 0) void chooseCaptions();
    // Only when Captions > Import captions is chosen.
  }, [captionRequests]);

  /** Puts the read captions on new caption tracks, from the start or the playhead: one undo step. */
  const placeCaptions = () => {
    const job = captionImport;
    if (!job) return;
    setCaptionImport(null);
    const offset = captionStart === 'playhead' ? (handle.timeline?.current.frame ?? 0) : 0;
    // Worked out here, so the message can say what happened; the edit is then one step.
    let q = project;
    const placed: { name: string; count: number; notes: string[] }[] = [];
    for (const file of job.files) {
      const r = placeCues(q, file.cues, trackNameFromFile(file.name), offset);
      if (!r.trackId) break;
      q = file.language ? setCaptionLanguage(r.project, r.trackId, file.language) : r.project;
      placed.push({ name: trackNameFromFile(file.name), count: r.count, notes: r.notes });
    }
    const result = q;
    update(() => result);
    const total = placed.reduce((n, x) => n + x.count, 0);
    const detail = [...new Set([...job.files.flatMap((f) => f.notes), ...placed.flatMap((x) => x.notes)]), ...job.problems];
    onMessage({
      text: `Added ${total === 1 ? '1 caption' : `${total} captions`} on ${placed.length === 1 ? `a new caption track, ${placed[0].name}` : `${placed.length} new caption tracks`}. Ctrl+Z undoes this.`,
      detail: detail.length ? detail : undefined,
    });
    setMode('timeline');
  };

  // ---- captions from speech (stop 3f) ----

  /** The window asking what to listen to; `clipId` when opened from a sound clip's menu. */
  const [speechAsk, setSpeechAsk] = useState<{ clipId?: string } | null>(null);
  /** The work going on: how far it's got, and how to cancel it. Only one at a time. */
  const [speechJob, setSpeechJob] = useState<{ progress: SpeechProgress; abort: AbortController } | null>(null);
  const speechAbort = useRef<AbortController | null>(null);
  // Closing the project (or the app) stops it.
  useEffect(() => () => speechAbort.current?.abort(), []);

  const askSpeech = (clipId?: string) => {
    if (speechAbort.current) return onMessage({ text: 'Captions are already being made from speech. Wait for them, or cancel, first.' });
    if (captionTracks(project).length >= MAX_CAPTION_TRACKS) return onMessage({ text: `There are already ${MAX_CAPTION_TRACKS} caption tracks, the most there can be. Remove one to make captions from speech.` });
    setSpeechAsk({ clipId });
  };

  const startSpeech = async (source: SpeechSource, language: string | null) => {
    setSpeechAsk(null);
    // Making captions is long and uses a lot of memory: the work so far is kept first.
    onSaveCopy?.();
    const abort = new AbortController();
    speechAbort.current = abort;
    setSpeechJob({ progress: { stage: 'mixing', done: 0, total: 0 }, abort });
    const r = await captionsFromSpeech({
      project,
      ready: readyMedia,
      source,
      language,
      signal: abort.signal,
      onProgress: (progress) => {
        if (speechAbort.current === abort) setSpeechJob({ progress, abort });
      },
    });
    if (speechAbort.current !== abort) return;
    speechAbort.current = null;
    setSpeechJob(null);
    if (!r.ok) {
      // Cancelled: nothing on the timeline changed.
      if (r.cancelled) return onMessage({ text: 'Stopped making captions from speech. Nothing was added.' });
      return onMessage({ text: r.message });
    }
    if (r.cues.length === 0) return onMessage({ text: 'No speech was heard, so no captions were made.' });
    const offered = CAPTION_LANGUAGES.some((l) => l.id === r.language);
    let added: { count: number; trackId: string | null } = { count: 0, trackId: null };
    // On the project as it is now: you may have kept working meanwhile.
    update((p) => {
      const placed = placeCues(p, r.cues, 'From speech', 0);
      added = { count: placed.count, trackId: placed.trackId };
      if (!placed.trackId) return p;
      return offered ? setCaptionLanguage(placed.project, placed.trackId, r.language) : placed.project;
    });
    if (!added.trackId) return onMessage({ text: `There are already ${MAX_CAPTION_TRACKS} caption tracks, so the captions from speech couldn't be added. Remove a caption track and try again.` });
    onMessage({
      text: `Made ${added.count === 1 ? '1 caption' : `${added.count} captions`} from speech, in ${offered ? languageName(r.language) : 'the language heard'}, on a new caption track, From speech. Check them: speech to text makes mistakes, especially with names. Ctrl+Z undoes this.`,
    });
  };

  const cancelSpeech = () => speechAbort.current?.abort();

  // ---- typing captions (stop 3d) ----

  const [focusCaption, setFocusCaption] = useState(0);
  // A text box waiting to take the keyboard; Escape straight after cancels it, so it can't take the keyboard back.
  const focusWaiting = useRef(0);
  /** A caption was added, or F2 pressed on one: the Clip tab opens on it, ready to type. */
  const editCaption = useCallback(() => {
    setTab('clip');
    const n = ++focusWaiting.current;
    requestAnimationFrame(() => {
      if (n === focusWaiting.current) setFocusCaption((x) => x + 1);
    });
  }, []);

  /** Tab in a caption's text: on to the next caption on its track (a new one at the playhead if there's none), or Shift+Tab back. */
  const captionNext = (id: string, back: boolean) => {
    const next = neighbourCaption(project, id, back);
    const playing = (handle.timeline?.current.rate ?? 0) !== 0;
    if (next) {
      // The Clip tab moves to it at once, so the next letters typed go into it.
      setSelectedClips([next.id]);
      setSelectRequest((x) => ({ ids: [next.id], n: (x?.n ?? 0) + 1 }));
      if (!playing) handle.timeline?.seekFrame(next.at);
      editCaption();
      return;
    }
    if (back) return;
    const f = findClip(project, id);
    if (!f) return;
    const r = insertCaption(project, Math.max(handle.timeline?.current.frame ?? 0, clipEnd(f.clip)), f.track.id);
    if (!r.clipId) return onMessage({ text: 'That caption track is locked, so a caption can’t go on it.' });
    update(() => r.project);
    setSelectedClips([r.clipId]);
    setSelectRequest((x) => ({ ids: [r.clipId!], n: (x?.n ?? 0) + 1 }));
    editCaption();
  };

  /** Escape in a caption's text: the keyboard goes back to the caption on the timeline. */
  const captionDone = (id: string) => {
    focusWaiting.current++;
    // At once, so a key pressed straight after (Delete, say) goes to the caption, not the text box.
    document.querySelector<HTMLElement>(`[data-testid="clip"][data-id="${id}"]`)?.focus();
  };

  const [exporting, setExporting] = useState(false);
  const openExport = useCallback(() => {
    if (timelineEnd(project) === 0) {
      onMessage({ text: 'Put some clips on the timeline first, then export.' });
      return;
    }
    handle.player?.pause();
    handle.timeline?.pause();
    setExporting(true);
  }, [project, handle, onMessage]);
  useEffect(() => {
    if (exportRequests > 0) openExport();
    // Only when File > Export is chosen.
  }, [exportRequests]);
  const [exportingCaptions, setExportingCaptions] = useState(false);
  useEffect(() => {
    if (captionExportRequests > 0) setExportingCaptions(true);
    // Only when Captions > Export captions is chosen.
  }, [captionExportRequests]);

  const showItem = (item: MediaItem) => {
    setSelectedId(item.id);
    // A LUT has no picture of its own to show (stop 3b).
    if (item.kind === 'lut') return;
    setMode('file');
    setPreview({ path: item.path, name: fileName(item.path), kind: item.kind, inProject: true, wave: media.views[item.id]?.wave ?? null });
  };

  const showExplorerEntry = (entry: ExplorerEntry) => {
    if (entry.kind !== 'video' && entry.kind !== 'audio' && entry.kind !== 'image') return;
    const item = findByPath(project, entry.path);
    setSelectedId(item?.id ?? null);
    setMode('file');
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

  const [removing, setRemoving] = useState<{ item: MediaItem; clips: number } | null>(null);

  /** Removes a file from the project; if clips use it, asks first, then removes those too. */
  const remove = (item: MediaItem, withClips = false) => {
    if (item.kind === 'lut') {
      // A LUT comes off the clips and tracks it's on, in the same step (stop 3b).
      const used = dropLut(project, item.id).count;
      update((p) => {
        const q = dropLut(p, item.id).project;
        return { ...q, media: q.media.filter((m) => m.id !== item.id) };
      });
      if (selectedId === item.id) setSelectedId(null);
      onMessage({
        text: `Removed ${fileName(item.path)} from the project${used ? `, and took it off ${used === 1 ? 'the clip or track' : `the ${used} clips and tracks`} it was on` : ''}. The file itself hasn't been touched.${used ? ' Ctrl+Z puts it back.' : ''}`,
      });
      return;
    }
    const used = clipsUsing(project, item.id);
    if (used > 0 && !withClips) return setRemoving({ item, clips: used });
    if (used > 0) {
      // One edit, so one Ctrl+Z puts the file and its clips back.
      update((p) => {
        const q = deleteClips(p, allClips(p).filter((c) => c.media === item.id).map((c) => c.id));
        return { ...q, media: q.media.filter((m) => m.id !== item.id) };
      });
    } else if (!media.remove(item.id)) return;
    if (selectedId === item.id) {
      setSelectedId(null);
      setPreview(null);
    }
    onMessage({
      text: `Removed ${fileName(item.path)} from the project${used ? `, and its ${used === 1 ? 'clip' : `${used} clips`} from the timeline` : ''}. The file itself hasn't been touched.${used ? ' Ctrl+Z puts them back.' : ''}`,
    });
  };

  // Player keys: Space, J/K/L, arrows, Home/End, as in other editors: they work wherever the
  // focus is, except while typing or in a dialog. In the Explorer's list, the arrows, Home and End
  // move through the list; Space and J/K/L still play. Buttons still work with Enter.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!visibleRef.current) return;
      const t = e.target as HTMLElement;
      if (t.closest('input, select, textarea, [role="dialog"]') || e.ctrlKey || e.altKey || e.metaKey) return;
      const p: Transport | null = modeRef.current === 'timeline' ? handle.timeline : handle.player;
      if (!p) return;
      const k = e.key.toLowerCase();
      if (t.closest('.pp-explorer-list') && (k.startsWith('arrow') || k === 'home' || k === 'end')) return;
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

  // Using the timeline shows it in the preview, unless the Position and crop view is open: it stays.
  // A new title (stop 2e): the Clip tab opens on it, with its text box ready to type into.
  const [focusTitle, setFocusTitle] = useState(0);
  const [selectRequest, setSelectRequest] = useState<{ ids: string[]; n: number } | null>(null);
  const titleAdded = useCallback(() => {
    setTab('clip');
    // After the selection reaches the Clip tab.
    requestAnimationFrame(() => setFocusTitle((n) => n + 1));
  }, []);
  const activateTimeline = useCallback(() => setMode((m) => (m === 'pancrop' ? m : 'timeline')), []);

  /** Opens the Position and crop view for a picture clip (the playhead goes onto it), or closes it. */
  const openPanCrop = useCallback(
    (clipId: string | null) => {
      if (!clipId) {
        setPanCrop(null);
        setMode('timeline');
        return;
      }
      const f = findClip(project, clipId);
      if (!f || f.track.kind !== 'video') return;
      // A title has no picture of its own to crop: it's moved and sized in the preview and the Clip tab.
      if (f.clip.title) return onMessage({ text: 'A title has no Position and crop view: drag it in the preview, or set where it sits in the Clip tab.' });
      if (f.track.lock) return onMessage({ text: `${trackName(project, f.track)} is locked. Unlock it to change its clips.` });
      setPanCrop(clipId);
      setMode('pancrop');
      // Its numbers are in the Clip tab beside it.
      setTab('clip');
      const at = handle.timeline?.current.frame ?? 0;
      if (at < f.clip.at || at >= clipEnd(f.clip)) handle.timeline?.seekFrame(f.clip.at);
    },
    [project, handle, onMessage],
  );
  // The view closes if its clip goes (deleted, or undone away).
  useEffect(() => {
    if (panCrop && !findClip(project, panCrop)) {
      setPanCrop(null);
      setMode((m) => (m === 'pancrop' ? 'timeline' : m));
    }
  }, [project, panCrop]);

  const controls = useMemo<TimelineControls>(
    () => ({
      frame: tl?.frame ?? 0,
      seek: (frame) => {
        setMode((m) => (m === 'pancrop' ? m : 'timeline'));
        handle.timeline?.seekFrame(frame);
      },
      preview: (p, frame) => {
        setMode((m) => (m === 'pancrop' ? m : 'timeline'));
        handle.timeline?.showPreview(p, frame);
      },
      endPreview: () => handle.timeline?.endPreview(),
    }),
    [tl?.frame, handle],
  );

  /** Files dropped on the timeline: added to Project media (if they're new) and placed, in one step. */
  const dropOnTimeline = useCallback(
    async (paths: string[], frame: number, track = 1) => {
      const fresh = paths.filter((p) => !findByPath(project, p));
      let placedAt = frame;
      const r = await media.importPaths(fresh, (q) => {
        const ids = paths.map((p) => findByPath(q, p)?.id).filter((id): id is string => !!id);
        const placed = insertMedia(q, ids, frame, track);
        placedAt = placed.at;
        return placed.project;
      });
      report(r);
      setMode('timeline');
      handle.timeline?.seekFrame(placedAt);
    },
    [project, media, report, handle],
  );

  /** `.cube` files dropped on a clip or a video track (stop 3b): added to Project media if they're new, and the last put on it, in one step. */
  const dropLuts = useCallback(
    async (paths: string[], target: LutTarget) => {
      const fresh = paths.filter((p) => !findByPath(project, p));
      let name: string | null = null;
      const r = await media.importPaths(fresh, (q) => {
        const id = [...paths].reverse().map((p) => findByPath(q, p)?.id).find((x): x is string => !!x);
        if (!id) return q;
        name = fileName(q.media.find((m) => m.id === id)!.path);
        return target.clipId ? setColour(q, [target.clipId], { lut: { media: id } }) : setTrackColour(q, target.trackId, { lut: { media: id } });
      });
      report(r);
      if (name && r.skipped.length === 0) {
        const t = project.tracks.find((x) => x.id === target.trackId);
        onMessage({ text: target.clipId ? `${name} is on the clip. Its strength is in the Clip tab's Colour part.` : `${name} is on all of ${t ? trackName(project, t) : 'the track'}.` });
      }
    },
    [project, media, report, onMessage],
  );

  const s = project.settings;
  const preset = presetOf(s);

  return (
    <div
      className="pp-editor"
      ref={editorRef}
      style={
        splitter.height !== null
          ? { gridTemplateRows: `auto minmax(14rem, 1fr) auto ${splitter.height}px` }
          : // In a small window the timeline's usual height grows with its tracks only while the panels above keep their room.
            small && splitter.max !== null
            ? { gridTemplateRows: `auto minmax(14rem, 1fr) auto fit-content(${splitter.max}px)` }
            : undefined
      }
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
            {/* In a small window the line under the name is hidden, and shows in the name's tooltip. */}
            <h1 data-testid="project-name" title={small ? (path ?? 'Not saved yet.') : undefined}>
              {name}
            </h1>
            <span data-testid="save-state" className={unsaved ? 'pp-warning' : 'pp-muted'}>
              {unsaved ? 'Unsaved changes' : 'All changes saved'}
            </span>
          </div>
          <span className="pp-muted pp-ellipsis pp-editor-path" data-testid="project-path" title={path ?? ''}>
            {path ?? 'Not saved yet.'}
          </span>
        </div>
        <label className="pp-field pp-compact">
          <span className="pp-editor-size-label">Size and frame rate</span>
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
        <button type="button" className="pp-button" onClick={openExport} data-testid="export-button" title="Export the timeline as a video file (Ctrl+E)">
          <Icon name="export" />
          Export…
        </button>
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
            <button type="button" role="tab" id="tab-mixer" aria-selected={tab === 'mixer'} aria-controls="panel-mixer" className="pp-tab" onClick={() => setTab('mixer')} data-testid="tab-mixer">
              <Icon name="mixer" size={18} />
              Mixer
            </button>
            <button type="button" role="tab" id="tab-scopes" aria-selected={tab === 'scopes'} aria-controls="panel-scopes" className="pp-tab" onClick={() => setTab('scopes')} data-testid="tab-scopes">
              <Icon name="scopes" size={18} />
              Scopes
            </button>
            <button type="button" role="tab" id="tab-clip" aria-selected={tab === 'clip'} aria-controls="panel-clip" className="pp-tab" onClick={() => setTab('clip')} data-testid="tab-clip">
              <Icon name="image" size={18} />
              Clip
            </button>
            <button
              type="button"
              role="tab"
              id="tab-transitions"
              aria-selected={tab === 'transitions'}
              aria-controls="panel-transitions"
              className="pp-tab"
              onClick={() => setTab('transitions')}
              data-testid="tab-transitions"
            >
              <Icon name="transition" size={18} />
              Transitions
            </button>
            <button type="button" role="tab" id="tab-titles" aria-selected={tab === 'titles'} aria-controls="panel-titles" className="pp-tab" onClick={() => setTab('titles')} data-testid="tab-titles">
              <Icon name="title" size={18} />
              Titles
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
          <div role="tabpanel" id="panel-mixer" aria-labelledby="tab-mixer" hidden={tab !== 'mixer'} className="pp-tabpanel">
            <Mixer project={project} update={update} handle={handle} visible={visible && tab === 'mixer'} selected={selectedClips} envelope={envelope} onEnvelope={setEnvelope} />
          </div>
          <div role="tabpanel" id="panel-scopes" aria-labelledby="tab-scopes" hidden={tab !== 'scopes'} className="pp-tabpanel">
            <Scopes handle={handle} visible={visible && tab === 'scopes'} showingFile={mode === 'file'} />
          </div>
          <div role="tabpanel" id="panel-clip" aria-labelledby="tab-clip" hidden={tab !== 'clip'} className="pp-tabpanel">
            <ClipPanel
              project={project}
              update={update}
              selected={selectedClips}
              trackId={layerTrack}
              onPanCrop={openPanCrop}
              showing={mode === 'pancrop' ? panCrop : null}
              envelope={envelope}
              onEnvelope={setEnvelope}
              focusTitle={focusTitle}
              focusCaption={focusCaption}
              onCaptionNext={captionNext}
              onCaptionDone={captionDone}
              views={media.views}
            />
          </div>
          <div role="tabpanel" id="panel-titles" aria-labelledby="tab-titles" hidden={tab !== 'titles'} className="pp-tabpanel">
            <TitlesPanel
              onAdd={(style) => {
                activateTimeline();
                const r = insertTitle(project, style, controls.frame);
                if (!r.clipId) return onMessage({ text: 'The highest video track is locked, so a title can’t go on it.' });
                update(() => r.project);
                setSelectRequest((x) => ({ ids: [r.clipId!], n: (x?.n ?? 0) + 1 }));
                titleAdded();
                onMessage({ text: 'Added a title. Type its text in the Clip tab.' });
              }}
            />
          </div>
          <div role="tabpanel" id="panel-transitions" aria-labelledby="tab-transitions" hidden={tab !== 'transitions'} className="pp-tabpanel">
            <TransitionsPanel
              onApply={(kind, dir) => {
                activateTimeline();
                const r = transitionNearPlayhead(project, controls.frame, kind, dir);
                if (r.project !== project) update(() => r.project);
                onMessage({ text: r.message });
              }}
            />
          </div>
        </section>

        <Preview
          mode={mode}
          onMode={setMode}
          source={preview}
          project={project}
          readyMedia={readyMedia}
          onAdd={(p) => void addPaths([p])}
          handle={handle}
          onTimelineState={setTl}
          volume={previewVolume}
          muted={previewMuted}
          onVolume={onPreviewVolume}
          quality={previewQuality}
          onQuality={onPreviewQuality}
          picture={picture}
          update={update}
          panCrop={panCrop}
          onPanCrop={openPanCrop}
        />
      </div>

      {splitter.bar}

      {speechJob && <SpeechStrip progress={speechJob.progress} onCancel={cancelSpeech} />}

      <Timeline
        grow={splitter.height !== null}
        visible={visible}
        project={project}
        views={media.views}
        update={update}
        controls={controls}
        playing={mode === 'timeline' && (tl?.rate ?? 0) !== 0}
        selectedMediaId={selectedId && project.media.some((m) => m.id === selectedId) ? selectedId : null}
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={onUndo}
        onRedo={onRedo}
        onShortcuts={onShortcuts}
        onActivate={activateTimeline}
        onDropPaths={(paths, frame, track) => void dropOnTimeline(paths, frame, track)}
        onDropLuts={(paths, target) => void dropLuts(paths, target)}
        onMessage={(text) => onMessage({ text })}
        onSelection={(ids) => {
          setSelectedClips(ids);
          if (ids.length) setLayerTrack(null);
        }}
        onPanCrop={openPanCrop}
        envelope={envelope}
        onEnvelope={setEnvelope}
        envelopeHintSeen={envelopeHintSeen}
        onEnvelopeHintSeen={onEnvelopeHintSeen}
        onTitleAdded={titleAdded}
        onCaptionAdded={editCaption}
        onEditCaption={editCaption}
        onDropCaptions={(paths) => void loadCaptions(paths)}
        onImportCaptions={() => void chooseCaptions()}
        onCaptionsFromSpeech={askSpeech}
        addCaptionRequests={addCaptionRequests}
        speechRequests={speechRequests}
        selectRequest={selectRequest}
        onTrackLayer={(id) => {
          setLayerTrack(id);
          setTab('clip');
        }}
      />

      {exporting && <ExportDialog project={project} projectPath={path} name={name} ready={readyMedia} forceSoftware={exportSoftware} onClose={() => setExporting(false)} />}
      {speechAsk && <SpeechDialog project={project} clipId={speechAsk.clipId} onStart={(source, language) => void startSpeech(source, language)} onCancel={() => setSpeechAsk(null)} />}
      {exportingCaptions && <CaptionExportDialog project={project} projectPath={path} name={name} onClose={() => setExportingCaptions(false)} />}
      {captionImport && (
        <Dialog title="Import captions" onCancel={() => setCaptionImport(null)} testId="caption-import-dialog">
          <p>
            {captionImport.files.length === 1
              ? `${captionImport.files[0].name}: ${captionImport.files[0].cues.length === 1 ? '1 caption' : `${captionImport.files[0].cues.length} captions`}. They go on a new caption track.`
              : `${captionImport.files.length} files, each on a new caption track: ${captionImport.files.map((f) => f.name).join(', ')}.`}
          </p>
          <fieldset className="pp-fields">
            <legend className="pp-strong">Start them at</legend>
            <label className="pp-check">
              <input type="radio" name="caption-start" checked={captionStart === 'start'} onChange={() => setCaptionStart('start')} data-testid="caption-start-start" />
              The start of the timeline (their times as they are in the file)
            </label>
            <label className="pp-check">
              <input type="radio" name="caption-start" checked={captionStart === 'playhead'} onChange={() => setCaptionStart('playhead')} data-testid="caption-start-playhead" />
              The playhead, at {timecode((handle.timeline?.current.frame ?? 0) / rateOf(project), rateOf(project))}
            </label>
          </fieldset>
          <p className="pp-muted">Times are rounded to the nearest frame. The file itself isn't changed.</p>
          <div className="pp-dialog-buttons">
            <button type="button" className="pp-button" onClick={() => setCaptionImport(null)}>
              Cancel
            </button>
            <button type="button" className="pp-button pp-primary" onClick={placeCaptions} data-testid="caption-import">
              Import
            </button>
          </div>
        </Dialog>
      )}
      {removing && (
        <Dialog title="Remove this file and its clips?" onCancel={() => setRemoving(null)} testId="remove-dialog">
          <p>
            {fileName(removing.item.path)} is used by {removing.clips === 1 ? '1 clip' : `${removing.clips} clips`} on the timeline. Removing it from the project
            takes {removing.clips === 1 ? 'that clip' : 'those clips'} off the timeline too, leaving gaps.
          </p>
          <p className="pp-muted">The file itself isn't touched. Ctrl+Z undoes this.</p>
          <div className="pp-dialog-buttons">
            <button type="button" className="pp-button" onClick={() => setRemoving(null)}>
              Cancel
            </button>
            <button
              type="button"
              className="pp-button pp-primary"
              onClick={() => {
                const r = removing;
                setRemoving(null);
                remove(r.item, true);
              }}
            >
              Remove the file and its clips
            </button>
          </div>
        </Dialog>
      )}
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

const rateOf = (p: Project) => p.settings.frameRate.num / p.settings.frameRate.den;

function clipsUsing(project: Project, mediaId: string): number {
  return allClips(project).filter((c) => c.media === mediaId).length;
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
