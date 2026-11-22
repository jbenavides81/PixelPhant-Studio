import { useEffect, useRef, useState } from 'react';
import { timecode, type MediaKind } from '../../../shared/media';
import { Icon } from '../components/Icon';
import { Player, type PlayerState } from '../media/player';

export interface PreviewSource {
  path: string;
  name: string;
  kind: MediaKind;
  /** False when previewing from the Explorer tab before adding. */
  inProject: boolean;
  wave?: Uint8Array | null;
}

export interface PreviewHandle {
  player: Player | null;
}

/** The preview: one file at a time in stop 1b; the timeline in stop 1c. */
export function Preview({ source, onAdd, handle }: { source: PreviewSource | null; onAdd: (path: string) => void; handle: PreviewHandle }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<PlayerState | null>(null);
  const player = useRef<Player | null>(null);
  const [scrub, setScrub] = useState<number | null>(null);

  useEffect(() => {
    const c = canvas.current!;
    const colours = () => {
      const css = getComputedStyle(c);
      return { wave: css.getPropertyValue('--pp-text').trim(), playhead: css.getPropertyValue('--pp-accent').trim() };
    };
    player.current = new Player(c, setState, colours);
    handle.player = player.current;
    return () => {
      void player.current?.unload();
      handle.player = null;
    };
  }, [handle]);

  useEffect(() => {
    const p = player.current;
    if (!p) return;
    if (source) void p.load(source.path, source.kind, source.wave ?? null);
    else void p.unload();
  }, [source?.path, source?.kind]); // Reload only when the file changes.

  const s = state;
  const ready = !!s?.ready;
  const playable = ready && s?.kind !== 'image';
  const playing = (s?.rate ?? 0) !== 0;
  const tc = s ? timecode(s.time, s.fps) : '00:00:00:00';
  const total = s ? timecode(s.duration, s.fps) : '00:00:00:00';

  return (
    <section className="pp-preview" aria-label="Preview" data-testid="preview">
      <div className="pp-preview-head">
        <span className="pp-strong pp-ellipsis" data-testid="preview-name">
          {source ? source.name : 'Preview'}
        </span>
        {source && !source.inProject && (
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
        data-ready={ready ? 'true' : 'false'}
        data-path={s?.path ?? ''}
        data-time={s?.time.toFixed(4) ?? '0'}
        data-frame={s?.frame ?? 0}
        data-rate={s?.rate ?? 0}
        data-shown={s?.shown ?? 0}
        data-dropped={s?.dropped ?? 0}
        data-hardware={s?.hardware ? 'true' : 'false'}
      >
        <canvas ref={canvas} className="pp-preview-canvas" data-testid="preview-canvas" />
        {!source && <p className="pp-preview-empty pp-muted">Click a file in Project media or the Explorer tab to preview it.</p>}
        {s?.error && (
          <p className="pp-preview-empty pp-warning" data-testid="preview-error">
            {s.error}
          </p>
        )}
      </div>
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
      <div className="pp-transport">
        <button type="button" className="pp-icon-button" aria-label="Go to start (Home)" disabled={!playable} onClick={() => player.current?.goToStart()}>
          <Icon name="toStart" size={18} />
        </button>
        <button type="button" className="pp-icon-button" aria-label="Back one frame (Left arrow)" disabled={!playable} onClick={() => player.current?.stepFrame(-1)}>
          <Icon name="stepBack" size={18} />
        </button>
        <button type="button" className="pp-icon-button pp-play" aria-label={playing ? 'Pause (Space or K)' : 'Play (Space or L)'} disabled={!playable} onClick={() => player.current?.toggle()}>
          <Icon name={playing ? 'pause' : 'play'} size={20} />
        </button>
        <button type="button" className="pp-icon-button" aria-label="Forward one frame (Right arrow)" disabled={!playable} onClick={() => player.current?.stepFrame(1)}>
          <Icon name="stepForward" size={18} />
        </button>
        <button type="button" className="pp-icon-button" aria-label="Go to end (End)" disabled={!playable} onClick={() => player.current?.goToEnd()}>
          <Icon name="toEnd" size={18} />
        </button>
        <span className="pp-timecode" data-testid="timecode" aria-label="Timecode">
          {tc}
        </span>
        <span className="pp-muted pp-timecode">/ {total}</span>
        {playing && Math.abs(s!.rate) !== 1 && <span className="pp-tag">{s!.rate > 0 ? `${s!.rate}×` : `${-s!.rate}× backwards`}</span>}
        {playing && s!.rate === -1 && <span className="pp-tag">Backwards</span>}
      </div>
    </section>
  );
}
