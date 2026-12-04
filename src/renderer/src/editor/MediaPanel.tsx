import { useEffect, useRef, useState } from 'react';
import { durationText, fileName, sizeText } from '../../../shared/media';
import { frameRateText, type Project } from '../../../shared/project';
import { isUsed, type MediaItem } from '../../../shared/projectMedia';
import { Icon } from '../components/Icon';
import { codecName } from '../media/probe';
import { lutText } from '../../../shared/lut';
import { carriesFiles, droppedPaths, setDraggedMedia } from './drag';
import type { MediaView } from './useProjectMedia';
import { copies, type CopyState } from '../media/copies';

export function MediaPanel({
  project,
  views,
  selectedId,
  busy,
  onSelect,
  onImport,
  onAddPaths,
  onRemove,
  onFind,
}: {
  project: Project;
  views: Record<string, MediaView>;
  selectedId: string | null;
  busy: string | null;
  onSelect: (item: MediaItem) => void;
  onImport: () => void;
  onAddPaths: (paths: string[]) => void;
  onRemove: (item: MediaItem) => void;
  onFind: (item: MediaItem) => void;
}) {
  const [dropping, setDropping] = useState(false);
  return (
    <div
      className="pp-media-panel"
      data-dropping={dropping ? 'true' : undefined}
      data-testid="media-panel"
      onDragOver={(e) => {
        if (!carriesFiles(e)) return;
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = 'copy';
        setDropping(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setDropping(false);
        const paths = droppedPaths(e);
        if (paths.length) onAddPaths(paths);
      }}
    >
      <div className="pp-panel-bar">
        <button type="button" className="pp-button" onClick={onImport}>
          <Icon name="import" />
          Import media…
        </button>
        <span className="pp-muted" data-testid="media-count">
          {project.media.length === 1 ? '1 file' : `${project.media.length} files`}
        </span>
      </div>
      {busy && (
        <p className="pp-muted pp-busy" data-testid="media-busy">
          {busy}
        </p>
      )}
      {project.media.length === 0 ? (
        <div className="pp-drop-hint" data-testid="media-empty">
          <Icon name="import" size={40} />
          <p>Drag videos, sound, pictures and LUTs here, from Windows' File Explorer or the Explorer tab.</p>
          <p className="pp-muted">Or use Import media (Ctrl+I). Your files are never changed or copied.</p>
        </div>
      ) : (
        <>
          {project.media.some((m) => m.kind !== 'lut') && (
            <ul className="pp-media-list" aria-label="Project media" data-testid="media-list">
              {project.media
                .filter((m) => m.kind !== 'lut')
                .map((item) => (
                  <MediaRow
                    key={item.id}
                    item={item}
                    view={views[item.id]}
                    selected={item.id === selectedId}
                    used={isUsed(project, item.id)}
                    onSelect={() => onSelect(item)}
                    onRemove={() => onRemove(item)}
                    onFind={() => onFind(item)}
                  />
                ))}
            </ul>
          )}
          {project.media.some((m) => m.kind === 'lut') && (
            // LUTs under their own heading (stop 3b, docs/Plan_Phase3.md section 2.2).
            <section className="pp-media-luts" aria-labelledby="pp-luts-heading">
              <h3 id="pp-luts-heading" className="pp-media-heading">
                LUTs
              </h3>
              <ul className="pp-media-list" aria-label="LUTs" data-testid="lut-list">
                {project.media
                  .filter((m) => m.kind === 'lut')
                  .map((item) => (
                    <MediaRow
                      key={item.id}
                      item={item}
                      view={views[item.id]}
                      selected={item.id === selectedId}
                      used={isUsed(project, item.id)}
                      onSelect={() => onSelect(item)}
                      onRemove={() => onRemove(item)}
                      onFind={() => onFind(item)}
                    />
                  ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}

function MediaRow({
  item,
  view,
  selected,
  used,
  onSelect,
  onRemove,
  onFind,
}: {
  item: MediaItem;
  view: MediaView | undefined;
  selected: boolean;
  used: boolean;
  onSelect: () => void;
  onRemove: () => void;
  onFind: () => void;
}) {
  const state = view?.state ?? 'checking';
  const name = fileName(item.path);
  const copy = useCopyState(item);
  const details: string[] = [];
  if (item.duration !== null) details.push(durationText(item.duration));
  if (item.video) details.push(`${item.video.width} × ${item.video.height}`);
  if (item.kind === 'video' && item.video) details.push(`${frameRateText(item.video.frameRate)} fps${item.video.variableRate ? ' (varies)' : ''}`);
  if (item.kind !== 'image' && item.video) details.push(codecName(item.video.codec));
  if (item.kind === 'audio' && item.audio) details.push(codecName(item.audio.codec));
  if (item.lut) details.push(lutText(item.lut.dimension, item.lut.size));
  details.push(sizeText(item.size));
  return (
    <li className="pp-media-row" data-state={state} data-selected={selected ? 'true' : undefined} data-testid="media-row" data-name={name} data-id={item.id}>
      <button
        type="button"
        className="pp-media-main"
        onClick={onSelect}
        aria-pressed={selected}
        title={
          state === 'checking'
            ? `${item.path}
Checking the file. It can be dragged once that's done.`
            : item.kind === 'lut'
            ? `${item.path}
Drag onto a picture clip, or onto a video track for all of it.`
            : `${item.path}
Drag onto the timeline, or select and press Insert.`
        }
        disabled={state !== 'ready'}
        draggable={state === 'ready'}
        onDragStart={(e) => setDraggedMedia(e, [item.id])}
      >
        <span className="pp-thumb">
          {item.kind === 'audio' ? <Wave peaks={view?.wave ?? null} /> : view?.thumb ? <img src={view.thumb} alt="" data-testid="thumb" /> : <Icon name={item.kind} size={32} />}
        </span>
        <span className="pp-media-text">
          <span className="pp-media-name">{name}</span>
          <span className="pp-muted">{details.join(' · ')}</span>
          {state === 'checking' && (
            <span className="pp-muted" data-testid="media-checking">
              Checking the file…
            </span>
          )}
          {state === 'offline' && (
            <span className="pp-warning" data-testid="media-offline">
              Offline: this file isn't at {item.path}
            </span>
          )}
          {state === 'changed' && (
            <span className="pp-warning" data-testid="media-changed">
              This file has changed since it was added
            </span>
          )}
          {state === 'ready' && copy.state !== 'none' && copy.state !== 'stopped' && (
            <span className={copy.state === 'failed' ? 'pp-warning' : 'pp-muted'} data-testid="media-copy" data-copy={copy.state}>
              {copy.state === 'waiting'
                ? 'Preview copy: waiting to be made'
                : copy.state === 'making'
                  ? `Making a preview copy… ${copy.progress}%`
                  : copy.state === 'ready'
                    ? 'Preview copy ready'
                    : `No preview copy: ${copy.message}`}
            </span>
          )}
        </span>
      </button>
      <span className="pp-media-actions">
        {(state === 'offline' || state === 'changed') && (
          <button type="button" className="pp-button" onClick={onFind}>
            <Icon name="find" size={18} />
            {state === 'offline' ? 'Find file…' : 'Check the file…'}
          </button>
        )}
        <button
          type="button"
          className="pp-icon-button"
          aria-label={`Remove ${name} from the project`}
          title={
            item.kind === 'lut' && used
              ? 'Remove from the project, and take it off the clips and tracks it is on (the file itself is not touched)'
              : used
                ? 'Remove from the project, and its clips from the timeline (asks first; the file itself is not touched)'
                : 'Remove from the project (the file itself is not touched)'
          }
          onClick={onRemove}
        >
          <Icon name="remove" size={18} />
        </button>
      </span>
      {state === 'ready' && (copy.state === 'waiting' || copy.state === 'making') && (
        <span className="pp-media-extra">
          <button
            type="button"
            className="pp-button pp-small"
            data-testid="stop-copy"
            aria-label={`Stop making ${name}'s preview copy`}
            title="Stop making the preview copy. The part made so far is deleted; the preview uses your file."
            onClick={() => copies.stop(item)}
          >
            Stop
          </button>
        </span>
      )}
      {state === 'ready' && item.kind === 'video' && (copy.state === 'none' || copy.state === 'failed' || copy.state === 'stopped') && (
        // On its own line, so the file's name and details keep their room.
        <span className="pp-media-extra">
          <button
            type="button"
            className="pp-button pp-small"
            data-testid="make-copy"
            title="A smaller copy for the preview only, so scrubbing is quick. Your file is only read, and the export always uses it, not the copy."
            onClick={() => void copies.make(item)}
          >
            Make preview copy
          </button>
        </span>
      )}
    </li>
  );
}

/** A file's preview copy, as it is now (stop 2g), kept up to date. */
function useCopyState(item: MediaItem): CopyState {
  const [, setTick] = useState(0);
  useEffect(() => copies.subscribe(() => setTick((n) => n + 1)), []);
  return copies.stateOf(item);
}

/** A small waveform, drawn in the theme's text colour. */
export function Wave({ peaks }: { peaks: Uint8Array | null }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c || !peaks) return;
    const g = c.getContext('2d')!;
    g.clearRect(0, 0, c.width, c.height);
    g.fillStyle = getComputedStyle(c).color;
    for (let x = 0; x < c.width; x++) {
      const v = peaks[Math.floor((x / c.width) * peaks.length)] / 255;
      const h = Math.max(1, v * c.height * 0.9);
      g.fillRect(x, (c.height - h) / 2, 1, h);
    }
  }, [peaks]);
  return peaks ? <canvas ref={ref} className="pp-wave" width={160} height={90} data-testid="wave" /> : <Icon name="audio" size={32} />;
}
