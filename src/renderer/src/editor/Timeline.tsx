import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { colourSummary, setColour, setTrackColour } from '../../../shared/colour';
import { colourClipboard } from './colourClipboard';
import { fileName, kindOf, timecode } from '../../../shared/media';
import type { Project } from '../../../shared/project';
import { findByPath } from '../../../shared/projectMedia';
import {
  allClips,
  anyLinked,
  canLink,
  clipEnd,
  deleteClips,
  edgeOffset,
  findClip,
  fps as projectFps,
  insertMedia,
  landingFrame,
  linkClips,
  mediaFrames,
  moveClips,
  placementLength,
  placementLocked,
  editable,
  rippleDelete,
  rollEdit,
  rollRange,
  speedOf,
  splitClips,
  timelineEnd,
  trackShiftFor,
  trimClip,
  trimRange,
  touchingClip,
  tracksFor,
  unlinkClips,
  withLinked,
  type Clip,
  type Edge,
  type Track,
  type TrackKind,
} from '../../../shared/timeline';
import { addTrack, isLocked, kindWord, maxTracks, minTracks, moveTrack, removeTrack, renameTrack, setTrackOptions, trackName, trackNumber, tracksOf, TRACK_NAME_MAX } from '../../../shared/tracks';
import { captionName, insertCaption, readingProblems } from '../../../shared/captions';
import { isCaptionFile } from '../../../shared/captionFiles';
import {
  addPoint,
  clearEnvelope,
  ENVELOPES,
  envelopeKinds,
  envelopeText,
  envelopeValue,
  movePoint,
  nextShape,
  pointShape,
  removePoint,
  sectionAt,
  sectionCurve,
  SECTION_SHAPES,
  setSectionShape,
  type EnvelopeKind,
  type SectionShape,
} from '../../../shared/envelopes';
import {
  setTrackMix,
  dbText,
  FADE_SHAPES,
  fadeCurve,
  matchFades,
  MAX_DB,
  normalizeLevel,
  setClipGain,
  setFade,
  setFadeShape,
  SILENT_DB,
  soundClips,
  type FadeEnd,
  type FadeShape,
} from '../../../shared/mix';
import {
  addTransition,
  crossfadesOn,
  cutsOn,
  DIRECTIONS,
  hasDirection,
  setCrossfadeLength,
  setTransition,
  SOUND_CURVES,
  TRANSITIONS,
  transitionName,
  transitionNearPlayhead,
  transitionOf,
  type Crossfade,
  type Direction,
  type SoundCurve,
  type TransitionKind,
} from '../../../shared/transitions';
import type { Update } from '../App';
import { Icon, type IconName } from '../components/Icon';
import { measurePeak } from '../media/measure';
import { rulerLabel, rulerSteps } from '../../../shared/ruler';
import { insertTitle, titleName, TITLE_STYLES, type TitleStyle } from '../../../shared/titles';
import { canChangeSpeed, setSpeed, speedText, stretchSpeed } from '../../../shared/speed';
import { carriesFiles, carriesMedia, carriesTitle, carriesTransition, dragging, droppedMedia, droppedPaths, droppedTitle, droppedTransition } from './drag';
import type { MediaView } from './useProjectMedia';

// The timeline (Conduit): up to 10 picture tracks and 10 sound tracks (docs/Plan_Phase2.md), and up
// to 4 caption tracks below them (stop 3d, docs/Plan_Phase3.md section 3.1). The top picture track
// is drawn over the ones below. Everything is done by dragging, and everything
// has a keyboard way too (see Keyboard shortcuts).

const SNAP_PX = 10;
const EDGE_PX = 8;
const MIN_ZOOM = 0.02;
const MAX_ZOOM = 24;
const DEFAULT_ZOOM = 2;

export interface TimelineControls {
  /** The timeline frame at the playhead. */
  frame: number;
  seek: (frame: number) => void;
  /** Shows a frame of a project that isn't the timeline yet (the edge being trimmed). */
  preview: (project: Project, frame: number) => void;
  /** Back to the playhead after a trim preview. */
  endPreview: () => void;
}

type Drag =
  | {
      kind: 'move';
      ids: Set<string>;
      startX: number;
      startY: number;
      delta: number;
      /** How many tracks up (+) or down the clips move, among their own kind. */
      tracks: number;
      result: Project;
      landed: number;
      snap: number | null;
      active: boolean;
      clicked: string;
      additive: boolean;
      /** Ctrl held: the clips overlap where they land, making crossfades (stop 2d). */
      overlap: boolean;
      /** Without Ctrl, over another clip: a note says Ctrl would overlap them. */
      hint?: boolean;
    }
  | {
      /** Ctrl+Alt-dragging a clip's end (stop 2f): stretching it, which changes its speed. */
      kind: 'stretch';
      id: string;
      startX: number;
      from: number;
      speed: number;
      result: Project;
    }
  | {
      /** Dragging an edge of a crossfade: longer or shorter, by moving the later clip and those after it. */
      kind: 'xfade';
      id: string;
      side: 'start' | 'end';
      startX: number;
      from: number;
      frames: number;
      result: Project;
    }
  | {
      kind: 'trim';
      id: string;
      edge: Edge;
      /** both: the clip and its linked partner; only: this clip alone (Alt); roll: the cut with the touching clip (Alt). */
      mode: TrimMode;
      startX: number;
      from: number;
      frame: number;
      result: Project;
      snap: number | null;
    }
  | { kind: 'box'; x0: number; y0: number; x1: number; y1: number; additive: boolean; active: boolean }
  | { kind: 'scrub' }
  | { kind: 'gain'; id: string; startY: number; height: number; from: number; db: number; result: Project }
  | { kind: 'point'; id: string; env: EnvelopeKind; index: number; startX: number; startY: number; top: number; height: number; f0: number; result: Project; value: number }
  | { kind: 'fade'; id: string; end: FadeEnd; startX: number; from: number; frames: number; result: Project; both: boolean };

type TrimMode = 'both' | 'only' | 'roll';

/** The clip menu (right-click, or the Menu key on a clip). */
interface ClipMenu {
  id: string;
  x: number;
  y: number;
  /** Opened on an envelope's line or point: the section's shape menu instead (index: the point the section starts at). */
  section?: { env: EnvelopeKind; index: number; point: boolean };
}

/** The track menu (right-click, or the Menu key on a track's header). */
interface TrackMenu {
  id: string;
  x: number;
  y: number;
}

/** The crossfade menu (right-click, or the Menu key on a crossfade), for the crossfade's later clip. */
interface XfadeMenu {
  id: string;
  x: number;
  y: number;
}

/** Where a transition dragged from the Transitions tab would go: the later clip at a cut or crossfade. */
interface TransitionMark {
  id: string;
  frame: number;
  trackId: string;
}

interface DropMark {
  frame: number;
  length: number | null;
  snap: number | null;
  /** The number of the tracks it goes on (picture and sound track 2, say). */
  track: number;
  /** The kinds of track it goes on, when known. */
  kinds: TrackKind[];
  /** Ctrl is held: it overlaps instead of making room. */
  overlap?: boolean;
  /** Without Ctrl, over another clip: a note says Ctrl would overlap them. */
  hint?: boolean;
}

/** Said when pictures or sound are dropped on a caption track. */
const CAPTION_ROW_REFUSED = 'Pictures and sound go on video and sound tracks, not caption tracks.';
/** Said when something is dropped on a locked track. */
const lockedRefused = (track: number) => `Track ${track} is locked, so nothing can be added to it.`;

export function Timeline({
  visible,
  project,
  views,
  update,
  controls,
  playing,
  selectedMediaId,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onShortcuts,
  onActivate,
  onDropPaths,
  onDropLuts,
  onMessage,
  onSelection,
  onTrackLayer,
  onPanCrop,
  envelope,
  onEnvelope,
  envelopeHintSeen = true,
  onEnvelopeHintSeen,
  onTitleAdded,
  onCaptionAdded,
  onEditCaption,
  onDropCaptions,
  onImportCaptions,
  onCaptionsFromSpeech,
  addCaptionRequests = 0,
  speechRequests = 0,
  selectRequest = null,
  grow = false,
}: {
  visible: boolean;
  project: Project;
  views: Record<string, MediaView>;
  update: Update;
  controls: TimelineControls;
  playing: boolean;
  selectedMediaId: string | null;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onShortcuts: () => void;
  /** Called on any use of the timeline: the preview switches to it. */
  onActivate: () => void;
  /** Files dropped on the timeline, at a frame, on the tracks with this number. */
  onDropPaths: (paths: string[], frame: number, track: number) => void;
  /** `.cube` files dropped on a picture clip or a video track (stop 3b): added to Project media and put on it. */
  onDropLuts: (paths: string[], target: LutTarget) => void;
  onMessage: (text: string) => void;
  /** The selected clips, whenever they change. */
  onSelection?: (ids: string[]) => void;
  /** A picture track's Opacity and blend mode, from its menu. */
  onTrackLayer?: (trackId: string) => void;
  /** Opens the Position and crop view for a picture clip. */
  onPanCrop?: (clipId: string) => void;
  /** True when the timeline has been made taller: the tracks grow to fill it. */
  grow?: boolean;
  /** Which envelope the clips show (stop 2c): kept by the editor, so the side panel can show one too. */
  envelope: EnvelopeKind | null;
  onEnvelope: (env: EnvelopeKind | null) => void;
  /** Whether the first-time note on adding envelope points has been seen, and saying it has. */
  envelopeHintSeen?: boolean;
  onEnvelopeHintSeen?: () => void;
  /** A title was added (stop 2e): the Clip tab opens on it, ready to type. */
  onTitleAdded?: (clipId: string) => void;
  /** A caption was added (stop 3d): the Clip tab opens on it, ready to type. */
  onCaptionAdded?: (clipId: string) => void;
  /** F2 on a caption, or Edit the text in its menu: the Clip tab's text box takes the keyboard. */
  onEditCaption?: (clipId: string) => void;
  /** `.srt` or `.vtt` files dropped on the timeline (stop 3d), at a frame. */
  onDropCaptions?: (paths: string[], frame: number) => void;
  /** Import captions, from a caption track's menu. */
  onImportCaptions?: () => void;
  /** Make captions from speech (stop 3f): from the timeline's mix, or from one sound clip. */
  onCaptionsFromSpeech?: (soundClipId?: string) => void;
  /** Bumped by Captions > Add a caption: one at the playhead, as Ctrl+Shift+K. */
  addCaptionRequests?: number;
  /** Bumped by Captions > Make captions from speech: from the one sound clip selected, or from all the sound. */
  speechRequests?: number;
  /** Clips to select, from outside the timeline (a title added from the Titles tab). */
  selectRequest?: { ids: string[]; n: number } | null;
}) {
  const [zoom, setZoom] = useState(DEFAULT_ZOOM);
  const [snapping, setSnapping] = useState(true);
  // The selected envelope point (stop 2c). Changing which envelope shows lets go of it.
  const [point, setPoint] = useState<{ id: string; env: EnvelopeKind; index: number } | null>(null);
  useEffect(() => setPoint(null), [envelope]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [drag, setDrag] = useState<Drag | null>(null);
  const [drop, setDrop] = useState<DropMark | null>(null);
  const [menu, setMenu] = useState<ClipMenu | null>(null);
  const [trackMenu, setTrackMenu] = useState<TrackMenu | null>(null);
  const [xfadeMenu, setXfadeMenu] = useState<XfadeMenu | null>(null);
  const [transitionDrop, setTransitionDrop] = useState<TransitionMark | null>(null);
  const [lutDrop, setLutDrop] = useState<LutTarget | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [view, setView] = useState({ left: 0, top: 0, width: 800, height: 0, bar: 0 });
  const scroller = useRef<HTMLDivElement>(null);
  const headsList = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const dragRef = useRef<Drag | null>(null);
  dragRef.current = drag;
  const menuRef = useRef<ClipMenu | TrackMenu | null>(null);
  menuRef.current = menu ?? trackMenu ?? xfadeMenu;
  const projectRef = useRef(project);
  projectRef.current = project;
  const visibleRef = useRef(visible);
  visibleRef.current = visible;

  const f = projectFps(project);
  const end = timelineEnd(project);
  // A taller timeline makes the tracks taller, up to twice their size (docs/Plan_TimelineLayout.md).
  // Only when it has a set height: at its usual height, the tracks decide the timeline's height.
  const sizes = trackSizes(grow ? view.height : 0, project);
  const rows = trackRows(project, sizes);
  const tracksHeight = rows.reduce((h, r) => h + r.height, 0);
  const playhead = controls.frame;

  // Clips taken off the timeline (by undo, say) drop out of the selection.
  const live = useMemo(() => new Set([...selected].filter((id) => findClip(project, id))), [selected, project]);
  const reportSelection = useRef(onSelection);
  reportSelection.current = onSelection;
  const liveKey = [...live].sort().join('|');
  useEffect(() => {
    reportSelection.current?.(liveKey ? liveKey.split('|') : []);
  }, [liveKey]);
  useEffect(() => {
    if (selectRequest) setSelected(new Set(selectRequest.ids));
  }, [selectRequest]);
  const shownSelection = useMemo(() => new Set([...withLinked(project, live)].filter((id) => !isLocked(project, id))), [project, live]);

  // ---- geometry ----

  const frameAt = useCallback(
    (clientX: number) => {
      const r = content.current!.getBoundingClientRect();
      return Math.max(0, (clientX - r.left) / zoom);
    },
    [zoom],
  );

  const measureView = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    // The track headers scroll up and down with the tracks.
    if (headsList.current) headsList.current.scrollTop = el.scrollTop;
    setView({ left: el.scrollLeft, top: el.scrollTop, width: el.clientWidth, height: el.clientHeight, bar: el.offsetHeight - el.clientHeight });
  }, []);

  useLayoutEffect(() => {
    const el = scroller.current!;
    measureView();
    const ro = new ResizeObserver(measureView);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measureView]);

  /** Zooms, keeping the frame under `anchorX` (pixels from the scroller's left) in place. */
  const zoomTo = useCallback(
    (next: number, anchorFrame?: number) => {
      const el = scroller.current!;
      const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, next));
      const anchor = anchorFrame ?? playhead;
      const offset = anchor * zoom - el.scrollLeft;
      setZoom(z);
      requestAnimationFrame(() => {
        el.scrollLeft = Math.max(0, anchor * z - offset);
      });
    },
    [zoom, playhead],
  );

  const zoomToFit = useCallback(() => {
    const el = scroller.current!;
    setZoom(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, (el.clientWidth - 40) / Math.max(end, f * 10))));
    requestAnimationFrame(() => (el.scrollLeft = 0));
  }, [end, f]);

  // While playing, the view follows the playhead.
  useEffect(() => {
    if (!playing) return;
    const el = scroller.current!;
    const x = playhead * zoom;
    if (x < el.scrollLeft || x > el.scrollLeft + el.clientWidth - 20) el.scrollLeft = Math.max(0, x - el.clientWidth * 0.1);
  }, [playhead, playing, zoom]);

  // ---- snapping ----

  /** Frames something can snap to: clip edges (except the ones being dragged), the playhead and 0. */
  const snapPoints = useCallback(
    (exclude: Set<string>) => {
      const pts = new Set<number>([0, playhead]);
      for (const c of allClips(project)) {
        if (exclude.has(c.id)) continue;
        pts.add(c.at);
        pts.add(clipEnd(c));
      }
      return [...pts];
    },
    [project, playhead],
  );

  /** The nearest snap point to any of `frames`, within reach: [point, how far to move]. */
  const snapTo = useCallback(
    (frames: number[], exclude: Set<string>): [number, number] | null => {
      if (!snapping) return null;
      let best: [number, number] | null = null;
      const reach = SNAP_PX / zoom;
      for (const p of snapPoints(exclude))
        for (const x of frames) {
          const d = p - x;
          if (Math.abs(d) <= reach && (!best || Math.abs(d) < Math.abs(best[1]))) best = [p, d];
        }
      return best;
    },
    [snapping, snapPoints, zoom],
  );

  // ---- edits ----

  const edit = useCallback(
    (change: (p: Project) => Project, note?: string) => {
      onActivate();
      update(change, note);
    },
    [update, onActivate],
  );

  const selectionOrUnderPlayhead = useCallback((): string[] => {
    if (live.size) return [...live];
    const under = allClips(project).filter((c) => c.at <= playhead && playhead < clipEnd(c));
    return under.map((c) => c.id);
  }, [live, project, playhead]);

  // The selected clips at the playhead; if none of them is there, every clip at the playhead.
  const split = useCallback(() => {
    let r = splitClips(project, live.size ? live : null, playhead);
    if (r.newIds.length === 0 && live.size) r = splitClips(project, null, playhead);
    if (r.newIds.length === 0) return onMessage("There's no clip at the playhead to split.");
    edit(() => r.project);
  }, [project, live, playhead, edit, onMessage]);

  const remove = useCallback(
    (ripple: boolean) => {
      if (live.size === 0) return onMessage('Select the clips to delete first.');
      const ids = new Set(live);
      edit((p) => (ripple ? rippleDelete(p, ids) : deleteClips(p, ids)));
      setSelected(new Set());
    },
    [live, edit, onMessage],
  );

  const trimToPlayhead = useCallback(
    (edge: Edge, only = false) => {
      // Alt+[ and Alt+]: just the picture or the sound you selected, not both.
      if (only && live.size !== 1) return onMessage('Select the picture or the sound of one clip first.');
      const id = selectionOrUnderPlayhead()[0];
      if (!id) return onMessage('Select a clip to trim first.');
      const next = trimClip(project, id, edge, edge === 'start' ? playhead : playhead + 1, { only });
      if (next === project) return onMessage("The clip can't be trimmed there.");
      edit(() => next);
    },
    [selectionOrUnderPlayhead, live, project, playhead, edit, onMessage],
  );

  const nudge = useCallback(
    (frames: number) => {
      if (live.size === 0) return onMessage('Select the clips to move first.');
      const r = moveClips(project, live, frames);
      if (r.moved) edit(() => r.project);
    },
    [live, project, edit, onMessage],
  );

  const toggleLink = useCallback(() => {
    if (live.size === 0) return onMessage('Select a clip to unlink or link first.');
    if (anyLinked(project, live)) edit((p) => unlinkClips(p, live));
    else if (canLink(project, live)) edit((p) => linkClips(p, live));
    else onMessage('To link, select one video clip and one sound clip from the same file, lined up so they play in sync.');
  }, [live, project, edit, onMessage]);

  const insertSelectedMedia = useCallback(() => {
    if (!selectedMediaId) return onMessage('Select a file in Project media first, then press Insert.');
    if (project.media.find((m) => m.id === selectedMediaId)?.kind === 'lut') return onMessage("A LUT isn't a clip: drag it onto a picture clip or a video track, or choose it in the Clip tab's Colour part.");
    if (placementLocked(project, [selectedMediaId], 1)) return onMessage('Track 1 is locked, so nothing can be added to it.');
    const r = insertMedia(project, [selectedMediaId], playhead);
    edit(() => r.project);
    setSelected(new Set(r.clipIds));
  }, [selectedMediaId, project, playhead, edit, onMessage]);

  /**
   * Alt+Up and Alt+Down: the selected clips to the track above or below. A picture goes up a
   * layer, and its sound to the sound track with the same number; sound alone moves as it looks.
   */
  const nudgeTrack = useCallback(
    (up: boolean) => {
      if (live.size === 0) return onMessage('Select the clips to move first.');
      const hasPicture = [...withLinked(project, live)].some((id) => findClip(project, id)?.track.kind === 'video');
      const by = hasPicture === up ? 1 : -1;
      const shift = trackShiftFor(project, live, by);
      if (shift === 0) return onMessage(`The clips can't move ${up ? 'up' : 'down'} a track: there's no track there, or it's locked.`);
      const r = moveClips(project, live, 0, shift);
      if (r.moved) edit(() => r.project);
    },
    [live, project, edit, onMessage],
  );

  // ---- tracks ----

  const addTrackOf = useCallback(
    (kind: TrackKind) => {
      const r = addTrack(project, kind);
      if (!r) return onMessage(`There can be up to ${maxTracks(kind)} ${kindWord(kind)} tracks.`);
      edit(() => r.project);
      onMessage(`Added ${trackName(r.project, r.project.tracks.find((t) => t.id === r.id)!)}.`);
    },
    [project, edit, onMessage],
  );

  const removeTrackById = useCallback(
    (id: string) => {
      const t = project.tracks.find((x) => x.id === id);
      if (!t) return;
      if (tracksOf(project, t.kind).length <= minTracks(t.kind)) return onMessage('There has to be at least one video track and one sound track.');
      const name = trackName(project, t);
      const n = t.clips.length;
      edit((p) => removeTrack(p, id));
      setSelected(new Set());
      onMessage(`Removed ${name}${n ? ` and its ${n === 1 ? 'clip' : `${n} clips`}` : ''}. Press Ctrl+Z to undo.`);
    },
    [project, edit, onMessage],
  );

  const moveTrackBy = useCallback(
    (id: string, up: boolean) => {
      const t = project.tracks.find((x) => x.id === id);
      if (!t) return;
      // Picture tracks are shown from the top layer down, sound tracks from 1 down.
      const next = moveTrack(project, id, (t.kind === 'video') === up ? 1 : -1);
      if (next === project) return onMessage(`${trackName(project, t)} can't move ${up ? 'up' : 'down'} any further.`);
      edit(() => next);
      onMessage(`${trackName(next, next.tracks.find((x) => x.id === id)!)} moved ${up ? 'up' : 'down'}.`);
    },
    [project, edit, onMessage],
  );

  const toggleTrack = useCallback(
    (id: string, what: 'lock' | 'hidden' | 'mute' | 'solo') => {
      const t = project.tracks.find((x) => x.id === id);
      if (!t) return;
      if (what === 'lock') {
        edit((p) => setTrackOptions(p, id, { lock: !t.lock }));
        // Clips on a locked track can't stay selected.
        if (!t.lock) setSelected((s) => new Set([...s].filter((c) => !t.clips.some((x) => x.id === c))));
      } else if (what === 'hidden') edit((p) => setTrackOptions(p, id, { hidden: !t.hidden }));
      else update((p) => setTrackMix(p, id, what === 'mute' ? { mute: !t.mute } : { solo: !t.solo }));
    },
    [project, edit, update],
  );

  /** The clips that level and fade keys work on: the selection, or the clips at the playhead. */
  const levelTargets = useCallback((): string[] => selectionOrUnderPlayhead(), [selectionOrUnderPlayhead]);

  const nudgeLevel = useCallback(
    (step: number) => {
      const ids = soundClips(project, levelTargets());
      if (ids.length === 0) return onMessage('Select a sound clip (or a video with its sound) first.');
      const next = setClipGain(project, ids, (c) => (c.gain ?? 0) + step);
      if (next === project) return;
      edit(() => next);
      const c = findClip(next, ids[0])!.clip;
      onMessage(`Clip level ${dbText(c.gain ?? 0)}.`);
    },
    [project, levelTargets, edit, onMessage],
  );

  /**
   * Shift+[ and Shift+]: a fade from a clip's start to the playhead, or from the playhead to its
   * end, on the selected clips only (the picture or the sound). With Alt, on their partners too.
   */
  const fadeToPlayhead = useCallback(
    (end: FadeEnd, both = false) => {
      const ids = levelTargets();
      if (ids.length === 0) return onMessage('Select a clip to fade first.');
      const targets = [...(both ? withLinked(project, ids) : new Set(ids))].map((id) => findClip(project, id)!.clip).filter((c) => c.at <= playhead && playhead <= clipEnd(c));
      if (targets.length === 0) return onMessage('Put the playhead inside the clip first.');
      let next = project;
      for (const c of targets) next = setFade(next, [c.id], end, end === 'in' ? playhead - c.at : clipEnd(c) - playhead);
      if (next === project) return onMessage("There's no room for that fade.");
      edit(() => next);
    },
    [levelTargets, project, playhead, edit, onMessage],
  );

  const normalize = useCallback(
    async (ids: string[]) => {
      const targets = soundClips(project, ids).map((id) => findClip(project, id)!.clip);
      if (targets.length === 0) return onMessage('Select a sound clip (or a video with its sound) to normalize.');
      const usable = targets.filter((c) => (c.media ? views[c.media] : undefined)?.state === 'ready');
      if (usable.length < targets.length) return onMessage("A clip's file is offline, so it can't be measured.");
      onMessage('Measuring the loudest point…');
      const levels = new Map<string, number>();
      let silent = 0;
      for (const c of usable) {
        const m = project.media.find((x) => x.id === c.media)!;
        const peak = await measurePeak(m.path, (c.in * speedOf(c)) / f, (c.out * speedOf(c)) / f).catch(() => null);
        const db = peak === null ? null : normalizeLevel(peak);
        if (db === null) silent++;
        else levels.set(c.id, db);
      }
      if (levels.size === 0) return onMessage(silent ? 'That clip is silent, so there is nothing to normalize.' : "The clip's sound couldn't be read.");
      edit((p) => setClipGain(p, [...levels.keys()], (c) => levels.get(c.id) ?? c.gain ?? 0));
      onMessage(`Normalized: the loudest point is now at ${dbText(-1)}${silent ? ' (silent clips left as they were)' : ''}.`);
    },
    [project, views, f, edit, onMessage],
  );

  const edgeFrames = useMemo(() => {
    const s = new Set<number>([0]);
    for (const c of allClips(project)) {
      s.add(c.at);
      s.add(clipEnd(c));
    }
    return [...s].sort((a, b) => a - b);
  }, [project]);

  // ---- envelopes (stop 2c) ----

  const ENVELOPE_ORDER: (EnvelopeKind | null)[] = [null, 'volume', 'pan', 'opacity'];

  /** Shows an envelope on the clips (or none), saying so. */
  const showEnvelope = useCallback(
    (next: EnvelopeKind | null) => {
      onActivate();
      setPoint(null);
      onEnvelope(next);
      onMessage(next ? `Showing ${ENVELOPES[next].label.toLowerCase()} envelopes.` : 'Envelopes hidden.');
    },
    [onActivate, onEnvelope, onMessage],
  );

  /** E: Off, Volume, Pan, Opacity, and round again. */
  const cycleEnvelope = () => showEnvelope(ENVELOPE_ORDER[(ENVELOPE_ORDER.indexOf(envelope) + 1) % ENVELOPE_ORDER.length]);

  /** A point was added: the first-time note has done its job. */
  const hintDone = () => {
    if (!envelopeHintSeen) onEnvelopeHintSeen?.();
  };

  /** C: the next shape for the section that starts at the selected point. */
  const cycleSectionShape = () => {
    if (!point) return;
    const pts = findClip(project, point.id)?.clip.envelopes?.[point.env];
    if (!pts?.[point.index]) return;
    if (point.index >= pts.length - 1) return onMessage('The last point has no section after it. Select an earlier point to change the shape of the section after it.');
    changeSectionShape(point.id, point.env, point.index, nextShape(pointShape(pts, point.index)));
  };

  const changeSectionShape = (id: string, env: EnvelopeKind, index: number, shape: SectionShape) => {
    const next = setSectionShape(project, id, env, index, shape);
    if (next === project) return;
    edit(() => next);
    onMessage(`The section after point ${index + 1} is now ${SECTION_SHAPES.find((x) => x.id === shape)!.label}: ${SECTION_SHAPES.find((x) => x.id === shape)!.help}.`);
  };

  /** Insert, with envelopes showing: a point at the playhead on the selected clip, where the line already is. */
  const addPointAtPlayhead = useCallback(() => {
    if (!envelope) return;
    const target = [...live].map((id) => findClip(project, id)).find((x) => x && x.track.kind === ENVELOPES[envelope].on && x.clip.at <= playhead && playhead <= clipEnd(x.clip));
    if (!target) return onMessage(`Select a ${ENVELOPES[envelope].on === 'audio' ? 'sound' : 'video or picture'} clip under the playhead first, then press Insert to add a ${ENVELOPES[envelope].label.toLowerCase()} point.`);
    const r = addPoint(project, target.clip.id, envelope, playhead - target.clip.at);
    if (r.index < 0 || r.project === project) return;
    edit(() => r.project);
    setPoint({ id: target.clip.id, env: envelope, index: r.index });
    hintDone();
  }, [envelope, live, project, playhead, edit, onMessage, hintDone]);

  const deletePoint = useCallback(() => {
    if (!point) return;
    const next = removePoint(project, point.id, point.env, point.index);
    setPoint(null);
    if (next !== project) edit(() => next);
  }, [point, project, edit]);

  /** The shape menu for the section that starts at point `index` (from the point itself, or the line). */
  const openSectionMenu = (c: Clip, env: EnvelopeKind, index: number, isPoint: boolean, x: number, y: number) => {
    onActivate();
    if (!shownSelection.has(c.id)) setSelected(new Set([c.id]));
    if (isPoint) setPoint({ id: c.id, env, index });
    setMenu({ id: c.id, x, y, section: { env, index, point: isPoint } });
  };

  /** Pressing on a point: select it, and drag it. */
  const onPointDown = (e: React.PointerEvent, c: Clip, env: EnvelopeKind, index: number) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    onActivate();
    const lineBox = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect();
    content.current!.setPointerCapture(e.pointerId);
    (e.currentTarget as HTMLElement).focus();
    setPoint({ id: c.id, env, index });
    const p = c.envelopes![env]![index];
    setDrag({ kind: 'point', id: c.id, env, index, startX: e.clientX, startY: e.clientY, top: lineBox.top, height: lineBox.height, f0: p.f, result: project, value: p.v });
  };

  /**
   * A double-click on a clip with its envelope showing: a new point there, on the line. (Heard here,
   * on the timeline: the drag the first press starts holds the pointer, so the clip doesn't hear it.)
   */
  const onEnvelopeDouble = (e: React.MouseEvent) => {
    if (!envelope) return;
    const el = document.elementsFromPoint(e.clientX, e.clientY).find((x) => x instanceof HTMLElement && x.dataset.testid === 'clip') as HTMLElement | undefined;
    const found = el?.dataset.id ? findClip(project, el.dataset.id) : undefined;
    if (!el || !found || found.track.kind !== ENVELOPES[envelope].on || found.track.lock) return;
    const box = el.getBoundingClientRect();
    const r = addPoint(project, found.clip.id, envelope, Math.floor((e.clientX - box.left) / zoom));
    if (r.index < 0 || r.project === project) return;
    edit(() => r.project);
    setPoint({ id: found.clip.id, env: envelope, index: r.index });
    hintDone();
  };

  /** The arrow keys on a point: Up and Down its value, Left and Right a frame (Shift: 10 times); Delete removes it. */
  const onPointKey = (e: React.KeyboardEvent, c: Clip, env: EnvelopeKind, index: number) => {
    const p = c.envelopes?.[env]?.[index];
    if (!p) return;
    if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) {
      // The point's menu: the shape of the section after it, and removing it.
      e.preventDefault();
      e.stopPropagation();
      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
      openSectionMenu(c, env, index, true, r.left, r.bottom);
      return;
    }
    const n = e.shiftKey ? 10 : 1;
    let next: Project | null = null;
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') next = movePoint(project, c.id, env, index, p.f, p.v + (e.key === 'ArrowUp' ? 1 : -1) * n * ENVELOPES[env].step * (env === 'pan' ? -1 : 1));
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') next = movePoint(project, c.id, env, index, p.f + (e.key === 'ArrowRight' ? n : -n), p.v);
    else if (e.key === 'Delete' || e.key === 'Backspace') {
      next = removePoint(project, c.id, env, index);
      setPoint(null);
    } else return;
    // The point changes; the timeline's own arrow keys (playhead, moving clips) don't run.
    e.preventDefault();
    e.stopPropagation();
    if (next && next !== project) edit(() => next!);
  };

  // ---- titles (stop 2e) ----

  /** Adds a title at a frame (the highest video track, or `number`), selects it, and opens it to type into. */
  const addTitle = (style: TitleStyle, frame: number, number?: number) => {
    const r = insertTitle(project, style, frame, number);
    if (!r.clipId) return onMessage('That video track is locked, so a title can’t go on it.');
    edit(() => r.project);
    setSelected(new Set([r.clipId]));
    onTitleAdded?.(r.clipId);
    onMessage(`Added a ${TITLE_STYLES.find((t) => t.id === style)!.label} title. Type its text in the Clip tab.`);
  };

  // ---- captions (stop 3d) ----

  /** Ctrl+Shift+K: an empty caption at the playhead (on the selected caption's track, or caption track 1), selected and ready to type. */
  const addCaption = (frame: number = playhead) => {
    const p = projectRef.current;
    const chosen = [...live].map((id) => findClip(p, id)).find((x) => x?.track.kind === 'caption');
    const r = insertCaption(p, frame, chosen?.track.id);
    if (!r.clipId) return onMessage(r.reason === 'locked' ? 'That caption track is locked, so a caption can’t go on it.' : 'There’s no room for a caption track: there are already 4.');
    edit(() => r.project);
    setSelected(new Set([r.clipId]));
    onCaptionAdded?.(r.clipId);
  };

  // The Captions menu (docs/Plan_PreviewCopyFixes.md). Only when it's chosen, not when the timeline first shows.
  const menuAdd = useRef(addCaptionRequests);
  useEffect(() => {
    if (addCaptionRequests === menuAdd.current) return;
    menuAdd.current = addCaptionRequests;
    onActivate();
    addCaption();
  }, [addCaptionRequests]);
  const menuSpeech = useRef(speechRequests);
  useEffect(() => {
    if (speechRequests === menuSpeech.current) return;
    menuSpeech.current = speechRequests;
    const p = projectRef.current;
    // The sound clips selected, or linked to the picture clips selected: if it's just one, from that clip.
    const sounds = new Set<string>();
    for (const id of live) {
      const f = findClip(p, id);
      if (f?.track.kind === 'audio') sounds.add(id);
      else if (f?.clip.linkedTo && findClip(p, f.clip.linkedTo)?.track.kind === 'audio') sounds.add(f.clip.linkedTo);
    }
    const sound = sounds.size === 1 ? [...sounds][0] : undefined;
    onCaptionsFromSpeech?.(sound);
  }, [speechRequests]);

  /** The one caption selected, if that's all that's selected. */
  const selectedCaption = (): string | null => {
    const p = projectRef.current;
    const ids = [...live];
    return ids.length === 1 && findClip(p, ids[0])?.clip.caption !== undefined ? ids[0] : null;
  };

  // ---- crossfades and transitions (stop 2d) ----

  const xfadeText = (x: Crossfade) => `${x.frames} frames (${lengthText(x.frames, f)})`;

  /** Makes a crossfade (by its later clip) `frames` long, saying how long it is now. */
  const crossfadeTo = (id: string, frames: number) => {
    const r = setCrossfadeLength(project, id, frames);
    if (r.project === project) {
      if (isLocked(project, id)) return onMessage('That crossfade is on a locked track. Unlock it to change it.');
      if (frames > 0) onMessage("The crossfade can't be any longer: the clips are too short, or something on another track is in the way.");
      return;
    }
    edit(() => r.project);
    onMessage(r.frames === 0 ? 'Crossfade removed: the clips after it moved along.' : `Crossfade ${r.frames} frames long (${lengthText(r.frames, f)}).`);
  };

  /** Ctrl+T: a Dissolve at the cut nearest the playhead (or the crossfade under it becomes one). */
  const transitionAtPlayhead = (kind: TransitionKind = 'dissolve', dir?: Direction) => {
    const r = transitionNearPlayhead(project, playhead, kind, dir);
    if (r.project !== project) edit(() => r.project);
    onMessage(r.message);
  };

  /** A crossfade's keys: Left and Right shorter and longer by a frame (Shift: 10), Delete removes it, the Menu key opens its menu. */
  const onXfadeKey = (e: React.KeyboardEvent, x: Crossfade) => {
    if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) {
      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
      setXfadeMenu({ id: x.later.id, x: r.left, y: r.bottom });
    } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !e.ctrlKey && !e.altKey) crossfadeTo(x.later.id, x.frames + (e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 10 : 1));
    else if (e.key === 'Delete' || e.key === 'Backspace') crossfadeTo(x.later.id, 0);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  /** Pressing on a crossfade: near either end, drag it longer or shorter; in the middle, just select it. */
  const onXfadeDown = (e: React.PointerEvent, x: Crossfade) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    onActivate();
    setPoint(null);
    (e.currentTarget as HTMLElement).focus();
    if (isLocked(project, x.later.id)) return onMessage('That crossfade is on a locked track. Unlock it to change it.');
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const side = e.clientX - box.left < box.width / 2 ? 'start' : 'end';
    content.current!.setPointerCapture(e.pointerId);
    setDrag({ kind: 'xfade', id: x.later.id, side, startX: e.clientX, from: x.frames, frames: x.frames, result: project });
  };

  // ---- colour (stop 3a) ----

  /** The selected pictures (a video's sound counts for its picture), or the clip given. */
  const selectedPictures = (fallback?: string): string[] => {
    const p = projectRef.current;
    const ids = [...withLinked(p, live.size ? live : fallback ? [fallback] : [])].filter((id) => findClip(p, id)?.track.kind === 'video');
    return ids;
  };
  /** Copy colour: one picture's colour settings, to paste onto others. */
  const copyColour = (fallback?: string) => {
    const ids = selectedPictures(fallback);
    if (ids.length !== 1) return onMessage('Select one video, picture or title clip, then copy its colour.');
    const c = findClip(projectRef.current, ids[0])!.clip;
    colourClipboard.set(c.colour);
    onMessage(`Colour copied: ${colourSummary(c.colour)}. Select clips and press Ctrl+Alt+V to paste it.`);
  };
  /** Paste colour: the copied settings, in place of each selected picture's own. */
  const pasteColour = (fallback?: string) => {
    const held = colourClipboard.get();
    if (held === undefined) return onMessage("Copy a clip's colour first (Ctrl+Alt+C), then paste it.");
    const ids = selectedPictures(fallback);
    if (ids.length === 0) return onMessage('Select the video, picture or title clips to paste the colour onto.');
    const p = projectRef.current;
    const next = setColour(p, ids, held ?? {}, true);
    if (next === p) return onMessage(ids.some((id) => isLocked(p, id)) ? 'Those clips are on a locked track. Unlock it to change their colour.' : 'Those clips already have that colour.');
    edit(() => next);
    onMessage(ids.length === 1 ? 'Colour pasted.' : `Colour pasted onto ${ids.length} clips.`);
  };

  // ---- keyboard ----

  // The handler is made fresh on every render and read through a ref, so a key pressed straight
  // after a seek always uses the playhead's new place.
  const keyHandler = useRef<(e: KeyboardEvent) => void>(() => {});
  keyHandler.current = (e: KeyboardEvent) => {
    if (!visibleRef.current || dragRef.current || menuRef.current) return;
    const t = e.target as HTMLElement;
    if (t.closest('input, select, textarea, .pp-explorer-list, [role="dialog"]')) return;
    const k = e.key;
    const plain = !e.ctrlKey && !e.altKey && !e.metaKey;
    let handled = true;
    if (k === 'Insert' && plain && envelope) addPointAtPlayhead();
    else if (k === 'Delete' && plain && point) deletePoint();
    else if ((k === 'c' || k === 'C') && plain && !e.shiftKey && point) cycleSectionShape();
    else if ((k === 'e' || k === 'E') && plain) cycleEnvelope();
    else if (k === 'Insert' && plain) insertSelectedMedia();
    else if ((k === 's' || k === 'S') && plain && !e.shiftKey) split();
    else if (k === 'Delete' && plain) remove(e.shiftKey);
    else if (e.code === 'BracketLeft' && e.shiftKey && !e.ctrlKey) fadeToPlayhead('in', e.altKey);
    else if (e.code === 'BracketRight' && e.shiftKey && !e.ctrlKey) fadeToPlayhead('out', e.altKey);
    else if (e.code === 'BracketLeft' && !e.shiftKey && !e.ctrlKey && !e.metaKey) trimToPlayhead('start', e.altKey);
    else if (e.code === 'BracketRight' && !e.shiftKey && !e.ctrlKey && !e.metaKey) trimToPlayhead('end', e.altKey);
    else if (e.ctrlKey && !e.altKey && (k === 'ArrowUp' || k === 'ArrowDown')) nudgeLevel(k === 'ArrowUp' ? 1 : -1);
    else if (e.altKey && !e.ctrlKey && (k === 'ArrowLeft' || k === 'ArrowRight')) nudge((k === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 10 : 1));
    else if (e.altKey && !e.ctrlKey && !e.shiftKey && (k === 'ArrowUp' || k === 'ArrowDown')) {
      // On a track's header, the track itself moves; anywhere else, the selected clips.
      const head = t.closest<HTMLElement>('[data-track-head]');
      if (head) moveTrackBy(head.dataset.trackHead!, k === 'ArrowUp');
      else nudgeTrack(k === 'ArrowUp');
    } else if (e.ctrlKey && !e.altKey && (k === 'a' || k === 'A')) {
      onActivate();
      const p = projectRef.current;
      setSelected(editable(p, allClips(p).map((c) => c.id)));
    } else if (k === 'Escape' && plain) setSelected(new Set());
    else if (e.ctrlKey && !e.altKey && (k === 'l' || k === 'L')) toggleLink();
    else if (e.ctrlKey && !e.altKey && !e.shiftKey && (k === 't' || k === 'T')) {
      onActivate();
      transitionAtPlayhead();
    } else if (e.ctrlKey && !e.altKey && e.shiftKey && (k === 't' || k === 'T')) {
      // A Plain title at the playhead, on the highest video track (stop 2e).
      onActivate();
      addTitle('plain', playhead);
    }
    else if (e.ctrlKey && e.shiftKey && !e.altKey && e.code === 'KeyK') {
      // An empty caption at the playhead (stop 3d).
      onActivate();
      addCaption();
    } else if (k === 'F2' && plain && !e.shiftKey && selectedCaption()) onEditCaption?.(selectedCaption()!);
    else if (e.ctrlKey && e.altKey && !e.shiftKey && (e.code === 'KeyC' || e.code === 'KeyV')) {
      onActivate();
      if (e.code === 'KeyC') copyColour();
      else pasteColour();
    }
    else if (e.ctrlKey && e.shiftKey && !e.altKey && (k === 'c' || k === 'C')) {
      // Position and crop: the selected picture (a video's sound counts for its picture).
      const p = projectRef.current;
      const pics = [...withLinked(p, live)].filter((id) => findClip(p, id)?.track.kind === 'video');
      if (pics.length === 1) onPanCrop?.(pics[0]);
      else onMessage('Select one video or picture clip first, then press Ctrl+Shift+C for Position and crop.');
    }
    else if ((k === 'n' || k === 'N') && plain) {
      setSnapping((s) => {
        onMessage(s ? 'Snapping is off.' : 'Snapping is on.');
        return !s;
      });
    } else if ((k === '=' || k === '+') && !e.ctrlKey && !e.altKey) zoomTo(zoom * 1.5);
    else if (k === '-' && plain) zoomTo(zoom / 1.5);
    else if (k === '\\' && plain) zoomToFit();
    else if ((k === 'ArrowUp' || k === 'ArrowDown') && plain) {
      onActivate();
      const next = k === 'ArrowUp' ? [...edgeFrames].reverse().find((x) => x < playhead) : edgeFrames.find((x) => x > playhead);
      if (next !== undefined) controls.seek(Math.min(next, Math.max(0, end - 1)));
    } else handled = false;
    if (handled) e.preventDefault();
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keyHandler.current(e);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // ---- pointer: clips, edges, the ruler and box selection ----

  const contentPoint = (e: React.PointerEvent) => {
    const r = content.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const onClipDown = (e: React.PointerEvent, c: Clip) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    onActivate();
    // Clicking a clip lets go of an envelope point, so Delete deletes clips again.
    setPoint(null);
    const lockedOn = findClip(project, c.id)?.track;
    if (lockedOn?.lock) return onMessage(`${trackName(project, lockedOn)} is locked. Unlock it to change its clips.`);
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const fromLeft = e.clientX - box.left;
    const fromRight = box.right - e.clientX;
    const edgeZone = Math.min(EDGE_PX, box.width / 3);
    content.current!.setPointerCapture(e.pointerId);
    if (fromRight <= edgeZone && e.ctrlKey && e.altKey) {
      // Ctrl+Alt on the end: stretch the clip, changing its speed (stop 2f).
      setSelected(new Set([c.id]));
      if (!canChangeSpeed(project, c)) return onMessage('Only video and sound clips can change speed: pictures and titles have no time of their own.');
      setDrag({ kind: 'stretch', id: c.id, startX: e.clientX, from: clipEnd(c), speed: c.speed ?? 100, result: project });
      return;
    }
    if (fromLeft <= edgeZone || fromRight <= edgeZone) {
      const edge: Edge = fromLeft <= edgeZone ? 'start' : 'end';
      const at = edge === 'start' ? c.at : clipEnd(c);
      // Alt: this clip alone, or, where another clip touches this edge, the cut between them.
      const mode: TrimMode = !e.altKey ? 'both' : touchingClip(project, c.id, edge) ? 'roll' : 'only';
      setSelected(new Set([c.id]));
      setDrag({ kind: 'trim', id: c.id, edge, mode, startX: e.clientX, from: at, frame: at, result: project, snap: null });
      return;
    }
    const additive = e.ctrlKey;
    let ids: Set<string>;
    if (additive) {
      ids = new Set(live);
      if (ids.has(c.id)) ids.delete(c.id);
      else ids.add(c.id);
      setSelected(ids);
    } else if (shownSelection.has(c.id)) ids = new Set(live);
    else {
      ids = new Set([c.id]);
      setSelected(ids);
    }
    setDrag({ kind: 'move', ids, startX: e.clientX, startY: e.clientY, delta: 0, tracks: 0, result: project, landed: c.at, snap: null, active: false, clicked: c.id, additive, overlap: false });
  };

  /** Dragging a sound clip's level line up or down. */
  const onGainDown = (e: React.PointerEvent, c: Clip) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    onActivate();
    content.current!.setPointerCapture(e.pointerId);
    setSelected(new Set([c.id]));
    const box = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect();
    const db = c.gain ?? 0;
    setDrag({ kind: 'gain', id: c.id, startY: e.clientY, height: box.height, from: db, db, result: project });
  };

  /** Dragging a fade handle in from a clip's top corner. */
  const onFadeDown = (e: React.PointerEvent, c: Clip, which: FadeEnd) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    onActivate();
    content.current!.setPointerCapture(e.pointerId);
    setSelected(new Set([c.id]));
    const frames = (which === 'in' ? c.fadeIn : c.fadeOut)?.frames ?? 0;
    // Alt: the picture and the sound together.
    setDrag({ kind: 'fade', id: c.id, end: which, startX: e.clientX, from: frames, frames, result: project, both: e.altKey });
  };

  const onBackgroundDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    onActivate();
    setPoint(null);
    content.current!.setPointerCapture(e.pointerId);
    const { x, y } = contentPoint(e);
    // The ruler stays at the top while the tracks scroll up and down under it.
    if (y - (scroller.current?.scrollTop ?? 0) < RULER_H) {
      controls.seek(Math.floor(frameAt(e.clientX)));
      setDrag({ kind: 'scrub' });
      return;
    }
    setDrag({ kind: 'box', x0: x, y0: y, x1: x, y1: y, additive: e.ctrlKey, active: false });
  };

  const onMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    if (d.kind === 'scrub') {
      controls.seek(Math.min(Math.floor(frameAt(e.clientX)), Math.max(0, end - 1)));
      return;
    }
    if (d.kind === 'box') {
      const { x, y } = contentPoint(e);
      setDrag({ ...d, x1: x, y1: y, active: d.active || Math.abs(x - d.x0) + Math.abs(y - d.y0) > 4 });
      return;
    }
    if (d.kind === 'move') {
      const px = e.clientX - d.startX;
      if (!d.active && Math.abs(px) < 4 && Math.abs(e.clientY - d.startY) < 4) return;
      // Ctrl held at the press toggled the clip in the selection; once it's dragged, it's moving.
      let ids = d.ids;
      if (!ids.has(d.clicked)) {
        ids = new Set([...ids, d.clicked]);
        setSelected(ids);
      }
      const overlap = e.ctrlKey;
      const moving = withLinked(project, ids);
      const clips = allClips(project).filter((c) => moving.has(c.id));
      const start = Math.min(...clips.map((c) => c.at));
      const stop = Math.max(...clips.map(clipEnd));
      let delta = Math.round(px / zoom);
      const s = snapTo([start + delta, stop + delta], moving);
      if (s) delta += s[1];
      delta = Math.max(-start, delta);
      // Over another track of the clicked clip's kind, the clips go to that track (and their
      // partners to the track with the same number).
      const clickedTrack = findClip(project, d.clicked)?.track;
      const row = clickedTrack ? nearestRow(rows, clickedTrack.kind, contentPoint(e).y) : undefined;
      const tracks = clickedTrack && row ? trackShiftFor(project, moving, row.number - trackNumber(project, clickedTrack)) : 0;
      const r = moveClips(project, moving, delta, tracks, overlap);
      // Without Ctrl, where the clips would have overlapped another, say how to make a crossfade.
      const hint = !overlap && !!moveClips(project, moving, delta, tracks, true).overlapped;
      setDrag({ ...d, ids, active: true, delta, tracks, result: r.project, landed: r.at, snap: s ? s[0] : null, overlap: !!r.overlapped, hint });
      return;
    }
    if (d.kind === 'stretch') {
      const speed = stretchSpeed(project, d.id, d.from + Math.round((e.clientX - d.startX) / zoom)) ?? d.speed;
      setDrag({ ...d, speed, result: setSpeed(project, [d.id], speed) });
      return;
    }
    if (d.kind === 'xfade') {
      // Dragging the start of the crossfade left, or its end right, makes it longer.
      const px = (e.clientX - d.startX) / zoom;
      const want = Math.max(0, d.from + Math.round(d.side === 'start' ? -px : px));
      const r = setCrossfadeLength(project, d.id, want);
      setDrag({ ...d, frames: r.frames, result: r.project });
      return;
    }
    if (d.kind === 'point') {
      const f = d.f0 + Math.round((e.clientX - d.startX) / zoom);
      const v = envelopeFromY(d.env, (e.clientY - d.top) / d.height);
      const result = movePoint(project, d.id, d.env, d.index, f, v);
      const moved = findClip(result, d.id)?.clip.envelopes?.[d.env]?.[d.index];
      setDrag({ ...d, result, value: moved?.v ?? v });
      return;
    }
    if (d.kind === 'gain') {
      const db = gainFromY(levelY(d.from, d.height) + (e.clientY - d.startY), d.height);
      setDrag({ ...d, db, result: setClipGain(project, [d.id], db) });
      return;
    }
    if (d.kind === 'fade') {
      const px = e.clientX - d.startX;
      const frames = Math.max(0, d.from + Math.round((d.end === 'in' ? px : -px) / zoom));
      const result = setFade(project, [d.id], d.end, frames, undefined, { withPartners: d.both });
      const c = findClip(result, d.id)!.clip;
      setDrag({ ...d, frames: (d.end === 'in' ? c.fadeIn : c.fadeOut)?.frames ?? 0, result });
      return;
    }
    if (d.kind === 'trim') {
      let frame = d.from + Math.round((e.clientX - d.startX) / zoom);
      const roll = d.mode === 'roll' ? rollRange(project, d.id, d.edge) : undefined;
      const exclude = d.mode === 'both' ? withLinked(project, [d.id]) : new Set([d.id, ...(roll ? [roll.other] : [])]);
      const s = snapTo([frame], exclude);
      if (s) frame = s[0];
      const range = roll ?? trimRange(project, d.id, d.edge, { only: d.mode === 'only' })!;
      frame = Math.min(range.max, Math.max(range.min, frame));
      const result = roll ? rollEdit(project, d.id, d.edge, frame) : trimClip(project, d.id, d.edge, frame, { only: d.mode === 'only' });
      setDrag({ ...d, frame, result, snap: s && s[0] === frame ? s[0] : null });
      // The preview shows the exact frame being cut at: the first frame kept, or the last.
      const c = findClip(result, d.id)!;
      const videoClip = c.track.kind === 'video' ? c.clip : c.clip.linkedTo ? findClip(result, c.clip.linkedTo)?.clip : undefined;
      if (d.mode !== 'both') controls.preview(result, d.edge === 'start' ? frame : Math.max(0, frame - 1));
      else if (videoClip) controls.preview(result, d.edge === 'start' ? videoClip.at : clipEnd(videoClip) - 1);
    }
  };

  const onUp = (e: React.PointerEvent) => {
    const d = dragRef.current;
    setDrag(null);
    if (!d) return;
    try {
      content.current?.releasePointerCapture(e.pointerId);
    } catch {
      // Not captured.
    }
    if (d.kind === 'move') {
      if (d.active && d.result !== project) {
        edit(() => d.result);
        if (d.overlap) onMessage('The clips overlap: a crossfade. Right-click it to choose the transition.');
      } else if (!d.active && !d.additive) setSelected(new Set([d.clicked]));
    } else if (d.kind === 'trim') {
      controls.endPreview();
      if (d.result !== project) edit(() => d.result);
    } else if (d.kind === 'stretch') {
      if (d.result !== project) {
        edit(() => d.result);
        onMessage(`Speed ${Number(d.speed.toFixed(1))}%.`);
      }
    } else if (d.kind === 'xfade') {
      if (d.result !== project) {
        edit(() => d.result);
        onMessage(d.frames === 0 ? 'Crossfade removed: the clips after it moved along.' : `Crossfade ${d.frames} frames long (${lengthText(d.frames, f)}).`);
      }
    } else if (d.kind === 'gain' || d.kind === 'fade' || d.kind === 'point') {
      if (d.result !== project) edit(() => d.result);
    } else if (d.kind === 'box') {
      if (!d.active) {
        // A click on an empty part of a track: nothing selected, and the playhead goes there.
        setSelected(new Set());
        controls.seek(Math.min(Math.floor(frameAt(e.clientX)), Math.max(0, end - 1)));
        return;
      }
      const [x0, x1] = [Math.min(d.x0, d.x1), Math.max(d.x0, d.x1)];
      const [y0, y1] = [Math.min(d.y0, d.y1), Math.max(d.y0, d.y1)];
      const hit = new Set(d.additive ? live : []);
      for (const { track: t, top, height } of rows) {
        if (top + height < y0 || top > y1 || t.lock) continue;
        for (const c of t.clips) if (c.at * zoom < x1 && clipEnd(c) * zoom > x0) hit.add(c.id);
      }
      setSelected(hit);
    }
  };

  // ---- dropping media and files ----

  /** The project media being dragged, if it's known (not files from Windows, or new files). */
  const draggedMedia = (): string[] | null => {
    if (dragging?.mediaIds) return dragging.mediaIds;
    if (dragging?.paths) {
      const items = dragging.paths.map((p) => findByPath(project, p));
      if (items.every((m) => !!m)) return items.map((m) => m!.id);
    }
    return null;
  };

  /** The number of the tracks a drop at this height goes on: the row under it (track 1 over the ruler). */
  const dropTrack = (clientY: number): number => {
    const y = clientY - content.current!.getBoundingClientRect().top;
    const row = rows.find((r) => y >= r.top && y < r.top + r.height);
    return row?.number ?? (y >= RULER_H + tracksHeight ? rows.at(-1)?.number ?? 1 : 1);
  };

  /** The cut or crossfade a transition dropped here would go on: on the track under the pointer, the nearest within reach. */
  const transitionTarget = (clientX: number, clientY: number): TransitionMark | null => {
    const y = clientY - content.current!.getBoundingClientRect().top;
    const row = rows.find((r) => y >= r.top && y < r.top + r.height);
    if (!row || row.track.lock || row.track.kind === 'caption') return null;
    const frame = frameAt(clientX);
    const reach = (SNAP_PX * 2) / zoom;
    const x = crossfadesOn(row.track).find((c) => frame >= c.start - reach && frame <= c.start + c.frames + reach);
    if (x) return { id: x.later.id, frame: x.start, trackId: row.track.id };
    let best: TransitionMark | null = null;
    for (const c of cutsOn(row.track)) if (Math.abs(c.at - frame) <= reach && (!best || Math.abs(c.at - frame) < Math.abs(best.frame - frame))) best = { id: c.later.id, frame: c.at, trackId: row.track.id };
    return best;
  };

  const onTransitionDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const target = transitionTarget(e.clientX, e.clientY);
    e.dataTransfer.dropEffect = target ? 'copy' : 'none';
    setTransitionDrop(target);
  };

  const onTransitionDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setTransitionDrop(null);
    onActivate();
    const t = droppedTransition(e);
    const target = transitionTarget(e.clientX, e.clientY);
    if (!t) return;
    if (!target) return onMessage('Drop a transition on the cut between two clips that touch, or on a crossfade.');
    const r = addTransition(project, target.id, t.kind, t.dir);
    if (r.frames === 0) return onMessage("There's no room for a transition at that cut: the clips are too short, or something on another track is in the way.");
    edit(() => r.project);
    const name = transitionName(findClip(r.project, target.id)!.clip);
    onMessage(findClip(project, target.id)!.track.kind === 'audio' ? `Sound crossfade, ${r.frames} frames long.` : `${name}, ${r.frames} frames long.`);
  };

  /** The video track under the pointer, for a title. */
  const titleRow = (clientY: number) => {
    const y = clientY - content.current!.getBoundingClientRect().top;
    const row = rows.find((r) => y >= r.top && y < r.top + r.height);
    return row?.track.kind === 'video' ? row : undefined;
  };

  const onTitleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const row = titleRow(e.clientY);
    if (!row || row.track.lock) {
      e.dataTransfer.dropEffect = 'none';
      setDrop(null);
      return;
    }
    e.dataTransfer.dropEffect = 'copy';
    const length = Math.round(5 * f);
    let frame = Math.round(frameAt(e.clientX));
    const s = snapTo([frame, frame + length], new Set());
    if (s) frame += s[1];
    setDrop({ frame: landingFrame(project, frame, new Set(), new Set([row.track.id])), length, snap: s ? s[0] : null, track: row.number, kinds: ['video'] });
  };

  const onTitleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const mark = drop;
    setDrop(null);
    onActivate();
    const style = droppedTitle(e);
    const row = titleRow(e.clientY);
    if (!style) return;
    if (!row) return onMessage('Drop a title on a video track.');
    addTitle(style, mark?.frame ?? Math.round(frameAt(e.clientX)), row.number);
  };

  // ---- dropping LUTs (stop 3b): on a picture clip, or on a video track ----

  /** Whether the app is dragging LUTs only, from Project media or the Explorer tab. */
  const draggingLuts = (): boolean => {
    const ids = draggedMedia();
    if (ids) return ids.length > 0 && ids.every((id) => project.media.find((m) => m.id === id)?.kind === 'lut');
    return !!dragging?.paths?.length && dragging.paths.every((p) => kindOf(p) === 'lut');
  };

  /** What a LUT dropped here goes on: the picture clip under the pointer, or else that video track. */
  const lutTarget = (clientX: number, clientY: number): LutTarget | null => {
    const y = clientY - content.current!.getBoundingClientRect().top;
    const row = rows.find((r) => y >= r.top && y < r.top + r.height);
    if (!row || row.track.kind !== 'video' || row.track.lock) return null;
    const frame = frameAt(clientX);
    // In a crossfade, the later clip (it's drawn on top).
    const clip = row.track.clips.filter((c) => frame >= c.at && frame < clipEnd(c)).at(-1);
    return { trackId: row.track.id, ...(clip ? { clipId: clip.id } : {}) };
  };

  const onLutDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const target = lutTarget(e.clientX, e.clientY);
    e.dataTransfer.dropEffect = target ? 'copy' : 'none';
    setDrop(null);
    setLutDrop(target);
  };

  /** Puts LUTs already in the project on a target: the last one, if several are dropped. */
  const applyLut = (mediaId: string, target: LutTarget) => {
    const m = project.media.find((x) => x.id === mediaId);
    if (!m) return;
    const name = fileName(m.path);
    if (target.clipId) {
      edit((p) => setColour(p, [target.clipId!], { lut: { media: mediaId } }));
      onMessage(`${name} is on the clip. Its strength is in the Clip tab's Colour part.`);
    } else {
      edit((p) => setTrackColour(p, target.trackId, { lut: { media: mediaId } }));
      const t = project.tracks.find((x) => x.id === target.trackId);
      onMessage(`${name} is on all of ${t ? trackName(project, t) : 'the track'}.`);
    }
  };

  /** Whether the files dragged from Windows are all caption files (stop 3d). */
  const draggingCaptions = (): boolean => !!dragging?.paths?.length && dragging.paths.every(isCaptionFile);

  /** The row under the pointer, if it's a caption track's. */
  const captionRowAt = (clientY: number) => {
    const y = clientY - content.current!.getBoundingClientRect().top;
    const row = rows.find((r) => y >= r.top && y < r.top + r.height);
    return row?.track.kind === 'caption' ? row : undefined;
  };

  /** Why the timeline won't take what's being dragged where it is now, said when it's let go (docs/Plan_PreviewCopyFixes.md). */
  const refused = useRef<string | null>(null);
  useEffect(() => {
    // Still set when the drag ends: it was let go there (a drop, or leaving the timeline, clears it).
    const ended = () => {
      const why = refused.current;
      refused.current = null;
      if (why) onMessage(why);
    };
    document.addEventListener('dragend', ended);
    return () => document.removeEventListener('dragend', ended);
  }, [onMessage]);

  const onDragOver = (e: React.DragEvent) => {
    refused.current = null;
    if (carriesTitle(e)) return onTitleDrag(e);
    if (carriesTransition(e)) return onTransitionDrag(e);
    if (!carriesMedia(e) && !carriesFiles(e)) return;
    if (draggingLuts()) return onLutDrag(e);
    if (lutDrop) setLutDrop(null);
    e.preventDefault();
    e.stopPropagation();
    if (draggingCaptions()) {
      // Caption files go onto a new caption track, from the start or the playhead (a question asks which).
      e.dataTransfer.dropEffect = 'copy';
      setDrop(null);
      return;
    }
    // Pictures and sound don't go on a caption track.
    if (captionRowAt(e.clientY) && !draggedMedia()?.every((id) => project.media.find((m) => m.id === id)?.kind === 'lut')) {
      e.dataTransfer.dropEffect = 'none';
      refused.current = CAPTION_ROW_REFUSED;
      setDrop(null);
      return;
    }
    const ids = draggedMedia();
    const track = dropTrack(e.clientY);
    if (ids && placementLocked(project, ids, track)) {
      e.dataTransfer.dropEffect = 'none';
      refused.current = lockedRefused(track);
      setDrop(null);
      return;
    }
    e.dataTransfer.dropEffect = 'copy';
    const length = ids ? placementLength(project, ids) : null;
    let frame = Math.round(frameAt(e.clientX));
    const s = snapTo(length ? [frame, frame + length] : [frame], new Set());
    if (s) frame += s[1];
    // Ctrl: project media overlaps what's there, as crossfades (stop 2d).
    const at = ids ? insertMedia(project, ids, frame, track, e.ctrlKey).at : landingFrame(project, frame);
    const hint = !!ids && !e.ctrlKey && !!insertMedia(project, ids, frame, track, true).overlapped;
    setDrop({ frame: at, length, snap: s ? s[0] : null, track, kinds: ids ? [...tracksFor(project, ids)] : ['video', 'audio'], overlap: !!ids && e.ctrlKey, hint });
  };

  const onDrop = (e: React.DragEvent) => {
    refused.current = null;
    if (carriesTitle(e)) return onTitleDrop(e);
    if (carriesTransition(e)) return onTransitionDrop(e);
    if (!carriesMedia(e) && !carriesFiles(e)) return;
    e.preventDefault();
    e.stopPropagation();
    const at = drop?.frame ?? landingFrame(project, Math.round(frameAt(e.clientX)));
    const track = drop?.track ?? dropTrack(e.clientY);
    setDrop(null);
    setLutDrop(null);
    onActivate();
    // Keys go to the timeline after a drop, not to the list the files came from.
    (document.activeElement as HTMLElement | null)?.blur();
    const target = lutTarget(e.clientX, e.clientY);
    const noTarget = () => onMessage('Drop a LUT on a picture clip, or on an unlocked video track to put it on all of that track.');
    if (carriesMedia(e)) {
      const all = droppedMedia(e).filter((id) => project.media.some((m) => m.id === id));
      const lutIds = all.filter((id) => project.media.find((m) => m.id === id)?.kind === 'lut');
      const ids = all.filter((id) => !lutIds.includes(id));
      if (lutIds.length && !ids.length) return target ? applyLut(lutIds.at(-1)!, target) : noTarget();
      if (!ids.length) return onMessage("That file isn't in the project any more, so it can't be added to the timeline.");
      if (captionRowAt(e.clientY)) return onMessage(CAPTION_ROW_REFUSED);
      if (placementLocked(project, ids, track)) return onMessage(lockedRefused(track));
      const r = insertMedia(project, ids, at, track, e.ctrlKey);
      if (r.overlapped) onMessage('The clips overlap: a crossfade. Right-click it to choose the transition.');
      edit(() => r.project);
      setSelected(new Set(r.clipIds));
      controls.seek(r.at);
      return;
    }
    const paths = droppedPaths(e);
    if (paths.some((p) => /\.pphant$/i.test(p))) onMessage("Projects can't be added to the timeline.");
    const captionPaths = paths.filter(isCaptionFile);
    if (captionPaths.length) onDropCaptions?.(captionPaths, Math.round(frameAt(e.clientX)));
    if (captionRowAt(e.clientY) && paths.some((p) => !isCaptionFile(p) && kindOf(p) !== 'lut')) return onMessage(CAPTION_ROW_REFUSED);
    const lutPaths = paths.filter((p) => kindOf(p) === 'lut');
    const media = paths.filter((p) => !/\.pphant$/i.test(p) && kindOf(p) !== 'lut' && !isCaptionFile(p));
    if (lutPaths.length && !media.length) return target ? onDropLuts(lutPaths, target) : noTarget();
    if (media.length) onDropPaths(media, at, track);
  };

  // ---- drawing ----

  const totalWidth = Math.max(view.width, (Math.max(end, drop ? drop.frame + (drop.length ?? 0) : 0) + f * 30) * zoom);
  const moveDrag = drag?.kind === 'move' && drag.active ? drag : null;
  const trimDrag = drag?.kind === 'trim' ? drag : null;
  const levelDrag = drag?.kind === 'gain' || drag?.kind === 'fade' || drag?.kind === 'point' ? drag : null;
  const xfadeDrag = drag?.kind === 'xfade' ? drag : null;
  const stretchDrag = drag?.kind === 'stretch' ? drag : null;
  const shown = moveDrag ? moveDrag.result : trimDrag ? trimDrag.result : levelDrag ? levelDrag.result : xfadeDrag ? xfadeDrag.result : stretchDrag ? stretchDrag.result : project;
  const movingIds = moveDrag ? withLinked(project, moveDrag.ids) : null;
  // A move onto a new track shows that track while dragging.
  const shownRows = shown === project ? rows : trackRows(shown, trackSizes(grow ? view.height : 0, shown));
  const snapLine = moveDrag?.snap ?? trimDrag?.snap ?? drop?.snap ?? null;

  return (
    <section className="pp-timeline-area" aria-label="Timeline" data-testid="timeline-area">
      <div className="pp-tl-bar">
        <button type="button" className="pp-icon-button" aria-label="Undo (Ctrl+Z)" title="Undo (Ctrl+Z)" disabled={!canUndo} onClick={onUndo}>
          <Icon name="undo" size={18} />
        </button>
        <button type="button" className="pp-icon-button" aria-label="Redo (Ctrl+Y)" title="Redo (Ctrl+Y)" disabled={!canRedo} onClick={onRedo}>
          <Icon name="redo" size={18} />
        </button>
        <span className="pp-tl-sep" />
        <button type="button" className="pp-button" onClick={split} title="Split at the playhead (S)">
          <Icon name="split" size={18} />
          Split
        </button>
        <button type="button" className="pp-button" onClick={() => remove(false)} disabled={live.size === 0} title="Delete, leaving a gap (Delete)">
          <Icon name="remove" size={18} />
          Delete
        </button>
        <button type="button" className="pp-button" onClick={() => remove(true)} disabled={live.size === 0} title="Delete and close the gap (Shift+Delete)">
          Delete and close gap
        </button>
        <button type="button" className="pp-button" onClick={toggleLink} disabled={live.size === 0} title="Unlink a clip from its sound, or link them (Ctrl+L)">
          <Icon name="link" size={18} />
          {anyLinked(project, live) ? 'Unlink' : 'Link'}
        </button>
        <span className="pp-tl-sep" />
        <button
          type="button"
          className="pp-button"
          aria-pressed={snapping}
          data-testid="snapping"
          onClick={() => setSnapping((s) => !s)}
          title="Snap to clip edges and the playhead (N)"
        >
          <Icon name="snap" size={18} />
          Snapping {snapping ? 'on' : 'off'}
        </button>
        <label
          className="pp-tl-envelope"
          title="Envelopes: a line with points across each clip, for a volume, pan or opacity that changes over time. Choose one to show it on the clips; E goes through them."
        >
          {/* No icon here: with one, the row no longer fits in a normal window. */}
          <select
            value={envelope ?? 'off'}
            aria-label="Envelopes (E)"
            data-testid="envelope-choice"
            data-showing={envelope ? 'true' : undefined}
            onChange={(e) => showEnvelope(e.target.value === 'off' ? null : (e.target.value as EnvelopeKind))}
          >
            <option value="off">No envelopes</option>
            <option value="volume">Volume</option>
            <option value="pan">Pan</option>
            <option value="opacity">Opacity</option>
          </select>
        </label>
        <span className="pp-tl-sep" />
        <button type="button" className="pp-icon-button" aria-label="Zoom out (-)" title="Zoom out (-)" onClick={() => zoomTo(zoom / 1.5)}>
          <Icon name="zoomOut" size={18} />
        </button>
        <button type="button" className="pp-icon-button" aria-label="Zoom in (=)" title="Zoom in (=)" onClick={() => zoomTo(zoom * 1.5)}>
          <Icon name="zoomIn" size={18} />
        </button>
        <button type="button" className="pp-icon-button" aria-label="Zoom to fit (\)" title="Zoom to fit the whole timeline (\)" onClick={zoomToFit}>
          <Icon name="fit" size={18} />
        </button>
        <span className="pp-tl-grow" />
        <button type="button" className="pp-icon-button" aria-label="Keyboard shortcuts (F1)" title="Keyboard shortcuts (F1)" onClick={onShortcuts}>
          <Icon name="keyboard" size={18} />
        </button>
      </div>

      <div className="pp-tl-body">
        <div className="pp-tl-heads" role="group" aria-label="Tracks">
          <div className="pp-tl-corner" style={{ height: RULER_H }}>
            <button
              type="button"
              className="pp-button pp-small"
              data-testid="add-track"
              title="Add a video, sound or caption track"
              aria-haspopup="menu"
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                setTrackMenu({ id: '', x: r.left, y: r.bottom });
              }}
            >
              <Icon name="new" size={14} />
              Add track
            </button>
          </div>
          <div
            className="pp-tl-heads-list"
            ref={headsList}
            onWheel={(e) => {
              if (scroller.current) scroller.current.scrollTop += e.deltaY;
            }}
          >
            {rows.map((r) => (
              <TrackHead
                key={r.track.id}
                project={project}
                track={r.track}
                height={r.height}
                renaming={renaming === r.track.id}
                onRename={(name) => {
                  setRenaming(null);
                  if (name !== null) edit((p) => renameTrack(p, r.track.id, name));
                }}
                onStartRename={() => setRenaming(r.track.id)}
                onToggle={(what) => toggleTrack(r.track.id, what)}
                onMenu={(x, y) => setTrackMenu({ id: r.track.id, x, y })}
              />
            ))}
          </div>
        </div>
        <div
          className="pp-tl-scroll"
          ref={scroller}
          // At its usual height: as tall as the tracks, up to two of each kind (as before stop 2d), and
          // on a tall window at least that tall, so there's room to add them (USUAL_ROOM_ABOVE_REM).
          style={
            grow
              ? undefined
              : {
                  minHeight: `calc(min(${TIMELINE_BASE_HEIGHT}px, max(${TIMELINE_SMALLEST_HEIGHT}px, 100vh - ${USUAL_ROOM_ABOVE_REM}rem)) + ${view.bar}px)`,
                  maxHeight: RULER_H + USUAL_TRACKS_H + view.bar,
                }
          }
          onScroll={measureView}
          onWheel={(e) => {
            if (e.ctrlKey) {
              e.preventDefault();
              zoomTo(zoom * (e.deltaY < 0 ? 1.25 : 0.8), frameAt(e.clientX));
            } else if (e.shiftKey) {
              // Shift and the wheel: up and down through the tracks.
              e.currentTarget.scrollTop += e.deltaY || e.deltaX;
            } else if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
              e.currentTarget.scrollLeft += e.deltaY;
            }
          }}
        >
          <div
            className="pp-tl-content"
            ref={content}
            style={{ width: totalWidth, height: RULER_H + tracksHeight }}
            data-testid="timeline"
            data-zoom={zoom}
            data-snapping={snapping ? 'true' : 'false'}
            onPointerDown={onBackgroundDown}
            onDoubleClick={onEnvelopeDouble}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
            onDragOver={onDragOver}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                // Let go over a spot that won't take it, the drag leaves with nowhere to go: the reason stays, for the drag's end.
                if (e.relatedTarget) refused.current = null;
                setDrop(null);
                setTransitionDrop(null);
                setLutDrop(null);
              }
            }}
            onDrop={onDrop}
          >
            <Ruler fps={f} zoom={zoom} left={view.left} width={view.width} />
            {shownRows.map(({ track: t, number, top, height }) => {
              const clips = t.clips.filter((c) => !movingIds?.has(c.id));
              return (
                <div
                  key={t.id}
                  className="pp-tl-track"
                  data-kind={t.kind}
                  data-testid={`track-${t.kind}`}
                  data-track={t.id}
                  data-number={number}
                  data-locked={t.lock ? 'true' : undefined}
                  data-hidden={t.hidden ? 'true' : undefined}
                  style={{ top, height }}
                >
                  {clips.map((c) => (
                    <ClipBox
                      key={c.id}
                      clip={c}
                      kind={t.kind}
                      project={shown}
                      view={c.media ? views[c.media] : undefined}
                      zoom={zoom}
                      selected={shownSelection.has(c.id)}
                      onPointerDown={(e) => onClipDown(e, c)}
                      onGainDown={(e) => onGainDown(e, c)}
                      envelope={envelope && ENVELOPES[envelope].on === t.kind ? envelope : null}
                      locked={!!t.lock}
                      selectedPoint={point && point.id === c.id && point.env === envelope ? point.index : null}
                      onPointDown={(e, i) => envelope && onPointDown(e, c, envelope, i)}
                      onPointKey={(e, i) => envelope && onPointKey(e, c, envelope, i)}
                      onPointFocus={(i) => envelope && setPoint({ id: c.id, env: envelope, index: i })}
                      onSectionMenu={(index, isPoint, x, y) => envelope && openSectionMenu(c, envelope, index, isPoint, x, y)}
                      onShowEnvelope={showEnvelope}
                      onFadeDown={(e, which) => onFadeDown(e, c, which)}
                      dragLabel={
                        levelDrag?.id === c.id || (levelDrag?.kind === 'fade' && levelDrag.both && findClip(project, levelDrag.id)?.clip.linkedTo === c.id)
                          ? levelDrag
                          : trimDrag && trimDrag.mode !== 'both' && trimDrag.id === c.id
                            ? trimDrag
                            : null
                      }
                      onPanCrop={t.kind === 'video' && onPanCrop && !c.title ? () => onPanCrop(c.id) : undefined}
                      onMenu={(x, y) => {
                        onActivate();
                        if (!shownSelection.has(c.id)) setSelected(new Set([c.id]));
                        setMenu({ id: c.id, x, y });
                      }}
                      onChoose={(add) => {
                        onActivate();
                        setSelected((s) => {
                          if (!add) return new Set([c.id]);
                          const n = new Set(s);
                          if (n.has(c.id)) n.delete(c.id);
                          else n.add(c.id);
                          return n;
                        });
                      }}
                    />
                  ))}
                  {crossfadesOn(t)
                    .filter((x) => !movingIds?.has(x.earlier.id) && !movingIds?.has(x.later.id))
                    .map((x) => (
                      <CrossfadeBox
                        key={x.later.id}
                        x={x}
                        kind={t.kind}
                        zoom={zoom}
                        label={t.kind === 'video' ? transitionName(x.later) : `Sound crossfade, ${SOUND_CURVES.find((c) => c.id === transitionOf(x.later).curve)!.label.toLowerCase()}`}
                        length={xfadeText(x)}
                        locked={!!t.lock}
                        dragging={xfadeDrag?.id === x.later.id}
                        onPointerDown={(e) => onXfadeDown(e, x)}
                        onKeyDown={(e) => onXfadeKey(e, x)}
                        onMenu={(mx, my) => {
                          onActivate();
                          setXfadeMenu({ id: x.later.id, x: mx, y: my });
                        }}
                      />
                    ))}
                  {transitionDrop?.trackId === t.id && <div className="pp-transition-drop" data-testid="transition-drop" data-frame={transitionDrop.frame} style={{ left: transitionDrop.frame * zoom - 8 }} />}
                  {lutDrop?.trackId === t.id && <LutDropMark project={project} target={lutDrop} zoom={zoom} />}
                  {moveDrag &&
                    t.clips
                      .filter((c) => movingIds!.has(c.id))
                      .map((c) => {
                        const was = findClip(project, c.id)!.clip;
                        const px = moveDrag.delta * zoom;
                        return (
                          <div key={c.id}>
                            <div className="pp-clip pp-clip-floating" data-kind={t.kind} style={{ left: was.at * zoom + px, width: Math.max(2, (c.out - c.in) * zoom) }}>
                              <span className="pp-clip-name">{c.caption !== undefined ? captionName(c.caption) : fileName(project.media.find((m) => m.id === c.media)?.path ?? '')}</span>
                            </div>
                            <div className="pp-clip-ghost" data-testid="landing-outline" style={{ left: c.at * zoom, width: Math.max(2, (c.out - c.in) * zoom) }} />
                          </div>
                        );
                      })}
                  {drop && drop.track === number && drop.kinds.includes(t.kind) && t.kind !== 'caption' && (t.kind === 'video' || drop.length !== null || !drop.kinds.includes('video')) && (
                    <div
                      className={drop.length === null ? 'pp-drop-line' : 'pp-clip-ghost'}
                      data-testid="drop-outline"
                      data-frame={drop.frame}
                      style={{ left: drop.frame * zoom, width: drop.length === null ? undefined : Math.max(2, drop.length * zoom) }}
                    />
                  )}
                </div>
              );
            })}
            {snapLine !== null && <div className="pp-snap-line" data-testid="snap-line" data-frame={snapLine} style={{ left: snapLine * zoom }} />}
            {drag?.kind === 'box' && drag.active && (
              <div
                className="pp-tl-box"
                style={{ left: Math.min(drag.x0, drag.x1), top: Math.min(drag.y0, drag.y1), width: Math.abs(drag.x1 - drag.x0), height: Math.abs(drag.y1 - drag.y0) }}
              />
            )}
            <div className="pp-playhead" data-testid="playhead" data-frame={playhead} style={{ left: playhead * zoom }}>
              <span className="pp-playhead-grip" />
            </div>
            {menu && findClip(project, menu.id)?.clip.caption !== undefined && (
              <CaptionMenuPopup
                x={menu.x}
                y={menu.y}
                onClose={() => setMenu(null)}
                onEdit={() => onEditCaption?.(menu.id)}
                onAddAfter={() => {
                  const c = findClip(project, menu.id)!.clip;
                  addCaption(Math.max(playhead, clipEnd(c)));
                }}
                onSplit={split}
                onDelete={() => remove(false)}
              />
            )}
            {menu && findClip(project, menu.id) && findClip(project, menu.id)!.clip.caption === undefined && (
              <ClipMenuPopup
                project={project}
                clip={findClip(project, menu.id)!.clip}
                kind={findClip(project, menu.id)!.track.kind}
                x={menu.x}
                y={menu.y}
                onClose={() => setMenu(null)}
                onShape={(which, shape) => edit((p) => setFadeShape(p, live.size ? live : [menu.id], which, shape))}
                onMatchFades={() => edit((p) => matchFades(p, menu.id))}
                onRemoveFades={() => edit((p) => setFade(setFade(p, live.size ? live : [menu.id], 'in', 0), live.size ? live : [menu.id], 'out', 0))}
                onResetLevel={() => edit((p) => setClipGain(p, live.size ? live : [menu.id], 0))}
                onNormalize={() => void normalize(live.size ? [...live] : [menu.id])}
                onSpeech={onCaptionsFromSpeech ? (id) => onCaptionsFromSpeech(id) : undefined}
                onPanCrop={onPanCrop && !findClip(project, menu.id)?.clip.title ? () => onPanCrop(menu.id) : undefined}
                onCopyColour={() => copyColour(menu.id)}
                onPasteColour={() => pasteColour(menu.id)}
                onClearEnvelope={(env) => edit((p) => clearEnvelope(p, menu.id, env))}
                showing={envelope}
                onShowEnvelope={(env) => showEnvelope(envelope === env ? null : env)}
                section={menu.section}
                onSectionShape={(shape) => menu.section && changeSectionShape(menu.id, menu.section.env, menu.section.index, shape)}
                onRemovePoint={() => {
                  if (!menu.section) return;
                  const next = removePoint(project, menu.id, menu.section.env, menu.section.index);
                  setPoint(null);
                  if (next !== project) edit(() => next);
                }}
              />
            )}
            {xfadeMenu && findClip(project, xfadeMenu.id) && (
              <CrossfadeMenuPopup
                clip={findClip(project, xfadeMenu.id)!.clip}
                kind={findClip(project, xfadeMenu.id)!.track.kind}
                x={xfadeMenu.x}
                y={xfadeMenu.y}
                onClose={() => setXfadeMenu(null)}
                onChange={(change) => {
                  const next = setTransition(project, [xfadeMenu.id], change);
                  if (next === project) return;
                  edit(() => next);
                  const c = findClip(next, xfadeMenu.id)!;
                  onMessage(c.track.kind === 'video' ? `The crossfade is now ${transitionName(c.clip)}.` : `The sound crossfade is now ${SOUND_CURVES.find((s) => s.id === transitionOf(c.clip).curve)!.label.toLowerCase()}.`);
                }}
                onLength={(frames) => crossfadeTo(xfadeMenu.id, frames)}
                onRemove={() => crossfadeTo(xfadeMenu.id, 0)}
                frames={crossfadesOn(findClip(project, xfadeMenu.id)!.track).find((x) => x.later.id === xfadeMenu.id)?.frames ?? 0}
                fps={f}
              />
            )}
            {trackMenu && (trackMenu.id === '' || project.tracks.some((t) => t.id === trackMenu.id)) && (
              <TrackMenuPopup
                project={project}
                track={project.tracks.find((t) => t.id === trackMenu.id) ?? null}
                x={trackMenu.x}
                y={trackMenu.y}
                onClose={() => setTrackMenu(null)}
                onAdd={addTrackOf}
                onRename={(id) => setRenaming(id)}
                onMove={moveTrackBy}
                onRemove={removeTrackById}
                onLayer={(id) => onTrackLayer?.(id)}
                onImportCaptions={onImportCaptions}
                onSpeech={onCaptionsFromSpeech ? () => onCaptionsFromSpeech() : undefined}
              />
            )}
            {end === 0 && !drop && (
              <p className="pp-tl-empty pp-muted" style={{ left: view.left + 16 }}>
                Drag clips here from Project media, the Explorer tab or File Explorer. Or select a file in Project media and press Insert.
                <br />
                Captions: the Captions menu.
              </p>
            )}
          </div>
        </div>
      </div>
      {(moveDrag?.hint || drop?.hint) && (
        <div className="pp-drag-hint" role="note" data-testid="overlap-hint">
          <Icon name="transition" size={16} />
          <span>
            <strong>Hold Ctrl</strong> to overlap the clips and make a crossfade. Without it, they go side by side.
          </span>
        </div>
      )}
      {envelope && !envelopeHintSeen && (
        <div className="pp-env-note" role="note" data-testid="envelope-note">
          <Icon name="envelope" size={16} />
          <span>
            <strong>{ENVELOPES[envelope].label} envelopes:</strong> double-click the line on a clip to add a point. Drag a point to change it; right-click the line to curve it.
          </span>
          <button type="button" className="pp-icon-button" aria-label="Close this note" title="Close this note" data-testid="envelope-note-close" onClick={() => onEnvelopeHintSeen?.()}>
            ×
          </button>
        </div>
      )}
    </section>
  );
}

const RULER_H = 34;
const VIDEO_H = 64;
const AUDIO_H = 52;
/** A caption track's row: one line of text (stop 3d). */
const CAPTION_H = 44;
const MAX_TRACK_SCALE = 2;
/** At its usual height, the timeline has room for two tracks of each kind; more scroll. */
const USUAL_TRACKS_H = 2 * (VIDEO_H + AUDIO_H);
/** The ruler and room for two tracks of each kind at their usual size, in pixels: the timeline's usual height. */
export const TIMELINE_BASE_HEIGHT = RULER_H + USUAL_TRACKS_H;
/**
 * At its usual height, the tracks area leaves at least this much of the window (rem) for everything
 * else: the header, the side panel and preview, and the timeline's buttons. So on the app's first
 * window size (1280 × 860) it's as it was, room for one track of each kind and a little more, and
 * on a taller window (a maximized one on a 1080p screen) it has room for two of each.
 */
export const USUAL_ROOM_ABOVE_REM = 41;
/** The room for tracks (pixels) at the usual height, in this window (see USUAL_ROOM_ABOVE_REM). */
function usualTracksRoom(): number {
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  return Math.min(USUAL_TRACKS_H, Math.max(VIDEO_H + AUDIO_H, window.innerHeight - USUAL_ROOM_ABOVE_REM * rem - RULER_H));
}

/** The least it shrinks to on a small window: the ruler and one track of each kind. */
export const TIMELINE_SMALLEST_HEIGHT = RULER_H + VIDEO_H + AUDIO_H;

/**
 * Track heights for a scroll area `height` pixels tall: their usual size, up to twice that, as
 * far as the tracks fill it.
 */
function trackSizes(height: number, p: Project): { video: number; audio: number; caption: number; scale: number } {
  // The tracks grow only once there's more room than at the usual height (room for two of each
  // kind, or less on a small window), so taller than usual always means taller tracks.
  const base = Math.max(usualTracksRoom(), tracksOf(p, 'video').length * VIDEO_H + tracksOf(p, 'audio').length * AUDIO_H + tracksOf(p, 'caption').length * CAPTION_H);
  const room = (height - RULER_H) / Math.max(1, base);
  const scale = Math.min(MAX_TRACK_SCALE, Math.max(1, Number.isFinite(room) ? room : 1));
  return { video: Math.floor(VIDEO_H * scale), audio: Math.floor(AUDIO_H * scale), caption: Math.floor(CAPTION_H * scale), scale };
}

/** A track's row on the timeline: picture tracks from the top layer down, then sound tracks 1, 2…, then caption tracks 1, 2… */
interface Row {
  track: Track;
  number: number;
  top: number;
  height: number;
}

function trackRows(p: Project, sizes: { video: number; audio: number; caption: number }): Row[] {
  const rows: Row[] = [];
  let top = RULER_H;
  const add = (track: Track, number: number) => {
    const height = sizes[track.kind];
    rows.push({ track, number, top, height });
    top += height;
  };
  const video = tracksOf(p, 'video');
  for (let i = video.length - 1; i >= 0; i--) add(video[i], i + 1);
  tracksOf(p, 'audio').forEach((t, i) => add(t, i + 1));
  tracksOf(p, 'caption').forEach((t, i) => add(t, i + 1));
  return rows;
}

/** The row of a kind nearest to a height on the timeline (pixels from its top). */
function nearestRow(rows: readonly Row[], kind: TrackKind, y: number): Row | undefined {
  let best: Row | undefined;
  let gap = Infinity;
  for (const r of rows) {
    if (r.track.kind !== kind) continue;
    const d = y < r.top ? r.top - y : y >= r.top + r.height ? y - (r.top + r.height - 1) : 0;
    if (d < gap) {
      gap = d;
      best = r;
    }
  }
  return best;
}

/**
 * Where a sound clip's level line is, from its top: +12 dB at the top, 0 dB a quarter of the way
 * down, silent at the bottom.
 */
function levelY(db: number, height: number): number {
  const frac = db >= 0 ? 0.25 * (1 - db / MAX_DB) : db <= SILENT_DB ? 1 : 0.25 + 0.75 * (db / SILENT_DB);
  return frac * height;
}

/** Where an envelope value sits on a clip, from its top (0) to its bottom (1): volume as the level line, pan Left at the top, opacity 100% at the top. */
function envelopeY(env: EnvelopeKind, v: number): number {
  if (env === 'volume') return levelY(v, 1);
  const e = ENVELOPES[env];
  const frac = (v - e.min) / (e.max - e.min);
  return env === 'pan' ? frac : 1 - frac;
}

/** The envelope value at a height on a clip (0 top, 1 bottom); volume catches at 0 dB, pan at the centre. */
function envelopeFromY(env: EnvelopeKind, y: number): number {
  const t = Math.min(1, Math.max(0, y));
  if (env === 'volume') return gainFromY(t, 1);
  const e = ENVELOPES[env];
  const v = env === 'pan' ? e.min + t * (e.max - e.min) : e.max - t * (e.max - e.min);
  return env === 'pan' && Math.abs(v) < 4 ? 0 : Math.round(v);
}

/** The level for a point on the line; it catches at 0 dB, so going back there is easy. */
function gainFromY(y: number, height: number): number {
  const frac = Math.min(1, Math.max(0, y / height));
  const db = frac <= 0.25 ? MAX_DB * (1 - frac / 0.25) : SILENT_DB * ((frac - 0.25) / 0.75);
  const v = Math.round(db * 10) / 10;
  return Math.abs(v) < 0.4 ? 0 : v;
}

/**
 * Short labels on a row of their own, with tick marks under them: a tall one at each label and
 * short ones between. Only the part in view is drawn.
 */
function Ruler({ fps, zoom, left, width }: { fps: number; zoom: number; left: number; width: number }) {
  const { label, tick } = rulerSteps(fps, zoom);
  const step = tick ?? label;
  const first = Math.max(0, Math.floor(left / zoom / label) * label);
  const ticks: number[] = [];
  for (let fr = first; fr * zoom < left + width + LABEL_PAD; fr += step) ticks.push(fr);
  return (
    <div className="pp-ruler" style={{ height: RULER_H }} data-testid="ruler" data-label-step={label} data-tick-step={tick ?? 0}>
      {ticks.map((fr) =>
        fr % label === 0 ? (
          <Fragment key={fr}>
            <span className="pp-ruler-label" data-testid="ruler-label" data-frame={fr} style={{ left: fr * zoom }} data-first={fr === 0 ? 'true' : undefined}>
              {rulerLabel(fr, fps)}
            </span>
            <span className="pp-ruler-tick pp-ruler-major" style={{ left: fr * zoom }} />
          </Fragment>
        ) : (
          <span key={fr} className="pp-ruler-tick" style={{ left: fr * zoom }} />
        ),
      )}
    </div>
  );
}

const LABEL_PAD = 100;

function ClipBox({
  clip,
  kind,
  project,
  view,
  zoom,
  selected,
  onPointerDown,
  onChoose,
  onGainDown,
  onFadeDown,
  onMenu,
  dragLabel,
  onPanCrop,
  envelope,
  locked,
  selectedPoint,
  onPointDown,
  onPointKey,
  onPointFocus,
  onSectionMenu,
  onShowEnvelope,
}: {
  clip: Clip;
  kind: Track['kind'];
  project: Project;
  view: MediaView | undefined;
  zoom: number;
  selected: boolean;
  onPointerDown: (e: React.PointerEvent) => void;
  onChoose: (add: boolean) => void;
  onGainDown: (e: React.PointerEvent) => void;
  onFadeDown: (e: React.PointerEvent, which: FadeEnd) => void;
  /** Opens the clip menu at a point on the screen. */
  onMenu: (x: number, y: number) => void;
  /** The level or fade being dragged on this clip, to show its value. */
  dragLabel: Drag | null;
  /** Pictures: opens Position and crop (the small button on the clip). */
  onPanCrop?: () => void;
  /** The envelope shown on this clip (stop 2c), or null. */
  envelope: EnvelopeKind | null;
  locked: boolean;
  selectedPoint: number | null;
  onPointDown: (e: React.PointerEvent, index: number) => void;
  onPointKey: (e: React.KeyboardEvent, index: number) => void;
  onPointFocus: (index: number) => void;
  /** Right-click on the envelope's line or a point: the menu for the section starting at point `index`. */
  onSectionMenu: (index: number, isPoint: boolean, x: number, y: number) => void;
  /** The small mark on a clip with an envelope: shows it. */
  onShowEnvelope: (env: EnvelopeKind) => void;
}) {
  const m = project.media.find((x) => x.id === clip.media);
  // A title is named by its first line of text (stop 2e), a caption by its text (stop 3d).
  const caption = clip.caption !== undefined;
  const name = clip.title ? titleName(clip.title) : caption ? captionName(clip.caption!) : m ? fileName(m.path) : 'Missing';
  // A caption that may be hard to read gets a small mark, and a note saying why (stop 3d).
  const reading = caption ? readingProblems(project, clip) : [];
  const f = projectFps(project);
  const offline = view && view.state !== 'ready' && view.state !== 'checking';
  const width = Math.max(2, (clip.out - clip.in) * zoom);
  const gain = clip.gain ?? 0;
  const fadeInPx = (clip.fadeIn?.frames ?? 0) * zoom;
  const fadeOutPx = (clip.fadeOut?.frames ?? 0) * zoom;
  const fadeWords = [clip.fadeIn && `fade in ${(clip.fadeIn.frames / f).toFixed(2)} seconds`, clip.fadeOut && `fade out ${(clip.fadeOut.frames / f).toFixed(2)} seconds`]
    .filter(Boolean)
    .join(', ');
  const label =
    dragLabel?.kind === 'point'
      ? `${ENVELOPES[dragLabel.env].label} ${envelopeText(dragLabel.env, dragLabel.value)}`
      : dragLabel?.kind === 'gain'
      ? dbText(dragLabel.db)
      : dragLabel?.kind === 'fade'
        ? `Fade ${dragLabel.end} ${(dragLabel.frames / f).toFixed(2)} s (${dragLabel.frames} frames)`
        : dragLabel?.kind === 'trim'
          ? splitText(project, clip, dragLabel.edge, kind)
          : null;
  // Where this clip reaches past its partner (a J-cut or L-cut), a small mark at that edge.
  const offStart = edgeOffset(project, clip, 'start');
  const offEnd = edgeOffset(project, clip, 'end');
  // The envelopes this clip has that aren't showing: a small mark says so, and shows them.
  const hiddenEnvelopes = envelopeKinds(kind).filter((k) => clip.envelopes?.[k]?.length && k !== envelope);
  const hiddenNames = hiddenEnvelopes.map((k) => ENVELOPES[k].label.toLowerCase()).join(' and ');
  return (
    <div
      className="pp-clip"
      role="button"
      tabIndex={0}
      data-kind={kind}
      data-title={clip.title ? clip.title.style : undefined}
      data-caption={caption ? clip.caption : undefined}
      data-reading={reading.length ? reading.length : undefined}
      data-testid="clip"
      data-id={clip.id}
      data-media={clip.media}
      data-name={name}
      data-at={clip.at}
      data-in={clip.in}
      data-out={clip.out}
      data-speed={clip.speed ?? 100}
      data-keep-pitch={clip.keepPitch === false ? 'false' : 'true'}
      data-linked={clip.linkedTo ?? ''}
      data-gain={gain}
      data-fade-in={clip.fadeIn?.frames ?? 0}
      data-fade-out={clip.fadeOut?.frames ?? 0}
      data-fade-in-shape={clip.fadeIn?.shape ?? ''}
      data-fade-out-shape={clip.fadeOut?.shape ?? ''}
      data-offset-start={offStart}
      data-offset-end={offEnd}
      data-selected={selected ? 'true' : undefined}
      data-offline={offline ? 'true' : undefined}
      data-envelopes={Object.entries(clip.envelopes ?? {})
        .map(([k, pts]) => `${k}:${pts?.length ?? 0}`)
        .join(' ')}
      aria-pressed={selected}
      aria-label={`${name}, ${clip.title ? 'title' : caption ? 'caption' : kind === 'video' ? 'picture' : 'sound'}${reading.length ? ', may be hard to read' : ''}, from ${timecode(clip.at / f, f)} to ${timecode(clipEnd(clip) / f, f)}${kind === 'audio' && gain !== 0 ? `, level ${dbText(gain)}` : ''}${fadeWords ? `, ${fadeWords}` : ''}${clip.linkedTo ? ', linked' : ''}${offline ? ', offline' : ''}`}
      style={{ left: clip.at * zoom, width }}
      onPointerDown={onPointerDown}
      onKeyDown={(e) => {
        if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) {
          e.preventDefault();
          const r = e.currentTarget.getBoundingClientRect();
          onMenu(r.left + 8, r.bottom);
          return;
        }
        if (e.key !== 'Enter') return;
        e.preventDefault();
        onChoose(e.ctrlKey);
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        // On the envelope's line, between two points: that section's shape menu.
        const pts = envelope ? clip.envelopes?.[envelope] : undefined;
        if (envelope && pts) {
          const r = e.currentTarget.getBoundingClientRect();
          const at = (e.clientX - r.left) / zoom;
          const i = sectionAt(pts, at);
          const lineY = r.top + envelopeY(envelope, envelopeValue(pts, at, ENVELOPES[envelope].def)) * r.height;
          if (i >= 0 && Math.abs(e.clientY - lineY) <= 12) return onSectionMenu(i, false, e.clientX, e.clientY);
        }
        onMenu(e.clientX, e.clientY);
      }}
    >
      {kind === 'video' && view?.thumb && width > 60 && <img className="pp-clip-thumb" src={view.thumb} alt="" draggable={false} />}
      {kind === 'audio' && view?.wave && m && <ClipWave peaks={view.wave} from={(clip.in * speedOf(clip)) / mediaFrames(project, m)} to={(clip.out * speedOf(clip)) / mediaFrames(project, m)} width={width} />}
      <span className="pp-clip-name">
        {offline ? 'Offline: ' : ''}
        {name}
      </span>
      {clip.title && width > 40 && <Icon name="title" size={14} />}
      {reading.length > 0 && width >= 20 && (
        <span className="pp-clip-reading" data-testid="reading-mark" title={reading.join(' ')} role="img" aria-label={`May be hard to read: ${reading.join(' ')}`}>
          <Icon name="warning" size={14} />
        </span>
      )}
      {clip.speed !== undefined && width > 50 && (
        <span className="pp-clip-speed" data-testid="clip-speed-mark">
          {speedText(clip)}
        </span>
      )}
      {clip.linkedTo && width > 40 && <Icon name="link" size={14} />}
      {(clip.fadeIn || clip.fadeOut) && <FadeShade width={width} clip={clip} zoom={zoom} />}
      {offStart > 0 && <span className="pp-split-mark" data-edge="start" data-testid="split-mark" title={splitText(project, clip, 'start', kind)} />}
      {offEnd < 0 && <span className="pp-split-mark" data-edge="end" data-testid="split-mark" title={splitText(project, clip, 'end', kind)} />}
      {envelope && (
        <EnvelopeLine
          clip={clip}
          env={envelope}
          width={width}
          zoom={zoom}
          fps={f}
          name={name}
          selected={selectedPoint}
          locked={locked}
          onPointDown={onPointDown}
          onPointKey={onPointKey}
          onPointFocus={onPointFocus}
          onPointMenu={(i, x, y) => onSectionMenu(i, true, x, y)}
        />
      )}
      {hiddenEnvelopes.length > 0 && width >= 30 && (
        <button
          type="button"
          className="pp-clip-envmark"
          tabIndex={-1}
          title={`This clip has a ${hiddenNames} envelope. Click to show it.`}
          data-testid="clip-envmark"
          data-kinds={hiddenEnvelopes.join(' ')}
          onPointerDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onShowEnvelope(hiddenEnvelopes[0]);
          }}
        >
          <Icon name="envelope" size={12} />
          <span className="pp-visually-hidden">Show the {hiddenNames} envelope on {name}</span>
        </button>
      )}
      {kind === 'audio' && !envelope && (
        <span
          className="pp-gain-line"
          data-testid="gain-line"
          data-changed={gain !== 0 ? 'true' : undefined}
          title="Drag up or down to change the clip's level"
          style={{ top: `${(levelY(gain, 1) * 100).toFixed(2)}%` }}
          onPointerDown={onGainDown}
        />
      )}
      {width >= 24 && !caption && (
        <>
          <span
            className="pp-fade-handle"
            data-end="in"
            data-testid="fade-in-handle"
            title="Drag to fade in"
            style={{ left: Math.min(Math.max(0, fadeInPx - 5), width - 10) }}
            onPointerDown={(e) => onFadeDown(e, 'in')}
          />
          <span
            className="pp-fade-handle"
            data-end="out"
            data-testid="fade-out-handle"
            title="Drag to fade out"
            style={{ left: Math.min(Math.max(0, width - fadeOutPx - 5), width - 10) }}
            onPointerDown={(e) => onFadeDown(e, 'out')}
          />
        </>
      )}
      {onPanCrop && width >= 70 && (
        <button
          type="button"
          className="pp-clip-crop"
          tabIndex={-1}
          title="Position and crop (Ctrl+Shift+C)"
          data-testid="clip-pancrop"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onPanCrop();
          }}
        >
          <Icon name="crop" size={14} />
          {/* Its name as text, not a label: the preview's "Position" slider is found by its label. */}
          <span className="pp-visually-hidden">Position and crop {name}</span>
        </button>
      )}
      {label && (
        <span className="pp-clip-value" data-testid="clip-value">
          {label}
        </span>
      )}
    </div>
  );
}

/**
 * An envelope on a clip (stop 2c): its line, and its points to drag or move with the keys. With no
 * points it's a dashed line at the default (0 dB, the centre, 100%); double-click the clip to add one.
 */
function EnvelopeLine({
  clip,
  env,
  width,
  zoom,
  fps,
  name,
  selected,
  locked,
  onPointDown,
  onPointKey,
  onPointFocus,
  onPointMenu,
}: {
  clip: Clip;
  env: EnvelopeKind;
  width: number;
  zoom: number;
  fps: number;
  name: string;
  selected: number | null;
  locked: boolean;
  onPointDown: (e: React.PointerEvent, index: number) => void;
  onPointKey: (e: React.KeyboardEvent, index: number) => void;
  onPointFocus: (index: number) => void;
  onPointMenu: (index: number, x: number, y: number) => void;
}) {
  const pts = clip.envelopes?.[env] ?? [];
  const len = clip.out - clip.in;
  const H = 100;
  const y = (v: number) => envelopeY(env, v) * H;
  const xy = (f: number, v: number) => `${(f * zoom).toFixed(1)},${y(v).toFixed(2)}`;
  // The line across the whole clip: level before the first point and after the last, and each
  // section drawn with its shape.
  const line: string[] = [];
  if (pts.length === 0) line.push(`0,${y(ENVELOPES[env].def)}`, `${width},${y(ENVELOPES[env].def)}`);
  else {
    line.push(`0,${y(pts[0].v)}`);
    pts.forEach((p, i) => {
      line.push(xy(p.f, p.v));
      const b = pts[i + 1];
      if (!b || !p.s) return;
      if (p.s === 'hold') line.push(xy(b.f, p.v));
      else for (let k = 1; k < 24; k++) line.push(xy(p.f + ((b.f - p.f) * k) / 24, p.v + (b.v - p.v) * sectionCurve(p.s, k / 24)));
    });
    line.push(`${width},${y(pts[pts.length - 1].v)}`);
  }
  const label = ENVELOPES[env].label;
  const shapeName = (i: number) => SECTION_SHAPES.find((x) => x.id === pointShape(pts, i))!.label;
  return (
    <span
      className="pp-env"
      data-testid="envelope"
      data-env={env}
      data-points={pts.map((p) => `${p.f}:${p.v}`).join(' ')}
      data-shapes={pts
        .slice(0, -1)
        .map((p) => p.s ?? 'straight')
        .join(' ')}
    >
      <svg className="pp-env-line" viewBox={`0 0 ${width} ${H}`} preserveAspectRatio="none" aria-hidden="true">
        <polyline points={line.join(' ')} data-empty={pts.length === 0 ? 'true' : undefined} />
      </svg>
      {pts.map((p, i) => (
        <span
          key={i}
          className="pp-env-point"
          role="slider"
          tabIndex={locked ? -1 : 0}
          aria-label={`${label} point ${i + 1} of ${pts.length} on ${name}, at ${timecode((clip.at + p.f) / fps, fps)}`}
          aria-valuetext={envelopeText(env, p.v)}
          aria-valuemin={ENVELOPES[env].min}
          aria-valuemax={ENVELOPES[env].max}
          aria-valuenow={p.v}
          data-testid="env-point"
          data-index={i}
          data-f={p.f}
          data-v={p.v}
          data-selected={selected === i ? 'true' : undefined}
          title={`${label} ${envelopeText(env, p.v)}.${i < pts.length - 1 ? ` The section after it is ${shapeName(i)}: C or right-click changes it.` : ''} Drag it; or Up and Down, Left and Right; Delete removes it.`}
          style={{ left: Math.min(Math.max(0, p.f * zoom), width) - 5, top: `calc(${envelopeY(env, p.v) * 100}% - 5px)` }}
          onPointerDown={(e) => !locked && onPointDown(e, i)}
          onKeyDown={(e) => !locked && onPointKey(e, i)}
          onFocus={() => onPointFocus(i)}
          onDoubleClick={(e) => e.stopPropagation()}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (!locked) onPointMenu(i, e.clientX, e.clientY);
          }}
        />
      ))}
      {len > 0 && pts.length === 0 && width > 240 && <span className="pp-env-hint pp-muted">{label}: double-click the line to add a point</span>}
    </span>
  );
}

/** The fades, drawn as their curves, with the faded part shaded. */
function FadeShade({ width, clip, zoom }: { width: number; clip: Clip; zoom: number }) {
  const h = 100;
  const pts = (frames: number, shape: FadeShape, rising: boolean) => {
    const w = frames * zoom;
    const out: string[] = [];
    for (let i = 0; i <= 24; i++) {
      const x = i / 24;
      const v = fadeCurve(shape, rising ? x : 1 - x);
      out.push(`${((rising ? 0 : width - w) + x * w).toFixed(1)},${((1 - v) * h).toFixed(1)}`);
    }
    return out;
  };
  return (
    <svg className="pp-fade-shade" viewBox={`0 0 ${width} ${h}`} preserveAspectRatio="none" aria-hidden="true">
      {clip.fadeIn && <polygon points={['0,0', ...pts(clip.fadeIn.frames, clip.fadeIn.shape, true)].join(' ')} />}
      {clip.fadeIn && <polyline points={pts(clip.fadeIn.frames, clip.fadeIn.shape, true).join(' ')} />}
      {clip.fadeOut && <polygon points={[...pts(clip.fadeOut.frames, clip.fadeOut.shape, false), `${width},0`].join(' ')} />}
      {clip.fadeOut && <polyline points={pts(clip.fadeOut.frames, clip.fadeOut.shape, false).join(' ')} />}
    </svg>
  );
}

/** The clip menu: fade shapes, removing fades, the clip's level, and Normalize. Works by keyboard. */
function ClipMenuPopup({
  project,
  clip,
  kind,
  x,
  y,
  onClose,
  onShape,
  onMatchFades,
  onRemoveFades,
  onResetLevel,
  onNormalize,
  onSpeech,
  onPanCrop,
  onCopyColour,
  onPasteColour,
  onClearEnvelope,
  showing,
  onShowEnvelope,
  section,
  onSectionShape,
  onRemovePoint,
}: {
  project: Project;
  clip: Clip;
  kind: Track['kind'];
  x: number;
  y: number;
  onClose: () => void;
  onShape: (which: FadeEnd, shape: FadeShape) => void;
  onMatchFades: () => void;
  onRemoveFades: () => void;
  onResetLevel: () => void;
  onNormalize: () => void;
  /** Make captions from a sound clip's speech (stop 3f), given the sound clip's id. */
  onSpeech?: (soundClipId: string) => void;
  onPanCrop?: () => void;
  onCopyColour: () => void;
  onPasteColour: () => void;
  onClearEnvelope: (env: EnvelopeKind) => void;
  /** The envelope showing on the clips, and showing one (or hiding it again). */
  showing: EnvelopeKind | null;
  onShowEnvelope: (env: EnvelopeKind) => void;
  /** Opened on an envelope's line or point: the section's shape instead of the clip's menu. */
  section?: { env: EnvelopeKind; index: number; point: boolean };
  onSectionShape: (shape: SectionShape) => void;
  onRemovePoint: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const hasSound = kind === 'audio' || (!!clip.linkedTo && !!findClip(project, clip.linkedTo));
  // The sound clip itself: this one, or the sound linked to this picture.
  const soundClip = kind === 'audio' ? clip.id : clip.linkedTo && findClip(project, clip.linkedTo)?.track.kind === 'audio' ? clip.linkedTo : null;
  // Kept inside the window: it opens upwards or leftwards when there's no room below or right.
  const [place, setPlace] = useState({ left: x, top: y });
  useLayoutEffect(() => {
    const r = ref.current!.getBoundingClientRect();
    setPlace({
      left: Math.max(8, Math.min(x, window.innerWidth - r.width - 8)),
      top: y + r.height + 8 > window.innerHeight ? Math.max(8, y - r.height) : y,
    });
  }, [x, y]);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('[role^="menuitem"]:not([disabled])')?.focus();
    const away = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    window.addEventListener('pointerdown', away, true);
    return () => window.removeEventListener('pointerdown', away, true);
  }, [onClose]);
  const act = (f: () => void) => () => {
    f();
    onClose();
  };
  const onKey = (e: React.KeyboardEvent) => {
    const items = [...(ref.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]:not([disabled])') ?? [])];
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus();
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      items[e.key === 'Home' ? 0 : items.length - 1]?.focus();
    }
    e.stopPropagation();
  };
  const shapes = (which: FadeEnd) => {
    const fade = which === 'in' ? clip.fadeIn : clip.fadeOut;
    return (
      <div role="group" aria-label={which === 'in' ? 'Fade in shape' : 'Fade out shape'}>
        <div className="pp-menu-heading">{which === 'in' ? 'Fade in shape' : 'Fade out shape'}</div>
        {FADE_SHAPES.map((s) => (
          <button
            key={s.id}
            type="button"
            role="menuitemradio"
            aria-checked={fade?.shape === s.id}
            disabled={!fade}
            className="pp-menu-item"
            data-testid={`fade-${which}-${s.id}`}
            onClick={act(() => onShape(which, s.id))}
          >
            {s.label}
          </button>
        ))}
      </div>
    );
  };
  if (section) {
    const pts = clip.envelopes?.[section.env] ?? [];
    const last = section.index >= pts.length - 1;
    const now = pointShape(pts, section.index);
    return (
      <div
        ref={ref}
        className="pp-menu"
        role="menu"
        aria-label={section.point ? 'Envelope point' : 'Envelope section'}
        data-testid="section-menu"
        style={place}
        onKeyDown={onKey}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div role="group" aria-label="Shape of this section">
          <div className="pp-menu-heading">Shape of this section{section.point ? ' (after this point)' : ''}</div>
          {last && <div className="pp-menu-note pp-muted">The last point has no section after it.</div>}
          {SECTION_SHAPES.map((s) => (
            <button
              key={s.id}
              type="button"
              role="menuitemradio"
              aria-checked={!last && now === s.id}
              disabled={last}
              className="pp-menu-item"
              data-testid={`section-${s.id}`}
              title={s.help}
              onClick={act(() => onSectionShape(s.id))}
            >
              {s.label} <span className="pp-menu-help">{s.help}</span>
            </button>
          ))}
        </div>
        {section.point && (
          <>
            <div className="pp-menu-sep" />
            <button type="button" role="menuitem" className="pp-menu-item" onClick={act(onRemovePoint)} data-testid="menu-remove-point">
              Remove this point (Delete)
            </button>
          </>
        )}
      </div>
    );
  }
  return (
    <div ref={ref} className="pp-menu" role="menu" aria-label="Clip" data-testid="clip-menu" style={place} onKeyDown={onKey} onPointerDown={(e) => e.stopPropagation()}>
      {shapes('in')}
      {shapes('out')}
      <div className="pp-menu-sep" />
      <button
        type="button"
        role="menuitem"
        className="pp-menu-item"
        disabled={!clip.linkedTo || !findClip(project, clip.linkedTo)}
        onClick={act(onMatchFades)}
        data-testid="menu-match-fades"
      >
        Match fades on {kind === 'video' ? 'the sound' : 'the picture'}
      </button>
      <div className="pp-menu-sep" />
      <div role="group" aria-label="Envelopes">
        <div className="pp-menu-heading">Envelopes</div>
        {envelopeKinds(kind).map((env) => {
          const n = clip.envelopes?.[env]?.length ?? 0;
          return (
            <button
              key={env}
              type="button"
              role="menuitemcheckbox"
              aria-checked={showing === env}
              className="pp-menu-item"
              onClick={act(() => onShowEnvelope(env))}
              data-testid={`menu-show-${env}`}
            >
              Show the {ENVELOPES[env].label.toLowerCase()} envelope{n ? ` (${n === 1 ? '1 point' : `${n} points`})` : ''}
            </button>
          );
        })}
        {envelopeKinds(kind)
          .filter((env) => clip.envelopes?.[env])
          .map((env) => (
            <button key={env} type="button" role="menuitem" className="pp-menu-item" onClick={act(() => onClearEnvelope(env))} data-testid={`menu-clear-${env}`}>
              Remove the {ENVELOPES[env].label.toLowerCase()} envelope
            </button>
          ))}
      </div>
      <div className="pp-menu-sep" />
      {kind === 'video' && onPanCrop && (
        <button type="button" role="menuitem" className="pp-menu-item" onClick={act(onPanCrop)} data-testid="menu-pancrop">
          Position and crop… (Ctrl+Shift+C)
        </button>
      )}
      {kind === 'video' && (
        <>
          <button type="button" role="menuitem" className="pp-menu-item" onClick={act(onCopyColour)} data-testid="menu-copy-colour">
            Copy colour (Ctrl+Alt+C)
          </button>
          <button type="button" role="menuitem" className="pp-menu-item" disabled={colourClipboard.get() === undefined} onClick={act(onPasteColour)} data-testid="menu-paste-colour">
            Paste colour (Ctrl+Alt+V)
          </button>
        </>
      )}
      <button type="button" role="menuitem" className="pp-menu-item" disabled={!clip.fadeIn && !clip.fadeOut} onClick={act(onRemoveFades)} data-testid="menu-remove-fades">
        Remove fades
      </button>
      <button type="button" role="menuitem" className="pp-menu-item" disabled={!hasSound} onClick={act(onNormalize)} data-testid="menu-normalize">
        Normalize (loudest point at {dbText(-1)})
      </button>
      <button type="button" role="menuitem" className="pp-menu-item" disabled={!hasSound} onClick={act(onResetLevel)} data-testid="menu-reset-level">
        Reset the level to 0 dB
      </button>
      {onSpeech && (
        <>
          <div className="pp-menu-sep" />
          <button type="button" role="menuitem" className="pp-menu-item" disabled={!soundClip} onClick={act(() => soundClip && onSpeech(soundClip))} data-testid="menu-speech-clip">
            Make captions from this clip's speech…
          </button>
        </>
      )}
    </div>
  );
}

/** A caption's menu (stop 3d): editing its text, adding the next one, splitting and deleting it. */
function CaptionMenuPopup({ x, y, onClose, onEdit, onAddAfter, onSplit, onDelete }: { x: number; y: number; onClose: () => void; onEdit: () => void; onAddAfter: () => void; onSplit: () => void; onDelete: () => void }) {
  const menu = usePopupMenu(x, y, onClose);
  const act = (f: () => void) => () => {
    f();
    onClose();
  };
  return (
    <div ref={menu.ref} className="pp-menu" role="menu" aria-label="Caption" data-testid="caption-menu" style={menu.style} onKeyDown={menu.onKeyDown} onPointerDown={(e) => e.stopPropagation()}>
      <button type="button" role="menuitem" className="pp-menu-item" onClick={act(onEdit)} data-testid="menu-edit-caption">
        Edit the text (F2)
      </button>
      <button type="button" role="menuitem" className="pp-menu-item" onClick={act(onAddAfter)} data-testid="menu-add-caption">
        Add a caption after it (Ctrl+Shift+K)
      </button>
      <div className="pp-menu-sep" />
      <button type="button" role="menuitem" className="pp-menu-item" onClick={act(onSplit)} data-testid="menu-split-caption">
        Split at the playhead (S)
      </button>
      <button type="button" role="menuitem" className="pp-menu-item" onClick={act(onDelete)} data-testid="menu-delete-caption">
        Delete (Delete)
      </button>
    </div>
  );
}

/**
 * A track's header: its name, and buttons for lock, show or hide (pictures) and mute and solo
 * (sound). Double-click the name, or press F2, to rename it; right-click, or the Menu key, for the
 * track menu; Alt+Up and Alt+Down move the track.
 */
function TrackHead({
  project,
  track,
  height,
  renaming,
  onRename,
  onStartRename,
  onToggle,
  onMenu,
}: {
  project: Project;
  track: Track;
  height: number;
  renaming: boolean;
  /** The new name, or null when renaming was cancelled. */
  onRename: (name: string | null) => void;
  onStartRename: () => void;
  onToggle: (what: 'lock' | 'hidden' | 'mute' | 'solo') => void;
  onMenu: (x: number, y: number) => void;
}) {
  const name = trackName(project, track);
  const video = track.kind === 'video';
  const captions = track.kind === 'caption';
  // Renaming ends once: Enter or leaving the box keeps the name, Escape doesn't (and the box
  // closing afterwards mustn't count as leaving it).
  const ended = useRef(false);
  useEffect(() => {
    if (renaming) ended.current = false;
  }, [renaming]);
  const finish = (value: string | null) => {
    if (ended.current) return;
    ended.current = true;
    onRename(value);
  };
  const toggle =(what: 'lock' | 'hidden' | 'mute' | 'solo', on: boolean, icon: IconName, label: string) => (
    <button
      type="button"
      className="pp-icon-button pp-small"
      aria-pressed={on}
      aria-label={`${label} ${name}`}
      title={`${label} (${name})`}
      data-testid={`track-${what}`}
      onClick={() => onToggle(what)}
    >
      <Icon name={icon} size={16} />
    </button>
  );
  return (
    <div
      className="pp-tl-head"
      role="group"
      tabIndex={0}
      aria-label={`${name}, ${kindWord(track.kind)} track${track.lock ? ', locked' : ''}${track.hidden ? ', hidden' : ''}${track.mute ? ', muted' : ''}${track.solo ? ', solo' : ''}`}
      data-testid="track-head"
      data-track-head={track.id}
      data-language={track.language ?? ''}
      data-kind={track.kind}
      data-locked={track.lock ? 'true' : undefined}
      style={{ height }}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) {
          e.preventDefault();
          const r = e.currentTarget.getBoundingClientRect();
          onMenu(r.left + 8, r.bottom);
        } else if (e.key === 'F2') {
          e.preventDefault();
          onStartRename();
        }
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        onMenu(e.clientX, e.clientY);
      }}
    >
      <div className="pp-tl-head-name">
        <Icon name={video ? 'video' : captions ? 'captions' : 'audio'} size={16} />
        {renaming ? (
          <input
            type="text"
            className="pp-tl-rename"
            aria-label={`New name for ${name}`}
            data-testid="track-rename"
            defaultValue={track.name ?? ''}
            placeholder={name}
            maxLength={TRACK_NAME_MAX}
            autoFocus
            onFocus={(e) => e.currentTarget.select()}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Enter') finish(e.currentTarget.value);
              else if (e.key === 'Escape') finish(null);
            }}
            onBlur={(e) => finish(e.currentTarget.value)}
          />
        ) : (
          <span className="pp-tl-head-label" data-testid="track-name" title={`${name}. Double-click to rename.`} onDoubleClick={onStartRename}>
            {name}
          </span>
        )}
      </div>
      <div className="pp-tl-head-buttons">
        {video || captions ? toggle('hidden', !!track.hidden, track.hidden ? 'eyeOff' : 'eye', track.hidden ? 'Show' : 'Hide') : toggle('mute', !!track.mute, 'muted', 'Mute')}
        {!video && !captions && toggle('solo', !!track.solo, 'solo', 'Solo')}
        {toggle('lock', !!track.lock, track.lock ? 'lock' : 'unlock', track.lock ? 'Unlock' : 'Lock')}
        <button
          type="button"
          className="pp-icon-button pp-small"
          aria-label={`Track menu for ${name}`}
          title="Rename, move, add or remove tracks"
          aria-haspopup="menu"
          data-testid="track-menu-button"
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            onMenu(r.left, r.bottom);
          }}
        >
          <Icon name="more" size={16} />
        </button>
      </div>
    </div>
  );
}

/** Keyboard and closing for a pop-up menu: arrows, Home, End, Escape, and a click elsewhere. */
function usePopupMenu(x: number, y: number, onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState({ left: x, top: y });
  useLayoutEffect(() => {
    const r = ref.current!.getBoundingClientRect();
    setPlace({
      left: Math.max(8, Math.min(x, window.innerWidth - r.width - 8)),
      top: y + r.height + 8 > window.innerHeight ? Math.max(8, y - r.height) : y,
    });
  }, [x, y]);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('[role^="menuitem"]:not([disabled])')?.focus();
    const away = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    window.addEventListener('pointerdown', away, true);
    return () => window.removeEventListener('pointerdown', away, true);
  }, [onClose]);
  const onKeyDown = (e: React.KeyboardEvent) => {
    const items = [...(ref.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]:not([disabled])') ?? [])];
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus();
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      items[e.key === 'Home' ? 0 : items.length - 1]?.focus();
    }
    e.stopPropagation();
  };
  return { ref, style: place, onKeyDown };
}

/** The track menu: rename, move up or down, add a track, remove this one. Without a track (the Add track button), only adding. */
function TrackMenuPopup({
  project,
  track,
  x,
  y,
  onClose,
  onAdd,
  onRename,
  onMove,
  onRemove,
  onLayer,
  onImportCaptions,
  onSpeech,
}: {
  project: Project;
  track: Track | null;
  x: number;
  y: number;
  onClose: () => void;
  onAdd: (kind: TrackKind) => void;
  onRename: (id: string) => void;
  onMove: (id: string, up: boolean) => void;
  onRemove: (id: string) => void;
  onLayer: (id: string) => void;
  onImportCaptions?: () => void;
  onSpeech?: () => void;
}) {
  const menu = usePopupMenu(x, y, onClose);
  const act = (f: () => void) => () => {
    f();
    onClose();
  };
  const full = (kind: TrackKind) => tracksOf(project, kind).length >= maxTracks(kind);
  const same = track ? tracksOf(project, track.kind) : [];
  const n = track ? trackNumber(project, track) : 0;
  // Picture tracks are shown with the top layer first, so "up" is a higher number for them.
  const canUp = track ? (track.kind === 'video' ? n < same.length : n > 1) : false;
  const canDown = track ? (track.kind === 'video' ? n > 1 : n < same.length) : false;
  return (
    <div
      ref={menu.ref}
      className="pp-menu"
      role="menu"
      aria-label={track ? trackName(project, track) : 'Add track'}
      data-testid="track-menu"
      style={menu.style}
      onKeyDown={menu.onKeyDown}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {track && (
        <>
          <button type="button" role="menuitem" className="pp-menu-item" onClick={act(() => onRename(track.id))} data-testid="menu-rename-track">
            Rename… (F2)
          </button>
          <button type="button" role="menuitem" className="pp-menu-item" disabled={!canUp} onClick={act(() => onMove(track.id, true))} data-testid="menu-track-up">
            Move up (Alt+Up arrow)
          </button>
          <button type="button" role="menuitem" className="pp-menu-item" disabled={!canDown} onClick={act(() => onMove(track.id, false))} data-testid="menu-track-down">
            Move down (Alt+Down arrow)
          </button>
          {track.kind === 'video' && (
            <button type="button" role="menuitem" className="pp-menu-item" onClick={act(() => onLayer(track.id))} data-testid="menu-track-layer">
              Opacity and blend mode…
            </button>
          )}
          {track.kind === 'caption' && (
            <button type="button" role="menuitem" className="pp-menu-item" onClick={act(() => onLayer(track.id))} data-testid="menu-caption-style">
              Caption style and language…
            </button>
          )}
          <div className="pp-menu-sep" />
        </>
      )}
      <button type="button" role="menuitem" className="pp-menu-item" disabled={full('video')} onClick={act(() => onAdd('video'))} data-testid="menu-add-video-track">
        Add a video track
      </button>
      <button type="button" role="menuitem" className="pp-menu-item" disabled={full('audio')} onClick={act(() => onAdd('audio'))} data-testid="menu-add-sound-track">
        Add a sound track
      </button>
      <button type="button" role="menuitem" className="pp-menu-item" disabled={full('caption')} onClick={act(() => onAdd('caption'))} data-testid="menu-add-caption-track">
        Add a caption track
      </button>
      {onImportCaptions && (
        <button type="button" role="menuitem" className="pp-menu-item" disabled={full('caption')} onClick={act(onImportCaptions)} data-testid="menu-import-captions">
          Import captions… (Ctrl+Shift+I)
        </button>
      )}
      {onSpeech && (
        <button type="button" role="menuitem" className="pp-menu-item" disabled={full('caption') || !project.tracks.some((t) => t.kind === 'audio' && t.clips.length)} onClick={act(onSpeech)} data-testid="menu-speech">
          Make captions from speech…
        </button>
      )}
      {track && (
        <>
          <div className="pp-menu-sep" />
          <button type="button" role="menuitem" className="pp-menu-item" disabled={same.length <= minTracks(track.kind)} onClick={act(() => onRemove(track.id))} data-testid="menu-remove-track">
            Remove {trackName(project, track)}
            {track.clips.length ? ` and its ${track.clips.length === 1 ? 'clip' : `${track.clips.length} clips`}` : ''}
          </button>
        </>
      )}
    </div>
  );
}

/**
 * A crossfade on a track (stop 2d): the overlap of two clips, drawn over them with a cross from
 * corner to corner (one clip going, the other coming). Tab reaches it; Left and Right change its
 * length, Delete removes it, and the Menu key or a right-click opens its menu. Dragging either end
 * makes it longer or shorter.
 */
/** Where a dropped LUT goes (stop 3b): a picture clip, or a whole video track. */
export interface LutTarget {
  trackId: string;
  /** Missing: all of the track. */
  clipId?: string;
}

/** The outline round the clip, or along the whole track, a LUT dropped here goes on. */
function LutDropMark({ project, target, zoom }: { project: Project; target: LutTarget; zoom: number }) {
  const clip = target.clipId ? findClip(project, target.clipId)?.clip : undefined;
  return (
    <div
      className="pp-lut-drop"
      data-testid="lut-drop"
      data-clip={clip?.id ?? ''}
      style={clip ? { left: clip.at * zoom, width: Math.max(2, (clip.out - clip.in) * zoom) } : { left: 0, right: 0 }}
    />
  );
}

function CrossfadeBox({
  x,
  kind,
  zoom,
  label,
  length,
  locked,
  dragging,
  onPointerDown,
  onKeyDown,
  onMenu,
}: {
  x: Crossfade;
  kind: TrackKind;
  zoom: number;
  label: string;
  length: string;
  locked: boolean;
  dragging: boolean;
  onPointerDown: (e: React.PointerEvent) => void;
  onKeyDown: (e: React.KeyboardEvent) => void;
  onMenu: (x: number, y: number) => void;
}) {
  const width = Math.max(4, x.frames * zoom);
  return (
    <div
      className="pp-xfade"
      data-kind={kind}
      data-testid="crossfade"
      data-later={x.later.id}
      data-earlier={x.earlier.id}
      data-start={x.start}
      data-frames={x.frames}
      data-transition={kind === 'video' ? (x.later.transition?.kind ?? 'dissolve') : undefined}
      data-dir={kind === 'video' ? (x.later.transition?.dir ?? 'left') : undefined}
      data-curve={kind === 'audio' ? (x.later.transition?.curve ?? 'equal') : undefined}
      data-dragging={dragging ? 'true' : undefined}
      tabIndex={locked ? -1 : 0}
      role="button"
      aria-label={`Crossfade: ${label}, ${length}. Left and Right arrows change its length; Delete removes it; the Menu key for more.`}
      title={`${label}, ${length}. Drag either end to change its length. Right-click for the transition.`}
      style={{ left: x.start * zoom, width }}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onMenu(e.clientX, e.clientY);
      }}
    >
      <svg className="pp-xfade-cross" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 0 L100 100 M0 100 L100 0" vectorEffect="non-scaling-stroke" />
      </svg>
      {width > 90 && <span className="pp-xfade-label">{label}</span>}
    </div>
  );
}

/** A crossfade's menu: the transition and its direction (pictures) or the shape (sound), its length, and removing it. */
function CrossfadeMenuPopup({
  clip,
  kind,
  x,
  y,
  frames,
  fps,
  onClose,
  onChange,
  onLength,
  onRemove,
}: {
  clip: Clip;
  kind: TrackKind;
  x: number;
  y: number;
  frames: number;
  fps: number;
  onClose: () => void;
  onChange: (change: { kind?: TransitionKind; dir?: Direction; curve?: SoundCurve }) => void;
  onLength: (frames: number) => void;
  onRemove: () => void;
}) {
  const menu = usePopupMenu(x, y, onClose);
  const act = (f: () => void) => () => {
    f();
    onClose();
  };
  const now = transitionOf(clip);
  const second = Math.round(fps);
  return (
    <div
      ref={menu.ref}
      className="pp-menu"
      role="menu"
      aria-label="Crossfade"
      data-testid="crossfade-menu"
      style={menu.style}
      onKeyDown={menu.onKeyDown}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {kind === 'video' ? (
        <>
          <div role="group" aria-label="Transition">
            <div className="pp-menu-heading">Transition</div>
            {TRANSITIONS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="menuitemradio"
                aria-checked={now.kind === t.id}
                className="pp-menu-item"
                data-testid={`xfade-${t.id}`}
                title={t.help}
                onClick={act(() => onChange({ kind: t.id }))}
              >
                {t.label} <span className="pp-menu-help">{t.help}</span>
              </button>
            ))}
          </div>
          {hasDirection(now.kind) && (
            <div role="group" aria-label="Which way">
              <div className="pp-menu-heading">Which way</div>
              {DIRECTIONS.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={now.dir === d.id}
                  className="pp-menu-item"
                  data-testid={`xfade-dir-${d.id}`}
                  onClick={act(() => onChange({ dir: d.id }))}
                >
                  {d.label}
                </button>
              ))}
            </div>
          )}
        </>
      ) : (
        <div role="group" aria-label="Sound crossfade">
          <div className="pp-menu-heading">Sound crossfade</div>
          {SOUND_CURVES.map((s) => (
            <button
              key={s.id}
              type="button"
              role="menuitemradio"
              aria-checked={now.curve === s.id}
              className="pp-menu-item"
              data-testid={`xfade-curve-${s.id}`}
              title={s.help}
              onClick={act(() => onChange({ curve: s.id }))}
            >
              {s.label} <span className="pp-menu-help">{s.help}</span>
            </button>
          ))}
        </div>
      )}
      <div className="pp-menu-sep" />
      <div role="group" aria-label="Length">
        <div className="pp-menu-heading">Length: {lengthText(frames, fps)}</div>
        {[
          { label: 'Half a second', n: Math.max(1, Math.round(fps / 2)) },
          { label: 'One second', n: second },
          { label: 'Two seconds', n: second * 2 },
        ].map((l) => (
          <button key={l.label} type="button" role="menuitemradio" aria-checked={frames === l.n} className="pp-menu-item" data-testid={`xfade-length-${l.n}`} onClick={act(() => onLength(l.n))}>
            {l.label}
          </button>
        ))}
      </div>
      <div className="pp-menu-sep" />
      <button type="button" role="menuitem" className="pp-menu-item" data-testid="xfade-remove" onClick={act(onRemove)}>
        Remove the crossfade (Delete)
      </button>
    </div>
  );
}

/** The part of a file's waveform a sound clip uses. */
function ClipWave({ peaks, from, to, width }: { peaks: Uint8Array; from: number; to: number; width: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const w = Math.min(4000, Math.max(1, Math.round(width)));
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const g = c.getContext('2d')!;
    g.clearRect(0, 0, c.width, c.height);
    g.fillStyle = getComputedStyle(c).color;
    const n = peaks.length;
    for (let x = 0; x < c.width; x++) {
      const v = peaks[Math.min(n - 1, Math.floor((from + (x / c.width) * (to - from)) * n))] / 255;
      const h = Math.max(1, v * c.height * 0.9);
      g.fillRect(x, (c.height - h) / 2, 1, h);
    }
  }, [peaks, from, to, w]);
  return <canvas ref={ref} className="pp-clip-wave" width={w} height={40} />;
}

/** "1 second 12 frames", "12 frames". */
function lengthText(frames: number, fps: number): string {
  const per = Math.max(1, Math.round(fps));
  const s = Math.floor(frames / per);
  const fr = frames % per;
  const sec = s === 1 ? '1 second' : `${s} seconds`;
  const frs = fr === 1 ? '1 frame' : `${fr} frames`;
  return s && fr ? `${sec} ${frs}` : s ? sec : frs;
}

/**
 * How a linked clip's edge sits against its partner's, from the sound's side: "Sound starts
 * 12 frames before the picture", "Sound runs on 1 second after the picture".
 */
function splitText(project: Project, clip: Clip, edge: Edge, kind: Track['kind']): string {
  const off = edgeOffset(project, clip, edge);
  // From the sound's side: + means the sound reaches further out than the picture.
  const sound = kind === 'audio' ? (edge === 'start' ? off : -off) : edge === 'start' ? -off : off;
  const fps = projectFps(project);
  if (!clip.linkedTo || off === 0) return edge === 'start' ? 'Sound and picture start together' : 'Sound and picture end together';
  const n = lengthText(Math.abs(off), fps);
  if (edge === 'start') return sound > 0 ? `Sound starts ${n} before the picture` : `Sound starts ${n} after the picture`;
  return sound > 0 ? `Sound runs on ${n} after the picture` : `Sound ends ${n} before the picture`;
}
