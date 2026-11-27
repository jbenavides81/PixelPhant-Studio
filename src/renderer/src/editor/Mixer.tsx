import { useEffect, useRef, useState } from 'react';
import { clampDb, clampPan, dbText, gainToDb, MAX_DB, panText, setMasterLevel, setTrackMix, SILENT_DB } from '../../../shared/mix';
import type { Project } from '../../../shared/project';
import { trackName, tracksOf } from '../../../shared/tracks';
import type { Update } from '../App';
import type { PreviewHandle } from './Preview';
import { EnvelopeRows } from './EnvelopeRows';
import type { EnvelopeKind } from '../../../shared/envelopes';
import { findClip } from '../../../shared/timeline';
import { fileName } from '../../../shared/media';

// The Mixer tab (docs/Plan_Mixing.md, step B): a strip for each sound track and a master strip,
// each with a level fader in dB, a peak meter, and (for tracks) mute, solo and pan. Faders work by
// dragging or by the arrow keys once focused, and a double-click resets one to 0 dB. A fader
// dragged in one movement is one undo step.

/** The meter's scale: -60 dB at the bottom, +6 dB at the top. */
const METER_LOW = -60;
const METER_HIGH = 6;
/** Peaks above this show in the warning colour: close to clipping. */
export const HOT_DB = -1;
const HOLD_MS = 1500;

interface Reading {
  peak: number;
  hold: number;
  holdAt: number;
}

export function Mixer({
  project,
  update,
  handle,
  visible,
  selected = [],
  envelope = null,
  onEnvelope,
}: {
  project: Project;
  update: Update;
  handle: PreviewHandle;
  visible: boolean;
  /** The clips selected on the timeline: the first sound clip among them (or a video's own sound) gets its envelope rows. */
  selected?: readonly string[];
  envelope?: EnvelopeKind | null;
  onEnvelope?: (env: EnvelopeKind | null) => void;
}) {
  const projectRef = useRef(project);
  projectRef.current = project;
  const dragStart = useRef<Project | null>(null);
  const [readings, setReadings] = useState<Record<string, Reading>>({});

  // The meters read the sound as it plays, while the tab is showing.
  useEffect(() => {
    if (!visible) return;
    let raf = 0;
    let last = 0;
    const held: Record<string, Reading> = {};
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (now - last < 33) return;
      last = now;
      const levels = handle.timeline?.levels();
      const values: Record<string, number> = { master: levels?.master ?? 0, ...(levels?.tracks ?? {}) };
      let changed = false;
      for (const [id, v] of Object.entries(values)) {
        const db = gainToDb(v);
        const r = held[id] ?? { peak: -Infinity, hold: -Infinity, holdAt: 0 };
        const hold = db >= r.hold || now - r.holdAt > HOLD_MS ? { hold: db, holdAt: now } : { hold: r.hold, holdAt: r.holdAt };
        const next = { peak: db, ...hold };
        if (next.peak !== r.peak || next.hold !== r.hold) changed = true;
        held[id] = next;
      }
      if (changed) setReadings({ ...held });
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [visible, handle]);

  /** Fader changes: while dragging, the sound changes as it goes and the drag is one undo step. */
  const fader = (change: (p: Project, db: number) => Project) => ({
    onBegin: () => {
      dragStart.current ??= projectRef.current;
    },
    onSet: (db: number) => {
      if (dragStart.current) update((p) => change(p, db), undefined, { history: false });
      else update((p) => change(p, db));
    },
    onEnd: () => {
      const from = dragStart.current;
      dragStart.current = null;
      if (from) update((p) => p, undefined, { historyFrom: from });
    },
  });

  const tracks = tracksOf(project, 'audio');
  const sound = soundOf(project, selected);
  return (
    <div className="pp-mixer" data-testid="mixer">
      <div className="pp-mixer-strips">
        {tracks.map((t) => (
          <Strip
            key={t.id}
            id={t.id}
            name={trackName(project, t)}
            level={t.level ?? 0}
            reading={readings[t.id]}
            {...fader((p, db) => setTrackMix(p, t.id, { level: db }))}
            mute={!!t.mute}
            solo={!!t.solo}
            onMute={() => update((p) => setTrackMix(p, t.id, { mute: !t.mute }))}
            onSolo={() => update((p) => setTrackMix(p, t.id, { solo: !t.solo }))}
            pan={t.pan ?? 0}
            panControl={fader((p, v) => setTrackMix(p, t.id, { pan: v }))}
          />
        ))}
        <Strip id="master" name="Master" level={project.master?.level ?? 0} reading={readings.master} {...fader((p, db) => setMasterLevel(p, db))} />
      </div>
      {onEnvelope && (
        <section className="pp-section pp-mixer-clip" aria-label="Selected sound clip" data-testid="mixer-clip">
          {sound ? (
            <>
              <h3 className="pp-strong">{fileName(project.media.find((m) => m.id === sound.media)?.path ?? 'Clip')}</h3>
              <EnvelopeRows clip={sound} kind="audio" showing={envelope} onShow={onEnvelope} />
            </>
          ) : (
            <p className="pp-muted">Select a sound clip on the timeline to change its volume or pan over time.</p>
          )}
        </section>
      )}
      <p className="pp-muted pp-mixer-note">
        Faders change the project, and the export will sound the same. To turn down only what you hear while editing, use the volume under the preview.
      </p>
    </div>
  );
}

function Strip({
  id,
  name,
  level,
  reading,
  onBegin,
  onSet,
  onEnd,
  mute,
  solo,
  onMute,
  onSolo,
  pan,
  panControl,
}: {
  id: string;
  name: string;
  level: number;
  reading: Reading | undefined;
  onBegin: () => void;
  onSet: (db: number) => void;
  onEnd: () => void;
  mute?: boolean;
  solo?: boolean;
  onMute?: () => void;
  onSolo?: () => void;
  /** Sound tracks: left (-100) to right (100). */
  pan?: number;
  panControl?: { onBegin: () => void; onSet: (v: number) => void; onEnd: () => void };
}) {
  const peak = reading?.peak ?? -Infinity;
  const hold = reading?.hold ?? -Infinity;
  const pos = (db: number) => `${(Math.min(1, Math.max(0, (db - METER_LOW) / (METER_HIGH - METER_LOW))) * 100).toFixed(2)}%`;
  return (
    <section className="pp-strip" aria-label={`${name} strip`} data-testid={`strip-${id}`}>
      <h3 className="pp-strip-name">{name}</h3>
      <div className="pp-strip-body">
        <div
          className="pp-meter"
          data-testid={`meter-${id}`}
          data-peak-db={Number.isFinite(peak) ? peak.toFixed(2) : '-inf'}
          data-hold-db={Number.isFinite(hold) ? hold.toFixed(2) : '-inf'}
          data-hot={hold > HOT_DB ? 'true' : 'false'}
          aria-hidden="true"
        >
          <div className="pp-meter-fill" data-hot={peak > HOT_DB ? 'true' : undefined} style={{ height: pos(peak) }} />
          {Number.isFinite(hold) && <div className="pp-meter-hold" data-hot={hold > HOT_DB ? 'true' : undefined} style={{ bottom: pos(hold) }} />}
          <div className="pp-meter-zero" style={{ bottom: pos(0) }} />
        </div>
        <input
          type="range"
          className="pp-fader"
          min={SILENT_DB}
          max={MAX_DB}
          step={0.5}
          value={level}
          aria-label={`${name} level`}
          aria-valuetext={dbText(level)}
          title="Drag, or use the arrow keys. Double-click to go back to 0 dB."
          data-testid={`fader-${id}`}
          onPointerDown={onBegin}
          onPointerUp={onEnd}
          onPointerCancel={onEnd}
          onBlur={onEnd}
          onChange={(e) => onSet(clampDb(Number(e.target.value)))}
          onDoubleClick={() => {
            onEnd();
            onSet(0);
          }}
        />
      </div>
      <output className="pp-strip-value" data-testid={`level-${id}`}>
        {dbText(level)}
      </output>
      <span className="pp-muted pp-strip-peak" title="The loudest moment just now">
        Peak {Number.isFinite(hold) ? dbText(Math.max(SILENT_DB, hold)) : '–'}
      </span>
      {pan !== undefined && panControl && (
        <div className="pp-pan">
          <label className="pp-pan-head" htmlFor={`pan-input-${id}`}>
            <span className="pp-muted">Pan</span>
            <output data-testid={`pan-value-${id}`}>{panText(pan)}</output>
          </label>
          <input
            id={`pan-input-${id}`}
            type="range"
            min={-100}
            max={100}
            step={5}
            value={pan}
            aria-label={`${name} pan`}
            aria-valuetext={panText(pan)}
            title="Drag, or use the arrow keys. Double-click to go back to the centre."
            data-testid={`pan-${id}`}
            onPointerDown={panControl.onBegin}
            onPointerUp={panControl.onEnd}
            onPointerCancel={panControl.onEnd}
            onBlur={panControl.onEnd}
            onChange={(e) => panControl.onSet(clampPan(Number(e.target.value)))}
            onDoubleClick={() => {
              panControl.onEnd();
              panControl.onSet(0);
            }}
          />
        </div>
      )}
      {onMute && onSolo && (
        <div className="pp-strip-buttons">
          <button type="button" className="pp-button pp-small" aria-pressed={mute} onClick={onMute} data-testid={`mute-${id}`} title="Mute this track">
            Mute
          </button>
          <button type="button" className="pp-button pp-small" aria-pressed={solo} onClick={onSolo} data-testid={`solo-${id}`} title="Hear only the solo tracks">
            Solo
          </button>
        </div>
      )}
    </section>
  );
}

/** The first selected sound clip, or the sound of the first selected video clip. */
function soundOf(project: Project, ids: readonly string[]) {
  for (const id of ids) {
    const f = findClip(project, id);
    if (!f) continue;
    if (f.track.kind === 'audio') return f.clip;
    const linked = f.clip.linkedTo ? findClip(project, f.clip.linkedTo) : undefined;
    if (linked?.track.kind === 'audio') return linked.clip;
  }
  return undefined;
}
