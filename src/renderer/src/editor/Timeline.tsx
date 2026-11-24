import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { fileName, timecode } from '../../../shared/media';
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
  rippleDelete,
  rollEdit,
  rollRange,
  splitClips,
  timelineEnd,
  trimClip,
  trimRange,
  touchingClip,
  unlinkClips,
  withLinked,
  type Clip,
  type Edge,
  type Track,
} from '../../../shared/timeline';
import {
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
import type { Update } from '../App';
import { Icon } from '../components/Icon';
import { measurePeak } from '../media/measure';
import { rulerLabel, rulerSteps } from '../../../shared/ruler';
import { carriesFiles, carriesMedia, dragging, droppedMedia, droppedPaths } from './drag';
import type { MediaView } from './useProjectMedia';

// The timeline (Conduit): one video track and one audio track. Everything is done by dragging,
// and everything has a keyboard way too (see Keyboard shortcuts).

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
  | { kind: 'move'; ids: Set<string>; startX: number; delta: number; result: Project; landed: number; snap: number | null; active: boolean; clicked: string; additive: boolean }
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
  | { kind: 'fade'; id: string; end: FadeEnd; startX: number; from: number; frames: number; result: Project; both: boolean };

type TrimMode = 'both' | 'only' | 'roll';

/** The clip menu (right-click, or the Menu key on a clip). */
interface ClipMenu {
  id: string;
  x: number;
  y: number;
}

interface DropMark {
  frame: number;
  length: number | null;
  snap: number | null;
}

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
  onMessage,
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
  onDropPaths: (paths: string[], frame: number) => void;
  onMessage: (text: string) => void;
  /** True when the timeline has been made taller: the tracks grow to fill it. */
  grow?: boolean;
}) {
  const [zoom, setZoom] = useState(DEFAULT_ZOOM);
  const [snapping, setSnapping] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [drag, setDrag] = useState<Drag | null>(null);
  const [drop, setDrop] = useState<DropMark | null>(null);
  const [menu, setMenu] = useState<ClipMenu | null>(null);
  const [view, setView] = useState({ left: 0, width: 800, height: 0 });
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const dragRef = useRef<Drag | null>(null);
  dragRef.current = drag;
  const menuRef = useRef<ClipMenu | null>(null);
  menuRef.current = menu;
  const projectRef = useRef(project);
  projectRef.current = project;
  const visibleRef = useRef(visible);
  visibleRef.current = visible;

  const f = projectFps(project);
  const end = timelineEnd(project);
  // A taller timeline makes the tracks taller, up to twice their size (docs/Plan_TimelineLayout.md).
  // Only when it has a set height: at its usual height, the tracks decide the timeline's height.
  const sizes = trackSizes(grow ? view.height : 0);
  const trackSpan = (t: Track) => spanOf(t, sizes);
  const playhead = controls.frame;

  // Clips taken off the timeline (by undo, say) drop out of the selection.
  const live = useMemo(() => new Set([...selected].filter((id) => findClip(project, id))), [selected, project]);
  const shownSelection = useMemo(() => withLinked(project, live), [project, live]);

  // ---- geometry ----

  const frameAt = useCallback(
    (clientX: number) => {
      const r = content.current!.getBoundingClientRect();
      return Math.max(0, (clientX - r.left) / zoom);
    },
    [zoom],
  );

  useLayoutEffect(() => {
    const el = scroller.current!;
    const measure = () => setView({ left: el.scrollLeft, width: el.clientWidth, height: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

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
    const r = insertMedia(project, [selectedMediaId], playhead);
    edit(() => r.project);
    setSelected(new Set(r.clipIds));
  }, [selectedMediaId, project, playhead, edit, onMessage]);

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
      const usable = targets.filter((c) => views[c.media]?.state === 'ready');
      if (usable.length < targets.length) return onMessage("A clip's file is offline, so it can't be measured.");
      onMessage('Measuring the loudest point…');
      const levels = new Map<string, number>();
      let silent = 0;
      for (const c of usable) {
        const m = project.media.find((x) => x.id === c.media)!;
        const peak = await measurePeak(m.path, c.in / f, c.out / f).catch(() => null);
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
    if (k === 'Insert' && plain) insertSelectedMedia();
    else if ((k === 's' || k === 'S') && plain && !e.shiftKey) split();
    else if (k === 'Delete' && plain) remove(e.shiftKey);
    else if (e.code === 'BracketLeft' && e.shiftKey && !e.ctrlKey) fadeToPlayhead('in', e.altKey);
    else if (e.code === 'BracketRight' && e.shiftKey && !e.ctrlKey) fadeToPlayhead('out', e.altKey);
    else if (e.code === 'BracketLeft' && !e.shiftKey && !e.ctrlKey && !e.metaKey) trimToPlayhead('start', e.altKey);
    else if (e.code === 'BracketRight' && !e.shiftKey && !e.ctrlKey && !e.metaKey) trimToPlayhead('end', e.altKey);
    else if (e.ctrlKey && !e.altKey && (k === 'ArrowUp' || k === 'ArrowDown')) nudgeLevel(k === 'ArrowUp' ? 1 : -1);
    else if (e.altKey && !e.ctrlKey && (k === 'ArrowLeft' || k === 'ArrowRight')) nudge((k === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 10 : 1));
    else if (e.ctrlKey && !e.altKey && (k === 'a' || k === 'A')) {
      onActivate();
      setSelected(new Set(allClips(projectRef.current).map((c) => c.id)));
    } else if (k === 'Escape' && plain) setSelected(new Set());
    else if (e.ctrlKey && !e.altKey && (k === 'l' || k === 'L')) toggleLink();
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
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const fromLeft = e.clientX - box.left;
    const fromRight = box.right - e.clientX;
    const edgeZone = Math.min(EDGE_PX, box.width / 3);
    content.current!.setPointerCapture(e.pointerId);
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
    setDrag({ kind: 'move', ids, startX: e.clientX, delta: 0, result: project, landed: c.at, snap: null, active: false, clicked: c.id, additive });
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
    content.current!.setPointerCapture(e.pointerId);
    const { x, y } = contentPoint(e);
    if (y < RULER_H) {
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
      if (!d.active && Math.abs(px) < 4) return;
      const moving = withLinked(project, d.ids);
      const clips = allClips(project).filter((c) => moving.has(c.id));
      const start = Math.min(...clips.map((c) => c.at));
      const stop = Math.max(...clips.map(clipEnd));
      let delta = Math.round(px / zoom);
      const s = snapTo([start + delta, stop + delta], moving);
      if (s) delta += s[1];
      delta = Math.max(-start, delta);
      const r = moveClips(project, moving, delta);
      setDrag({ ...d, active: true, delta, result: r.project, landed: r.at, snap: s ? s[0] : null });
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
      if (d.active && d.result !== project) edit(() => d.result);
      else if (!d.active && !d.additive) setSelected(new Set([d.clicked]));
    } else if (d.kind === 'trim') {
      controls.endPreview();
      if (d.result !== project) edit(() => d.result);
    } else if (d.kind === 'gain' || d.kind === 'fade') {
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
      for (const t of project.tracks) {
        const [top, bottom] = trackSpan(t);
        if (bottom < y0 || top > y1) continue;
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

  const onDragOver = (e: React.DragEvent) => {
    if (!carriesMedia(e) && !carriesFiles(e)) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'copy';
    const ids = draggedMedia();
    const length = ids ? placementLength(project, ids) : null;
    let frame = Math.round(frameAt(e.clientX));
    const s = snapTo(length ? [frame, frame + length] : [frame], new Set());
    if (s) frame += s[1];
    const at = ids ? insertMedia(project, ids, frame).at : landingFrame(project, frame);
    setDrop({ frame: at, length, snap: s ? s[0] : null });
  };

  const onDrop = (e: React.DragEvent) => {
    if (!carriesMedia(e) && !carriesFiles(e)) return;
    e.preventDefault();
    e.stopPropagation();
    const at = drop?.frame ?? landingFrame(project, Math.round(frameAt(e.clientX)));
    setDrop(null);
    onActivate();
    // Keys go to the timeline after a drop, not to the list the files came from.
    (document.activeElement as HTMLElement | null)?.blur();
    if (carriesMedia(e)) {
      const ids = droppedMedia(e).filter((id) => project.media.some((m) => m.id === id));
      if (!ids.length) return;
      const r = insertMedia(project, ids, at);
      edit(() => r.project);
      setSelected(new Set(r.clipIds));
      controls.seek(r.at);
      return;
    }
    const paths = droppedPaths(e);
    if (paths.some((p) => /\.pphant$/i.test(p))) onMessage("Projects can't be added to the timeline.");
    const media = paths.filter((p) => !/\.pphant$/i.test(p));
    if (media.length) onDropPaths(media, at);
  };

  // ---- drawing ----

  const totalWidth = Math.max(view.width, (Math.max(end, drop ? drop.frame + (drop.length ?? 0) : 0) + f * 30) * zoom);
  const moveDrag = drag?.kind === 'move' && drag.active ? drag : null;
  const trimDrag = drag?.kind === 'trim' ? drag : null;
  const levelDrag = drag?.kind === 'gain' || drag?.kind === 'fade' ? drag : null;
  const shown = moveDrag ? moveDrag.result : trimDrag ? trimDrag.result : levelDrag ? levelDrag.result : project;
  const movingIds = moveDrag ? withLinked(project, moveDrag.ids) : null;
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
        <div className="pp-tl-heads" aria-hidden="true">
          <div style={{ height: RULER_H }} />
          <div className="pp-tl-head" style={{ height: sizes.video }}>
            <Icon name="video" size={18} />
            Video
          </div>
          <div className="pp-tl-head" style={{ height: sizes.audio }}>
            <Icon name="audio" size={18} />
            Sound
          </div>
        </div>
        <div
          className="pp-tl-scroll"
          ref={scroller}
          onScroll={(e) => setView({ left: e.currentTarget.scrollLeft, width: e.currentTarget.clientWidth, height: e.currentTarget.clientHeight })}
          onWheel={(e) => {
            if (e.ctrlKey) {
              e.preventDefault();
              zoomTo(zoom * (e.deltaY < 0 ? 1.25 : 0.8), frameAt(e.clientX));
            } else if (!e.shiftKey && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
              e.currentTarget.scrollLeft += e.deltaY;
            }
          }}
        >
          <div
            className="pp-tl-content"
            ref={content}
            style={{ width: totalWidth, height: RULER_H + sizes.video + sizes.audio }}
            data-testid="timeline"
            data-zoom={zoom}
            data-snapping={snapping ? 'true' : 'false'}
            onPointerDown={onBackgroundDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
            onDragOver={onDragOver}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDrop(null);
            }}
            onDrop={onDrop}
          >
            <Ruler fps={f} zoom={zoom} left={view.left} width={view.width} />
            {project.tracks.map((t) => {
              const [top, bottom] = trackSpan(t);
              const clips = (shown.tracks.find((x) => x.id === t.id)?.clips ?? []).filter((c) => !movingIds?.has(c.id));
              return (
                <div key={t.id} className="pp-tl-track" data-kind={t.kind} data-testid={`track-${t.kind}`} style={{ top, height: bottom - top }}>
                  {clips.map((c) => (
                    <ClipBox
                      key={c.id}
                      clip={c}
                      kind={t.kind}
                      project={shown}
                      view={views[c.media]}
                      zoom={zoom}
                      selected={shownSelection.has(c.id)}
                      onPointerDown={(e) => onClipDown(e, c)}
                      onGainDown={(e) => onGainDown(e, c)}
                      onFadeDown={(e, which) => onFadeDown(e, c, which)}
                      dragLabel={
                        levelDrag?.id === c.id || (levelDrag?.kind === 'fade' && levelDrag.both && findClip(project, levelDrag.id)?.clip.linkedTo === c.id)
                          ? levelDrag
                          : trimDrag && trimDrag.mode !== 'both' && trimDrag.id === c.id
                            ? trimDrag
                            : null
                      }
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
                  {moveDrag &&
                    moveDrag.result.tracks
                      .find((x) => x.id === t.id)!
                      .clips.filter((c) => movingIds!.has(c.id))
                      .map((c) => {
                        const was = findClip(project, c.id)!.clip;
                        const px = moveDrag.delta * zoom;
                        return (
                          <div key={c.id}>
                            <div className="pp-clip pp-clip-floating" data-kind={t.kind} style={{ left: was.at * zoom + px, width: Math.max(2, (c.out - c.in) * zoom) }}>
                              <span className="pp-clip-name">{fileName(project.media.find((m) => m.id === c.media)?.path ?? '')}</span>
                            </div>
                            <div className="pp-clip-ghost" data-testid="landing-outline" style={{ left: c.at * zoom, width: Math.max(2, (c.out - c.in) * zoom) }} />
                          </div>
                        );
                      })}
                  {drop && (t.kind === 'video' || drop.length !== null) && (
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
            {menu && findClip(project, menu.id) && (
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
              />
            )}
            {end === 0 && !drop && (
              <p className="pp-tl-empty pp-muted" style={{ left: view.left + 16 }}>
                Drag clips here from Project media, the Explorer tab or File Explorer. Or select a file in Project media and press Insert.
              </p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

const RULER_H = 34;
const VIDEO_H = 64;
const AUDIO_H = 52;
const MAX_TRACK_SCALE = 2;
/** The ruler and the tracks at their usual size, in pixels. */
export const TIMELINE_BASE_HEIGHT = RULER_H + VIDEO_H + AUDIO_H;

/** Track heights for a scroll area `height` pixels tall: their usual size, up to twice that. */
function trackSizes(height: number): { video: number; audio: number; scale: number } {
  const room = (height - RULER_H) / (VIDEO_H + AUDIO_H);
  const scale = Math.min(MAX_TRACK_SCALE, Math.max(1, Number.isFinite(room) ? room : 1));
  return { video: Math.floor(VIDEO_H * scale), audio: Math.floor(AUDIO_H * scale), scale };
}

/**
 * Where a sound clip's level line is, from its top: +12 dB at the top, 0 dB a quarter of the way
 * down, silent at the bottom.
 */
function levelY(db: number, height: number): number {
  const frac = db >= 0 ? 0.25 * (1 - db / MAX_DB) : db <= SILENT_DB ? 1 : 0.25 + 0.75 * (db / SILENT_DB);
  return frac * height;
}

/** The level for a point on the line; it catches at 0 dB, so going back there is easy. */
function gainFromY(y: number, height: number): number {
  const frac = Math.min(1, Math.max(0, y / height));
  const db = frac <= 0.25 ? MAX_DB * (1 - frac / 0.25) : SILENT_DB * ((frac - 0.25) / 0.75);
  const v = Math.round(db * 10) / 10;
  return Math.abs(v) < 0.4 ? 0 : v;
}

function spanOf(t: Track, sizes: { video: number; audio: number }): [number, number] {
  return t.kind === 'video' ? [RULER_H, RULER_H + sizes.video] : [RULER_H + sizes.video, RULER_H + sizes.video + sizes.audio];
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
}) {
  const m = project.media.find((x) => x.id === clip.media);
  const name = m ? fileName(m.path) : 'Missing';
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
    dragLabel?.kind === 'gain'
      ? dbText(dragLabel.db)
      : dragLabel?.kind === 'fade'
        ? `Fade ${dragLabel.end} ${(dragLabel.frames / f).toFixed(2)} s (${dragLabel.frames} frames)`
        : dragLabel?.kind === 'trim'
          ? splitText(project, clip, dragLabel.edge, kind)
          : null;
  // Where this clip reaches past its partner (a J-cut or L-cut), a small mark at that edge.
  const offStart = edgeOffset(project, clip, 'start');
  const offEnd = edgeOffset(project, clip, 'end');
  return (
    <div
      className="pp-clip"
      role="button"
      tabIndex={0}
      data-kind={kind}
      data-testid="clip"
      data-id={clip.id}
      data-media={clip.media}
      data-name={name}
      data-at={clip.at}
      data-in={clip.in}
      data-out={clip.out}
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
      aria-pressed={selected}
      aria-label={`${name}, ${kind === 'video' ? 'picture' : 'sound'}, from ${timecode(clip.at / f, f)} to ${timecode(clipEnd(clip) / f, f)}${kind === 'audio' && gain !== 0 ? `, level ${dbText(gain)}` : ''}${fadeWords ? `, ${fadeWords}` : ''}${clip.linkedTo ? ', linked' : ''}${offline ? ', offline' : ''}`}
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
        onMenu(e.clientX, e.clientY);
      }}
    >
      {kind === 'video' && view?.thumb && width > 60 && <img className="pp-clip-thumb" src={view.thumb} alt="" draggable={false} />}
      {kind === 'audio' && view?.wave && m && <ClipWave peaks={view.wave} from={clip.in / mediaFrames(project, m)} to={clip.out / mediaFrames(project, m)} width={width} />}
      <span className="pp-clip-name">
        {offline ? 'Offline: ' : ''}
        {name}
      </span>
      {clip.linkedTo && width > 40 && <Icon name="link" size={14} />}
      {(clip.fadeIn || clip.fadeOut) && <FadeShade width={width} clip={clip} zoom={zoom} />}
      {offStart > 0 && <span className="pp-split-mark" data-edge="start" data-testid="split-mark" title={splitText(project, clip, 'start', kind)} />}
      {offEnd < 0 && <span className="pp-split-mark" data-edge="end" data-testid="split-mark" title={splitText(project, clip, 'end', kind)} />}
      {kind === 'audio' && (
        <span
          className="pp-gain-line"
          data-testid="gain-line"
          data-changed={gain !== 0 ? 'true' : undefined}
          title="Drag up or down to change the clip's level"
          style={{ top: `${(levelY(gain, 1) * 100).toFixed(2)}%` }}
          onPointerDown={onGainDown}
        />
      )}
      {width >= 24 && (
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
      {label && (
        <span className="pp-clip-value" data-testid="clip-value">
          {label}
        </span>
      )}
    </div>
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
}) {
  const ref = useRef<HTMLDivElement>(null);
  const hasSound = kind === 'audio' || (!!clip.linkedTo && !!findClip(project, clip.linkedTo));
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
      <button type="button" role="menuitem" className="pp-menu-item" disabled={!clip.fadeIn && !clip.fadeOut} onClick={act(onRemoveFades)} data-testid="menu-remove-fades">
        Remove fades
      </button>
      <button type="button" role="menuitem" className="pp-menu-item" disabled={!hasSound} onClick={act(onNormalize)} data-testid="menu-normalize">
        Normalize (loudest point at {dbText(-1)})
      </button>
      <button type="button" role="menuitem" className="pp-menu-item" disabled={!hasSound} onClick={act(onResetLevel)} data-testid="menu-reset-level">
        Reset the level to 0 dB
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
