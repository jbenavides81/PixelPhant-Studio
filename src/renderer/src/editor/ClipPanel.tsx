import { useRef, useState } from 'react';
import { fileName } from '../../../shared/media';
import { BLEND_MODES, layerOf, resetLayer, setLayer, setTrackLayer, SIZE_MAX, SIZE_MIN, type BlendMode, type LayerChange } from '../../../shared/layers';
import type { Project } from '../../../shared/project';
import { findClip, type Clip, type Track } from '../../../shared/timeline';
import { trackName } from '../../../shared/tracks';
import type { Update } from '../App';

// The Clip tab (stop 2b, docs/Plan_Phase2.md section 2.2): the selected picture clip's position,
// size, crop and opacity, and its track's opacity and blend mode. Every field takes typed numbers
// and the arrow keys; a field changed in one go (until you leave it) is one undo step.

/** The picture clip the tab shows: the selected one, or the picture of a selected sound clip. */
export function pictureOf(project: Project, ids: readonly string[]): Clip | null {
  const pictures = new Set<string>();
  for (const id of ids) {
    const f = findClip(project, id);
    if (!f) continue;
    if (f.track.kind === 'video') pictures.add(f.clip.id);
    else if (f.clip.linkedTo && findClip(project, f.clip.linkedTo)?.track.kind === 'video') pictures.add(f.clip.linkedTo);
  }
  if (pictures.size !== 1) return null;
  return findClip(project, [...pictures][0])!.clip;
}

export function ClipPanel({ project, update, selected, trackId }: { project: Project; update: Update; selected: readonly string[]; trackId: string | null }) {
  const clip = pictureOf(project, selected);
  const found = clip ? findClip(project, clip.id) : undefined;
  // A track chosen from its menu wins over the selected clip's own track.
  const track: Track | undefined = project.tracks.find((t) => t.id === trackId && t.kind === 'video') ?? found?.track;
  const projectRef = useRef(project);
  projectRef.current = project;
  const began = useRef<Project | null>(null);

  /** A field's changes while it has the focus are one undo step. */
  const session = (change: (p: Project, v: number) => Project) => ({
    onBegin: () => {
      began.current ??= projectRef.current;
    },
    onSet: (v: number) => {
      if (began.current) update((p) => change(p, v), undefined, { history: false });
      else update((p) => change(p, v));
    },
    onEnd: () => {
      const from = began.current;
      began.current = null;
      if (from) update((p) => p, undefined, { historyFrom: from });
    },
  });

  const W = project.settings.width;
  const H = project.settings.height;
  const m = clip ? project.media.find((x) => x.id === clip.media) : undefined;
  const l = clip ? layerOf(clip, W, H) : null;
  const locked = !!found?.track.lock;
  const layer = (c: (v: number) => LayerChange) => session((p, v) => setLayer(p, [clip!.id], c(v)));

  return (
    <div className="pp-clip-panel" data-testid="clip-panel">
      {clip && l ? (
        <section className="pp-section" aria-label="Picture">
          <h2 className="pp-strong pp-clip-panel-title" data-testid="clip-panel-name">
            {m ? fileName(m.path) : 'Clip'}
          </h2>
          <p className="pp-muted pp-clip-panel-note">
            On {trackName(project, found!.track)}. Drag the picture in the preview, or its corners to resize it; with it selected there, the arrow keys move it (Shift: 10 pixels).
            {locked ? ' This track is locked, so nothing here can be changed.' : ''}
          </p>
          <fieldset className="pp-fields" disabled={locked}>
            <legend className="pp-strong">Position and size</legend>
            <NumberField label="Middle, from the left" unit="px" value={l.x} min={-100_000} max={100_000} testId="layer-x" {...layer((v) => ({ x: v }))} />
            <NumberField label="Middle, from the top" unit="px" value={l.y} min={-100_000} max={100_000} testId="layer-y" {...layer((v) => ({ y: v }))} />
            <NumberField label="Size" unit="%" value={l.size} min={SIZE_MIN} max={SIZE_MAX} step={0.1} testId="layer-size" {...layer((v) => ({ size: v }))} />
          </fieldset>
          <fieldset className="pp-fields" disabled={locked}>
            <legend className="pp-strong">Crop (the picture's own pixels)</legend>
            {([['left', 'Left'], ['top', 'Top'], ['right', 'Right'], ['bottom', 'Bottom']] as const).map(([edge, name]) => (
              <NumberField
                key={edge}
                label={name}
                unit="px"
                value={l.crop[edge]}
                min={0}
                max={100_000}
                testId={`layer-crop-${edge}`}
                {...layer((v) => ({ crop: { [edge]: v } }))}
              />
            ))}
          </fieldset>
          <fieldset className="pp-fields" disabled={locked}>
            <legend className="pp-strong">Opacity</legend>
            <NumberField label="This clip" unit="%" value={l.opacity} min={0} max={100} testId="layer-opacity" {...layer((v) => ({ opacity: v }))} />
          </fieldset>
          <button type="button" className="pp-button" disabled={locked} data-testid="layer-reset" onClick={() => update((p) => resetLayer(p, [clip.id]))}>
            Put back to fill the frame
          </button>
        </section>
      ) : (
        <p className="pp-muted" data-testid="clip-panel-empty">
          Select one video or picture clip on the timeline to set where it sits in the frame, its size, crop and opacity.
        </p>
      )}
      {track && (
        <section className="pp-section" aria-label="Track" data-testid="track-layer">
          <fieldset className="pp-fields">
            <legend className="pp-strong">{trackName(project, track)}: the whole track</legend>
            <NumberField
              label="Opacity"
              unit="%"
              value={track.opacity ?? 100}
              min={0}
              max={100}
              testId="track-opacity"
              {...session((p, v) => setTrackLayer(p, track.id, { opacity: v }))}
            />
            <label className="pp-field">
              <span>Blend mode</span>
              <select
                value={track.blend ?? 'normal'}
                data-testid="track-blend"
                onChange={(e) => update((p) => setTrackLayer(p, track.id, { blend: e.target.value as BlendMode }))}
              >
                {BLEND_MODES.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              </select>
            </label>
            <p className="pp-muted pp-clip-panel-note">How this track's pictures are laid over the tracks below it. Video 1 is laid over black.</p>
          </fieldset>
        </section>
      )}
    </div>
  );
}

/**
 * A number with its label and unit. Typing changes the project as you go (a bad or empty value
 * waits until it's a number); leaving the field ends the change.
 */
function NumberField({
  label,
  unit,
  value,
  min,
  max,
  step = 1,
  testId,
  onBegin,
  onSet,
  onEnd,
}: {
  label: string;
  unit: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  testId: string;
  onBegin: () => void;
  onSet: (v: number) => void;
  onEnd: () => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? String(value);
  return (
    <label className="pp-field">
      <span>{label}</span>
      <span className="pp-field-input">
        <input
          type="number"
          inputMode="decimal"
          min={min}
          max={max}
          step={step}
          value={shown}
          data-testid={testId}
          onFocus={onBegin}
          onChange={(e) => {
            setDraft(e.target.value);
            const v = Number(e.target.value);
            if (e.target.value.trim() !== '' && Number.isFinite(v)) onSet(Math.min(max, Math.max(min, v)));
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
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
    </label>
  );
}
