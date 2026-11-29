import { useEffect, useRef, useState } from 'react';
import { slideValue, type SlideKind } from '../../../shared/layers';

// A number you can type, or press and slide (docs/Plan_PanCrop.md, part 1):
// - press on it (or its label) and drag right or up for more, left or down for less; Shift is 10
//   times faster, Alt 10 times finer. While sliding, the pointer is held in place (pointer lock),
//   so it never runs into the edge of the screen;
// - a click without moving lets you type; double-click puts the default back;
// - Up and Down arrow change it a step (Shift: 10 steps), Page Up and Page Down 100 steps.
// A slide, a double-click, or a typed change until you leave the field is one undo step: the
// caller's onBegin, onSet and onEnd say when.

/** Pixels of movement before a press counts as sliding rather than a click. */
const SLIDE_AFTER_PX = 3;

export interface SlideNumberProps {
  label: string;
  unit: string;
  value: number;
  min: number;
  max: number;
  /** The value a double-click puts back. */
  defaultValue: number;
  kind: SlideKind;
  /** A step for the arrow keys (also the typing precision). */
  step?: number;
  testId: string;
  onBegin: () => void;
  onSet: (v: number) => void;
  onEnd: () => void;
  /** A range slider under the number, from `slider[0]` to `slider[1]`. */
  slider?: [number, number];
}

export function SlideNumber({ label, unit, value, min, max, defaultValue, kind, step = 1, testId, onBegin, onSet, onEnd, slider }: SlideNumberProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const [sliding, setSliding] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const labelEl = useRef<HTMLSpanElement>(null);
  const slide = useRef<{ start: number; moved: number; lastX: number; lastY: number; active: boolean; pointer: number } | null>(null);
  const clamp = (v: number) => Math.min(max, Math.max(min, v));
  // The pointer is held only while sliding: if holding it was granted after letting go, let it go.
  useEffect(() => {
    const onLock = () => {
      const el = document.pointerLockElement;
      if (el && !slide.current && (el === labelEl.current || el === input.current)) document.exitPointerLock();
    };
    document.addEventListener('pointerlockchange', onLock);
    return () => document.removeEventListener('pointerlockchange', onLock);
  }, []);
  const shown = draft ?? String(value);

  const press = (e: React.PointerEvent) => {
    if (e.button !== 0 || document.activeElement === input.current) return;
    // Not into the text yet: a click without moving puts the caret there afterwards.
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    slide.current = { start: value, moved: 0, lastX: e.clientX, lastY: e.clientY, active: false, pointer: e.pointerId };
  };

  const drag = (e: React.PointerEvent) => {
    const s = slide.current;
    if (!s) return;
    const locked = document.pointerLockElement === e.currentTarget;
    // Held in place: the movement; otherwise how far the pointer went.
    const mx = locked ? e.movementX : e.clientX - s.lastX;
    const my = locked ? e.movementY : e.clientY - s.lastY;
    s.lastX = e.clientX;
    s.lastY = e.clientY;
    s.moved += mx - my;
    if (!s.active) {
      if (Math.abs(s.moved) < SLIDE_AFTER_PX) return;
      s.active = true;
      setSliding(true);
      onBegin();
      // Not everywhere allows holding the pointer (it needs the press that started this); without it, sliding still works.
      try {
        const asked = (e.currentTarget as HTMLElement).requestPointerLock() as unknown as Promise<void> | undefined;
        void asked?.catch?.(() => {});
      } catch {
        // Sliding works without it.
      }
    }
    onSet(slideValue(s.start, s.moved, kind, min, max, { shift: e.shiftKey, alt: e.altKey }));
  };

  const release = (e: React.PointerEvent) => {
    const s = slide.current;
    slide.current = null;
    if (!s) return;
    if (document.pointerLockElement) document.exitPointerLock();
    if (s.active) {
      setSliding(false);
      onEnd();
    } else {
      // A click: type.
      input.current?.focus();
      input.current?.select();
    }
    e.preventDefault();
  };

  const handlers = { onPointerDown: press, onPointerMove: drag, onPointerUp: release, onPointerCancel: release };

  return (
    <div className="pp-field pp-slide" data-sliding={sliding ? 'true' : undefined}>
      <span ref={labelEl} className="pp-slide-label" title="Drag to change; double-click to put it back" {...handlers} onDoubleClick={() => reset()}>
        {label}
      </span>
      <span className="pp-field-input">
        <input
          ref={input}
          type="number"
          inputMode="decimal"
          aria-label={unitName(unit) ? `${label} (${unitName(unit)})` : label}
          min={min}
          max={max}
          step={step}
          value={shown}
          data-testid={testId}
          title="Drag to change, or click and type. Double-click puts it back."
          {...handlers}
          onDoubleClick={() => reset()}
          onFocus={onBegin}
          onChange={(e) => {
            setDraft(e.target.value);
            const v = Number(e.target.value);
            if (e.target.value.trim() !== '' && Number.isFinite(v)) onSet(clamp(v));
          }}
          onKeyDown={(e) => {
            const steps = e.key === 'PageUp' ? 100 : e.key === 'PageDown' ? -100 : e.shiftKey && e.key === 'ArrowUp' ? 10 : e.shiftKey && e.key === 'ArrowDown' ? -10 : 0;
            if (steps) {
              e.preventDefault();
              setDraft(null);
              onSet(clamp(Math.round((value + steps * step) * 10) / 10));
            } else if (e.key === 'Enter') {
              setDraft(null);
              onEnd();
              onBegin();
            }
          }}
          onBlur={() => {
            setDraft(null);
            onEnd();
          }}
        />
        <span className="pp-muted">{unit}</span>
      </span>
      {slider && (
        <input
          type="range"
          className="pp-slide-range"
          aria-label={`${label}, slider`}
          min={slider[0]}
          max={slider[1]}
          step={step}
          value={Math.min(slider[1], Math.max(slider[0], value))}
          data-testid={`${testId}-slider`}
          onPointerDown={onBegin}
          onPointerUp={onEnd}
          onPointerCancel={onEnd}
          onFocus={onBegin}
          onBlur={onEnd}
          onChange={(e) => onSet(clamp(Number(e.target.value)))}
        />
      )}
    </div>
  );

  function reset() {
    onBegin();
    setDraft(null);
    onSet(defaultValue);
    onEnd();
  }
}

/** The unit in words, for screen readers. */
function unitName(unit: string): string {
  return unit === '%' ? 'percent' : unit === 'px' ? 'pixels' : unit === '°' ? 'degrees' : unit;
}
