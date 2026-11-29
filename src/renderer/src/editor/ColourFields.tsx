import { useEffect, useRef, useSyncExternalStore } from 'react';
import {
  COLOUR_NUMBERS,
  colourValue,
  hueSwatch,
  isNeutral,
  LOOKS,
  WHEELS,
  wheelOf,
  type ColourChange,
  type ColourSettings,
  type Wheel,
  type WheelName,
} from '../../../shared/colour';
import type { Project } from '../../../shared/project';
import type { Update } from '../App';
import { useOneStep } from './ClipPanel';
import { SlideNumber } from './SlideNumber';
import { colourClipboard } from './colourClipboard';
import { fileName } from '../../../shared/media';
import type { MediaView } from './useProjectMedia';

// The Colour part of the Clip tab (stop 3a, docs/Plan_Phase3.md section 2.1): ready-made looks,
// exposure, contrast, saturation, temperature and tint, and the Shadows, Midtones and Highlights
// wheels, for a picture clip or a whole video track. Each number slides, types and double-clicks
// back like the tab's others; each wheel's dot drags, or takes the arrow keys. A change made in one
// go is one undo step.

export function ColourFields({
  project,
  update,
  colour,
  set,
  disabled,
  testId,
  title,
  onCopy,
  onPaste,
  views,
}: {
  project: Project;
  update: Update;
  /** The settings now. */
  colour: ColourSettings | undefined;
  /** Makes a change (or, with `replace`, puts these settings in place of the ones there). */
  set: (p: Project, change: ColourChange, replace?: boolean) => Project;
  disabled?: boolean;
  /** Prefix for test ids: "colour" for a clip, "track-colour" for a track. */
  testId: string;
  title: string;
  onCopy?: () => void;
  onPaste?: () => void;
  /** Whether each file is there now, to say when a LUT is offline. */
  views?: Record<string, MediaView>;
}) {
  const step = useOneStep(project, update);
  const held = useSyncExternalStore(colourClipboard.subscribe, colourClipboard.get);
  const neutral = isNeutral(colour);
  const lutItems = project.media.filter((m) => m.kind === 'lut');
  const lut = colour?.lut;
  const lutState = lut ? (views?.[lut.media]?.state ?? 'checking') : null;
  return (
    <fieldset className="pp-fields pp-colour" disabled={disabled} data-testid={testId} data-neutral={neutral ? 'true' : 'false'}>
      <legend className="pp-strong">{title}</legend>
      <div className="pp-colour-looks" role="group" aria-label="Ready-made looks">
        {LOOKS.map((l) => (
          // A look sets the numbers and wheels; a LUT stays as it is.
          <button key={l.id} type="button" className="pp-button" data-testid={`${testId}-look-${l.id}`} onClick={() => update((p) => set(p, { ...l.colour, lut: colour?.lut ?? null }, true))}>
            {l.label}
          </button>
        ))}
      </div>
      {COLOUR_NUMBERS.map((n) => (
        <SlideNumber
          key={n.id}
          label={n.label}
          unit={n.unit}
          kind={n.id === 'exposure' ? 'fine' : 'percent'}
          value={colourValue(colour, n.id)}
          min={n.min}
          max={n.max}
          step={n.step}
          defaultValue={n.def}
          slider={[n.min, n.max]}
          testId={`${testId}-${n.id}`}
          {...step((p, v) => set(p, { [n.id]: v }))}
        />
      ))}
      {WHEELS.map((w) => (
        <WheelFields key={w.id} name={w.id} label={w.label} colour={colour} testId={`${testId}-${w.id}`} disabled={disabled} step={step} set={set} />
      ))}
      <div className="pp-colour-lut" role="group" aria-label="LUT">
        <label className="pp-field">
          <span>LUT</span>
          <select
            value={lut?.media ?? ''}
            data-testid={`${testId}-lut`}
            onChange={(e) => {
              const id = e.target.value;
              update((p) => set(p, { lut: id ? { media: id } : null }));
            }}
          >
            <option value="">None</option>
            {lutItems.map((m) => (
              <option key={m.id} value={m.id}>
                {fileName(m.path)}
                {views?.[m.id] && views[m.id].state !== 'ready' && views[m.id].state !== 'checking' ? ' (offline)' : ''}
              </option>
            ))}
          </select>
        </label>
        {lut && (
          <>
            <SlideNumber
              label="Strength"
              unit="%"
              kind="percent"
              value={lut.strength ?? 100}
              min={0}
              max={100}
              defaultValue={100}
              slider={[0, 100]}
              testId={`${testId}-lut-strength`}
              {...step((p, v) => set(p, { lut: { strength: v } }))}
            />
            <label className="pp-check">
              <input type="checkbox" checked={!!lut.first} data-testid={`${testId}-lut-first`} onChange={(e) => update((p) => set(p, { lut: { first: e.target.checked } }))} />
              Before the other colour settings (for camera LUTs)
            </label>
            {lutState !== 'ready' && lutState !== 'checking' && (
              <p className="pp-warning" data-testid={`${testId}-lut-offline`}>
                This LUT's file isn't there, so the picture is shown without it. Use Find file in Project media.
              </p>
            )}
          </>
        )}
        {lutItems.length === 0 && <p className="pp-muted pp-clip-panel-note">To use a LUT, import a .cube file (Ctrl+I), then choose it here or drag it onto a clip.</p>}
      </div>
      <div className="pp-colour-actions">
        <button type="button" className="pp-button" disabled={!colour} data-testid={`${testId}-reset`} onClick={() => update((p) => set(p, {}, true))}>
          Put back
        </button>
        {onCopy && (
          <button type="button" className="pp-button" data-testid={`${testId}-copy`} onClick={onCopy}>
            Copy colour
          </button>
        )}
        {onPaste && (
          <button type="button" className="pp-button" disabled={held === undefined} data-testid={`${testId}-paste`} onClick={onPaste}>
            Paste colour
          </button>
        )}
      </div>
    </fieldset>
  );
}

type Step = ReturnType<typeof useOneStep>;

/** One wheel: its level, and a dot on a colour wheel for which colour and how much, with the same as numbers. */
function WheelFields({
  name,
  label,
  colour,
  testId,
  disabled,
  step,
  set,
}: {
  name: WheelName;
  label: string;
  colour: ColourSettings | undefined;
  testId: string;
  disabled?: boolean;
  step: Step;
  set: (p: Project, change: ColourChange) => Project;
}) {
  const w = wheelOf(colour, name);
  const change = (part: (v: number) => Wheel) => step((p, v) => set(p, { [name]: part(v) }));
  const dot = step((p, v) => set(p, { [name]: { hue: Math.floor(v / 1000), amount: v % 1000 } }));
  return (
    <div className="pp-colour-wheel" role="group" aria-label={label}>
      <span className="pp-strong">{label}</span>
      <div className="pp-colour-wheel-row">
        <WheelPad hue={w.hue} amount={w.amount} label={label} testId={`${testId}-wheel`} disabled={disabled} onBegin={dot.onBegin} onEnd={dot.onEnd} onSet={(hue, amount) => dot.onSet(hue * 1000 + amount)} />
        <div className="pp-colour-wheel-numbers">
          <SlideNumber label="Level" unit="" kind="percent" value={w.level} min={-100} max={100} defaultValue={0} testId={`${testId}-level`} {...change((v) => ({ level: v }))} />
          <SlideNumber label="Colour" unit="°" kind="percent" value={w.hue} min={0} max={359} defaultValue={0} testId={`${testId}-hue`} {...change((v) => ({ hue: v }))} />
          <SlideNumber label="Amount" unit="%" kind="percent" value={w.amount} min={0} max={100} defaultValue={0} testId={`${testId}-amount`} {...change((v) => ({ amount: v }))} />
        </div>
      </div>
    </div>
  );
}

const PAD = 96;

/**
 * A colour wheel: the dot's direction from the middle is the colour, its distance how much. Drag
 * it, or focus it and use the arrow keys: Left and Right turn the colour 5 degrees, Up and Down
 * change how much by 5 (Shift: 1). Double-click or Delete puts it back in the middle.
 */
function WheelPad({
  hue,
  amount,
  label,
  testId,
  disabled,
  onBegin,
  onSet,
  onEnd,
}: {
  hue: number;
  amount: number;
  label: string;
  testId: string;
  disabled?: boolean;
  onBegin: () => void;
  onSet: (hue: number, amount: number) => void;
  onEnd: () => void;
}) {
  const ring = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ring.current;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.round(PAD * dpr);
    c.height = Math.round(PAD * dpr);
    const g = c.getContext('2d')!;
    g.scale(dpr, dpr);
    const r = PAD / 2;
    // The colours shown are the owner's content, like the video: painted from colour.ts.
    for (let h = 0; h < 360; h += 3) {
      for (let k = 0; k < 4; k++) {
        g.fillStyle = hueSwatch(h, 25 + k * 25);
        g.beginPath();
        g.moveTo(r, r);
        const a0 = ((h - 1.6) * Math.PI) / 180;
        const a1 = ((h + 1.6) * Math.PI) / 180;
        const rr = (r - 1) * (1 - k * 0.22);
        g.arc(r, r, rr, -a1, -a0);
        g.closePath();
        g.fill();
      }
    }
  }, []);
  const a = (hue * Math.PI) / 180;
  const d = (amount / 100) * (PAD / 2 - 6);
  const x = PAD / 2 + Math.cos(a) * d;
  const y = PAD / 2 - Math.sin(a) * d;
  const at = (e: React.PointerEvent) => {
    const b = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const dx = e.clientX - (b.left + b.width / 2);
    const dy = -(e.clientY - (b.top + b.height / 2));
    const am = Math.min(100, Math.round((Math.hypot(dx, dy) / (b.width / 2 - 6)) * 100));
    const h = ((Math.round((Math.atan2(dy, dx) * 180) / Math.PI) % 360) + 360) % 360;
    onSet(am === 0 ? 0 : h, am);
  };
  return (
    <div
      className="pp-colour-pad"
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled || undefined}
      aria-label={`${label} colour wheel`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={amount}
      aria-valuetext={amount === 0 ? 'No colour' : `${amount}% towards ${hueName(hue)} (${hue} degrees)`}
      title="Drag the dot towards a colour; further out is more. Arrow keys work too; double-click puts it back."
      data-testid={testId}
      data-hue={hue}
      data-amount={amount}
      style={{ width: PAD, height: PAD }}
      onPointerDown={(e) => {
        if (disabled || e.button !== 0) return;
        e.preventDefault();
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        (e.currentTarget as HTMLElement).focus();
        onBegin();
        at(e);
      }}
      onPointerMove={(e) => {
        if ((e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) at(e);
      }}
      onPointerUp={(e) => {
        if ((e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) onEnd();
      }}
      onPointerCancel={onEnd}
      onDoubleClick={() => {
        if (disabled) return;
        onBegin();
        onSet(0, 0);
        onEnd();
      }}
      onKeyDown={(e) => {
        if (disabled) return;
        const by = e.shiftKey ? 1 : 5;
        let next: [number, number] | null = null;
        if (e.key === 'ArrowLeft') next = [(hue + 360 - by) % 360, amount];
        else if (e.key === 'ArrowRight') next = [(hue + by) % 360, amount];
        else if (e.key === 'ArrowUp') next = [hue, Math.min(100, amount + by)];
        else if (e.key === 'ArrowDown') next = [hue, Math.max(0, amount - by)];
        else if (e.key === 'Delete' || e.key === 'Backspace' || e.key === 'Home') next = [0, 0];
        if (!next) return;
        e.preventDefault();
        e.stopPropagation();
        onBegin();
        onSet(next[0], next[1]);
        onEnd();
      }}
    >
      <canvas ref={ring} className="pp-colour-ring" style={{ width: PAD, height: PAD }} aria-hidden="true" />
      <span className="pp-colour-dot" style={{ left: x, top: y }} aria-hidden="true" />
    </div>
  );
}

/** A plain name for a hue, for screen readers. */
export function hueName(h: number): string {
  const names = ['red', 'orange', 'yellow', 'yellow-green', 'green', 'teal', 'cyan', 'sky blue', 'blue', 'violet', 'magenta', 'pink'];
  return names[Math.round(((h % 360) + 360) % 360 / 30) % 12];
}
