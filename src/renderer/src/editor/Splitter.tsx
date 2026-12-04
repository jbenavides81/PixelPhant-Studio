import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { isSmallWindow, SMALL_ROOM_ABOVE_PX } from '../smallWindow';
import { TIMELINE_BASE_HEIGHT, TIMELINE_SMALLEST_HEIGHT, USUAL_ROOM_ABOVE_REM } from './Timeline';

// The bar between the preview and the timeline (docs/Plan_TimelineLayout.md, part B). Dragging it
// sets the timeline's height; the height is an app setting, so it's the same in every project.

const KEY_STEP = 20;
const PAGE_STEP = 100;

/** The least room the media, the preview and their controls keep above the timeline, in rem. */
const TOP_MIN_REM = 14;

interface Limits {
  /**
   * The timeline's usual height: its buttons, the ruler and room for two video and two sound tracks
   * at their usual size, or as much as the window has room for (at least one of each).
   */
  min: number;
  max: number;
}

/**
 * The timeline's height for the editor's layout (null: its usual height), and the bar that sets
 * it. `editor` is the editor's element; the bar finds the timeline and the header inside it.
 */
export function useTimelineHeight(editor: RefObject<HTMLElement | null>, saved: number, onCommit: (height: number) => void) {
  const [draft, setDraft] = useState<number | null>(null);
  const [limits, setLimits] = useState<Limits | null>(null);
  const drag = useRef<{ y: number; from: number } | null>(null);

  const measure = useCallback((): Limits | null => {
    const el = editor.current;
    const area = el?.querySelector<HTMLElement>('[data-testid="timeline-area"]');
    const scroll = el?.querySelector<HTMLElement>('.pp-tl-scroll');
    const head = el?.querySelector<HTMLElement>('.pp-editor-head');
    if (!el || !area || !scroll || !head) return null;
    // Everything around the tracks: the buttons, borders and the scrollbar.
    const chrome = area.offsetHeight - scroll.clientHeight;
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    // In a small window, at least about 300 pixels, so the panels above keep room for their lists.
    const above = isSmallWindow() ? Math.max(TOP_MIN_REM * rem, SMALL_ROOM_ABOVE_PX) : TOP_MIN_REM * rem;
    const max = Math.max(chrome + TIMELINE_SMALLEST_HEIGHT, el.clientHeight - head.offsetHeight - above);
    // The usual height, as the timeline works it out: two tracks of each kind where the window has room.
    const usual = Math.min(TIMELINE_BASE_HEIGHT, Math.max(TIMELINE_SMALLEST_HEIGHT, window.innerHeight - USUAL_ROOM_ABOVE_REM * rem));
    const min = Math.min(chrome + usual, max);
    return { min: Math.round(min), max: Math.floor(max) };
  }, [editor]);

  useLayoutEffect(() => {
    const el = editor.current;
    if (!el) return;
    const update = () => {
      const l = measure();
      if (l) setLimits((old) => (old && old.min === l.min && old.max === l.max ? old : l));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    const area = el.querySelector('[data-testid="timeline-area"]');
    if (area) ro.observe(area);
    return () => ro.disconnect();
  }, [editor, measure]);

  const clamp = (h: number, l: Limits) => Math.min(l.max, Math.max(l.min, h));
  // While a drag is on, or a new height is on its way to the settings, `draft` wins (0: usual).
  const wanted = draft !== null ? (draft > 0 ? draft : null) : saved > 0 ? saved : null;
  /** The last height sent to the settings that hasn't come back as `saved` yet. */
  const pending = useRef<number | null>(null);
  /** The height asked for last (0: usual), read by the keys before the screen catches up. */
  const asked = useRef<number | null>(null);
  useEffect(() => {
    if (saved === pending.current) pending.current = null;
    if (!drag.current && pending.current === null) setDraft(null);
  }, [saved]);
  const height = wanted === null || !limits ? (wanted ?? null) : clamp(wanted, limits);

  /**
   * Saves a height; the usual height (or less) is saved as 0, "its usual height". It's compared
   * with the height still on its way to the settings, if any: Home straight after End must
   * still count, even before End's height is saved.
   */
  const commit = useCallback(
    (h: number) => {
      const l = measure();
      const v = !l || h <= l.min + 2 ? 0 : Math.round(clamp(h, l));
      asked.current = v;
      if (v !== (pending.current ?? saved)) {
        pending.current = v;
        setDraft(v);
        onCommit(v);
      } else setDraft(v === saved ? null : v);
    },
    [measure, onCommit, saved],
  );

  const current = () => editor.current?.querySelector<HTMLElement>('[data-testid="timeline-area"]')?.offsetHeight ?? 0;

  const bar = (
    <div
      className="pp-splitter"
      role="separator"
      aria-orientation="horizontal"
      aria-label="Timeline height"
      aria-valuemin={limits?.min}
      aria-valuemax={limits?.max}
      aria-valuenow={height ?? limits?.min}
      tabIndex={0}
      title="Drag to make the timeline taller or shorter. Double-click to put it back."
      data-testid="timeline-splitter"
      data-dragging={draft !== null ? 'true' : undefined}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { y: e.clientY, from: current() };
        setDraft(drag.current.from);
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        const l = measure();
        const h = d.from - (e.clientY - d.y);
        setDraft(l ? clamp(h, l) : h);
      }}
      onPointerUp={(e) => {
        const d = drag.current;
        if (!d) return;
        drag.current = null;
        commit(d.from - (e.clientY - d.y));
      }}
      onPointerCancel={() => {
        drag.current = null;
        setDraft(null);
      }}
      onDoubleClick={() => commit(0)}
      onKeyDown={(e) => {
        const l = measure();
        if (!l) return;
        // The height asked for last, even if the screen hasn't caught up yet (End then PageUp).
        const last = asked.current ?? height ?? 0;
        const now = last > 0 ? last : l.min;
        const next =
          e.key === 'ArrowUp' ? now + KEY_STEP
          : e.key === 'ArrowDown' ? now - KEY_STEP
          : e.key === 'PageUp' ? now + PAGE_STEP
          : e.key === 'PageDown' ? now - PAGE_STEP
          : e.key === 'Home' ? l.max
          : e.key === 'End' ? l.min
          : null;
        if (next === null) return;
        e.preventDefault();
        e.stopPropagation();
        commit(next);
      }}
    />
  );

  /** The most the timeline may take (null: not measured yet). In a small window, its usual height stays within it too. */
  return { height, bar, max: limits?.max ?? null };
}
