import { useEffect, useRef, useState } from 'react';
import { PREVIEW_QUALITIES, type PreviewQuality } from '../../../shared/settings';
import { timecode, type MediaKind } from '../../../shared/media';
import type { Project } from '../../../shared/project';
import { Icon } from '../components/Icon';
import { previewGain } from '../../../shared/settings';
import { Player, setPreviewGain, type PlayerState } from '../media/player';
import { TimelinePlayer, type TimelineState } from '../media/timelinePlayer';
import type { Clip } from '../../../shared/timeline';
import type { Update } from '../App';
import { LayerHandles } from './LayerHandles';
import { PanCropView } from './PanCropView';

export interface PreviewSource {
  path: string;
  name: string;
  kind: MediaKind;
  /** False when previewing from the Explorer tab before adding. */
  inProject: boolean;
  wave?: Uint8Array | null;
}

/** What the preview is showing: the timeline, one file, or the Position and crop view for one clip. */
export type PreviewMode = 'timeline' | 'file' | 'pancrop';

/** The controls both players share (Space, J/K/L, arrows, Home, End). */
export interface Transport {
  toggle(): void;
  shuttle(key: 'j' | 'k' | 'l'): void;
  stepFrame(direction: 1 | -1): void;
  goToStart(): void;
  goToEnd(): void;
  pause(): void;
}

export interface PreviewHandle {
  player: Player | null;
  timeline: TimelinePlayer | null;
}

/**
 * The preview: the timeline, or one file from Project media or the Explorer tab. Clicking a
 * file shows it; using the timeline switches back to it.
 */
export function Preview({
  mode,
  onMode,
  source,
  project,
  readyMedia,
  onAdd,
  handle,
  onTimelineState,
  volume,
  muted,
  onVolume,
  quality = 'full',
  onQuality,
  picture,
  update,
  panCrop,
  onPanCrop,
}: {
  mode: PreviewMode;
  onMode: (m: PreviewMode) => void;
  source: PreviewSource | null;
  project: Project;
  /** Media that can be played now (not offline or changed). */
  readyMedia: Set<string>;
  onAdd: (path: string) => void;
  handle: PreviewHandle;
  onTimelineState: (s: TimelineState) => void;
  /** The preview volume (0 to 100) and mute, from Settings. Never changes the export. */
  volume: number;
  muted: boolean;
  onVolume: (change: { previewVolume?: number; previewMuted?: boolean }) => void;
  /** How sharp the timeline's picture is drawn (stop 2g), from Settings. Never changes the export. */
  quality?: PreviewQuality;
  onQuality?: (q: PreviewQuality) => void;
  /** The selected picture clip: its outline is shown on the timeline's picture, to move and resize it. */
  picture: Clip | null;
  update: Update;
  /** The clip the Position and crop view shows. */
  panCrop: string | null;
  /** Opens the Position and crop view for a clip, or closes it (null). */
  onPanCrop: (clipId: string | null) => void;
}) {
  const fileCanvas = useRef<HTMLCanvasElement>(null);
  const timelineCanvas = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<PlayerState | null>(null);
  const [tl, setTl] = useState<TimelineState | null>(null);
  const player = useRef<Player | null>(null);
  const timeline = useRef<TimelinePlayer | null>(null);
  const [scrub, setScrub] = useState<number | null>(null);
  // Safe-area guides over the timeline's picture (stop 2e): where some screens might cut text off.
  const [safe, setSafe] = useState(false);
  // Before and after (stop 3a): where the line is, 0 to 1 across, with no colour to its left. Null: off.
  const [compare, setCompare] = useState<number | null>(null);
  useEffect(() => {
    timeline.current?.setCompare(compare);
  }, [compare]);
  // The preview's quality (stop 2g): how big the timeline's picture is drawn.
  const qualityRef = useRef(quality);
  qualityRef.current = quality;
  useEffect(() => {
    timeline.current?.setQuality(PREVIEW_QUALITIES.find((q) => q.id === quality)?.scale ?? 1);
  }, [quality]);
  const reportTl = useRef(onTimelineState);
  reportTl.current = onTimelineState;
  // The slider moves at once; the setting is saved when it stops moving.
  const [level, setLevel] = useState(volume);
  const saveLevel = useRef<number | undefined>(undefined);
  useEffect(() => setLevel(volume), [volume]);
  useEffect(() => setPreviewGain(previewGain(level, muted)), [level, muted]);
  useEffect(() => () => window.clearTimeout(saveLevel.current), []);
  const changeLevel = (v: number) => {
    setLevel(v);
    window.clearTimeout(saveLevel.current);
    saveLevel.current = window.setTimeout(() => onVolume({ previewVolume: v }), 300);
    // Moving the slider turns the sound back on.
    if (muted && v > 0) onVolume({ previewMuted: false });
  };

  useEffect(() => {
    const c = fileCanvas.current!;
    const colours = () => {
      const css = getComputedStyle(c);
      return { wave: css.getPropertyValue('--pp-text').trim(), playhead: css.getPropertyValue('--pp-accent').trim() };
    };
    player.current = new Player(c, setState, colours);
    timeline.current = new TimelinePlayer(timelineCanvas.current!, (s) => {
      setTl(s);
      reportTl.current(s);
    });
    timeline.current.setQuality(PREVIEW_QUALITIES.find((q) => q.id === qualityRef.current)?.scale ?? 1);
    handle.player = player.current;
    handle.timeline = timeline.current;
    return () => {
      void player.current?.unload();
      void timeline.current?.dispose();
      handle.player = null;
      handle.timeline = null;
    };
  }, [handle]);

  useEffect(() => {
    const p = player.current;
    if (!p) return;
    if (source) void p.load(source.path, source.kind, source.wave ?? null);
    else void p.unload();
  }, [source?.path, source?.kind]); // Reload only when the file changes.

  useEffect(() => {
    timeline.current?.setProject(project, readyMedia);
  }, [project, readyMedia]);

  // Only one plays at a time.
  useEffect(() => {
    if (mode !== 'file') player.current?.pause();
    else timeline.current?.pause();
  }, [mode]);

  const panCropping = mode === 'pancrop' && !!panCrop;
  // The Position and crop view plays and steps the timeline, as the timeline view does.
  const onTimeline = mode === 'timeline' || panCropping;
  const s = state;
  const t = tl;
  const ready = onTimeline ? !!t?.ready : !!s?.ready;
  const playable = onTimeline ? ready : ready && s?.kind !== 'image';
  const rate = (onTimeline ? t?.rate : s?.rate) ?? 0;
  const playing = rate !== 0;
  const fps = (onTimeline ? t?.fps : s?.fps) ?? 30;
  const tc = onTimeline ? timecode((t?.frame ?? 0) / fps, fps) : s ? timecode(s.time, s.fps) : '00:00:00:00';
  const total = onTimeline ? timecode((t?.end ?? 0) / fps, fps) : s ? timecode(s.duration, s.fps) : '00:00:00:00';
  const active: Transport | null = onTimeline ? timeline.current : player.current;

  return (
    <section className="pp-preview" aria-label="Preview" data-testid="preview" data-mode={mode}>
      <div className="pp-preview-head">
        <div className="pp-segmented" role="group" aria-label="What the preview shows">
          <button type="button" className="pp-segment" aria-pressed={mode === 'timeline'} onClick={() => onMode('timeline')} data-testid="show-timeline">
            Timeline
          </button>
          <button type="button" className="pp-segment" aria-pressed={mode === 'file'} disabled={!source} onClick={() => onMode('file')} data-testid="show-file">
            File
          </button>
          <button
            type="button"
            className="pp-segment"
            aria-pressed={panCropping}
            disabled={!picture && !panCropping}
            onClick={() => picture && onPanCrop(picture.id)}
            data-testid="show-pancrop"
            title="Position and crop the selected video or picture clip (Ctrl+Shift+C)"
          >
            Position and crop
          </button>
        </div>
        <span className="pp-strong pp-ellipsis" data-testid="preview-name">
          {panCropping ? '' : onTimeline ? 'Timeline' : source ? source.name : 'Preview'}
        </span>
        {!onTimeline && source && !source.inProject && (
          <>
            <span className="pp-tag">Not in the project</span>
            <button type="button" className="pp-button" onClick={() => onAdd(source.path)}>
              <Icon name="new" size={18} />
              Add to project
            </button>
          </>
        )}
      </div>
      <div
        className="pp-screen-area"
        data-testid="preview-screen"
        hidden={onTimeline}
        data-ready={s?.ready ? 'true' : 'false'}
        data-path={s?.path ?? ''}
        data-time={s?.time.toFixed(4) ?? '0'}
        data-frame={s?.frame ?? 0}
        data-rate={s?.rate ?? 0}
        data-shown={s?.shown ?? 0}
        data-dropped={s?.dropped ?? 0}
        data-hardware={s?.hardware ? 'true' : 'false'}
      >
        <canvas ref={fileCanvas} className="pp-preview-canvas" data-testid="preview-canvas" />
        {!source && <p className="pp-preview-empty pp-muted">Click a file in Project media or the Explorer tab to preview it.</p>}
        {s?.error && (
          <p className="pp-preview-empty pp-warning" data-testid="preview-error">
            {s.error}
          </p>
        )}
      </div>
      <div
        className="pp-screen-area"
        data-testid="timeline-screen"
        hidden={mode !== 'timeline'}
        data-ready={t?.ready ? 'true' : 'false'}
        data-frame={t?.frame ?? 0}
        data-end={t?.end ?? 0}
        data-rate={t?.rate ?? 0}
        data-media={t?.media ?? ''}
        data-audio-media={t?.audioMedia ?? ''}
        data-shown={t?.shown ?? 0}
        data-dropped={t?.dropped ?? 0}
      >
        <canvas ref={timelineCanvas} className="pp-preview-canvas" data-testid="timeline-canvas" />
        {safe && t?.ready && <SafeAreas canvas={timelineCanvas} />}
        {compare !== null && t?.ready && <CompareLine canvas={timelineCanvas} split={compare} onSplit={setCompare} />}
        {mode === 'timeline' && !playing && t?.ready && <LayerHandles project={project} clip={picture} frame={t.frame} canvas={timelineCanvas} update={update} />}
        {!t?.ready && <p className="pp-preview-empty pp-muted">Put clips on the timeline to see them here.</p>}
      </div>
      {panCropping && <PanCropView project={project} clipId={panCrop!} frame={t?.frame ?? 0} update={update} timelineCanvas={timelineCanvas} onDone={() => onPanCrop(null)} />}
      {panCropping ? null : onTimeline ? (
        <input
          type="range"
          className="pp-scrub"
          aria-label="Position"
          min={0}
          max={Math.max(0, (t?.end ?? 1) - 1)}
          step={1}
          disabled={!playable}
          value={scrub ?? t?.frame ?? 0}
          onChange={(e) => {
            const v = Number(e.target.value);
            setScrub(v);
            timeline.current?.seekFrame(v);
          }}
          onPointerUp={() => setScrub(null)}
          onKeyUp={() => setScrub(null)}
        />
      ) : (
        <input
          type="range"
          className="pp-scrub"
          aria-label="Position"
          min={0}
          max={s?.duration ?? 0}
          step="any"
          disabled={!playable}
          value={scrub ?? s?.time ?? 0}
          onChange={(e) => {
            const v = Number(e.target.value);
            setScrub(v);
            player.current?.seek(v);
          }}
          onPointerUp={() => setScrub(null)}
          onKeyUp={() => setScrub(null)}
        />
      )}
      {mode === 'file' && (
        <p className="pp-muted pp-preview-note" data-testid="file-mode-note">
          Showing one file, not the timeline. Click Timeline above, or the timeline, to go back.
        </p>
      )}
      <div className="pp-transport" hidden={panCropping}>
        <button type="button" className="pp-icon-button" aria-label="Go to start (Home)" disabled={!playable} onClick={() => active?.goToStart()}>
          <Icon name="toStart" size={18} />
        </button>
        <button type="button" className="pp-icon-button" aria-label="Back one frame (Left arrow)" disabled={!playable} onClick={() => active?.stepFrame(-1)}>
          <Icon name="stepBack" size={18} />
        </button>
        <button type="button" className="pp-icon-button pp-play" aria-label={playing ? 'Pause (Space or K)' : 'Play (Space or L)'} disabled={!playable} onClick={() => active?.toggle()}>
          <Icon name={playing ? 'pause' : 'play'} size={20} />
        </button>
        <button type="button" className="pp-icon-button" aria-label="Forward one frame (Right arrow)" disabled={!playable} onClick={() => active?.stepFrame(1)}>
          <Icon name="stepForward" size={18} />
        </button>
        <button type="button" className="pp-icon-button" aria-label="Go to end (End)" disabled={!playable} onClick={() => active?.goToEnd()}>
          <Icon name="toEnd" size={18} />
        </button>
        <span className="pp-timecode" data-testid="timecode" aria-label="Timecode">
          {tc}
        </span>
        <span className="pp-muted pp-timecode">/ {total}</span>
        {playing && Math.abs(rate) !== 1 && <span className="pp-tag">{rate > 0 ? `${rate}×` : `${-rate}× backwards`}</span>}
        {playing && rate === -1 && <span className="pp-tag">Backwards</span>}
        {onTimeline && (
          <select
            className="pp-quality"
            value={quality}
            aria-label="Preview quality: lower is smoother on a slower PC. It never changes the export."
            title="Preview quality: lower is smoother on a slower PC. It never changes the export."
            data-testid="preview-quality"
            onChange={(e) => onQuality?.(e.target.value as PreviewQuality)}
          >
            {PREVIEW_QUALITIES.map((q) => (
              <option key={q.id} value={q.id}>
                {q.label}
              </option>
            ))}
          </select>
        )}
        {onTimeline && (
          <button
            type="button"
            className="pp-icon-button"
            aria-pressed={safe}
            aria-label="Safe areas: show where some screens might cut the picture or text off"
            title="Safe areas: keep important things inside the outer line, and text inside the inner one"
            data-testid="safe-areas"
            onClick={() => setSafe((v) => !v)}
          >
            <Icon name="safe" size={18} />
          </button>
        )}
        {onTimeline && (
          <button
            type="button"
            className="pp-icon-button"
            aria-pressed={compare !== null}
            aria-label="Before and after: the picture without colour changes on the left, with them on the right"
            title="Before and after: without colour changes on the left, with them on the right. Drag the line to move it. Never in the export."
            data-testid="compare"
            onClick={() => setCompare((v) => (v === null ? 0.5 : null))}
          >
            <Icon name="compare" size={18} />
          </button>
        )}
        <span className="pp-volume" data-testid="preview-volume" data-volume={level} data-muted={muted ? 'true' : 'false'} data-gain={previewGain(level, muted).toFixed(4)}>
          <button
            type="button"
            className="pp-icon-button"
            aria-label={muted ? 'Turn the preview sound back on' : 'Mute the preview'}
            aria-pressed={muted}
            title={muted ? 'Sound off (preview only)' : 'Mute (preview only)'}
            onClick={() => onVolume({ previewMuted: !muted })}
            data-testid="preview-mute"
          >
            <Icon name={muted || level === 0 ? 'muted' : 'volume'} size={18} />
          </button>
          <input
            type="range"
            className="pp-volume-slider"
            aria-label="Preview volume (only while editing, not the export)"
            aria-valuetext={muted ? `Muted (${level}%)` : `${level}%`}
            title="Preview volume: only what you hear while editing, never the export"
            min={0}
            max={100}
            step={5}
            value={level}
            onChange={(e) => changeLevel(Number(e.target.value))}
            data-testid="preview-volume-slider"
          />
          <span className="pp-muted pp-volume-value" aria-hidden="true">
            {muted ? 'Muted' : `${level}%`}
          </span>
        </span>
      </div>
    </section>
  );
}

/**
 * The safe areas over the timeline's picture: the outer line (90% of the frame) is what nearly every
 * screen shows, the inner one (80%) is where text is safe. Guides only: never in the export.
 */
function SafeAreas({ canvas }: { canvas: React.RefObject<HTMLCanvasElement | null> }) {
  const [box, setBox] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const measure = () => setBox({ left: c.offsetLeft, top: c.offsetTop, width: c.offsetWidth, height: c.offsetHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(c);
    return () => ro.disconnect();
  }, [canvas]);
  if (!box) return null;
  const at = (k: number) => ({ left: box.left + (box.width * (1 - k)) / 2, top: box.top + (box.height * (1 - k)) / 2, width: box.width * k, height: box.height * k });
  return (
    <>
      <div className="pp-safe-area" data-testid="safe-action" style={at(0.9)} />
      <div className="pp-safe-area" data-testid="safe-title" style={at(0.8)} />
    </>
  );
}

/**
 * The before and after line over the timeline's picture (stop 3a): drag it, or focus it and press
 * Left and Right (Shift: further). Left of it, the picture without colour changes. Never in the export.
 */
function CompareLine({ canvas, split, onSplit }: { canvas: React.RefObject<HTMLCanvasElement | null>; split: number; onSplit: (v: number) => void }) {
  const [box, setBox] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const measure = () => setBox({ left: c.offsetLeft, top: c.offsetTop, width: c.offsetWidth, height: c.offsetHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(c);
    return () => ro.disconnect();
  }, [canvas]);
  if (!box) return null;
  const at = (clientX: number, el: HTMLElement) => {
    const r = el.parentElement!.querySelector('canvas')!.getBoundingClientRect();
    onSplit(Math.min(1, Math.max(0, (clientX - r.left) / r.width)));
  };
  const x = box.left + box.width * split;
  return (
    <>
      <span className="pp-compare-label" style={{ left: box.left + 8, top: box.top + 8 }} aria-hidden="true">
        Before
      </span>
      <span className="pp-compare-label" style={{ left: box.left + box.width - 8, top: box.top + 8, transform: 'translateX(-100%)' }} aria-hidden="true">
        After
      </span>
      <div
        className="pp-compare-line"
        role="slider"
        tabIndex={0}
        aria-label="Before and after line"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(split * 100)}
        aria-valuetext={`${Math.round(split * 100)}% across`}
        data-testid="compare-line"
        data-split={split.toFixed(3)}
        style={{ left: x, top: box.top, height: box.height }}
        onPointerDown={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          (e.currentTarget as HTMLElement).focus();
        }}
        onPointerMove={(e) => {
          if ((e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) at(e.clientX, e.currentTarget as HTMLElement);
        }}
        onKeyDown={(e) => {
          const step = e.shiftKey ? 0.1 : 0.02;
          if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault();
            e.stopPropagation();
            onSplit(Math.min(1, Math.max(0, split + (e.key === 'ArrowLeft' ? -step : step))));
          } else if (e.key === 'Home' || e.key === 'End') {
            e.preventDefault();
            e.stopPropagation();
            onSplit(e.key === 'Home' ? 0 : 1);
          }
        }}
      />
    </>
  );
}
