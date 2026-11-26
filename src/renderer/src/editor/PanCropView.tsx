import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { fileName } from '../../../shared/media';
import {
  centredOnCrop,
  clampSize,
  cropToRect,
  dragCrop,
  fillSize,
  fitCropSize,
  frameShapedCrop,
  hasShape,
  layerOf,
  NO_CROP,
  placement,
  rectToCrop,
  resetLayer,
  setLayer,
  snapPlacement,
  type CropHandle,
  type CropRect,
  type LayerChange,
  type Placement,
} from '../../../shared/layers';
import type { Project } from '../../../shared/project';
import { clipEnd, findClip, type Clip } from '../../../shared/timeline';
import { trackName } from '../../../shared/tracks';
import type { Update } from '../App';
import { Icon } from '../components/Icon';
import { ClipPicture } from '../media/clipPicture';

// The Position and crop view (stop 2b2, docs/Plan_PanCrop.md part 2), like VEGAS's Event
// Pan/Crop: a view in the preview just for one picture clip.
// - Position: the frame, with the area around it dimmed so a picture partly outside it can still
//   be seen and dragged back. Drag the picture to move it, a corner to resize it (keeping its
//   shape), an edge to crop that side. It snaps to the frame's edges and middle (Shift: not).
// - Crop: the whole source picture, with the kept part bright and a rectangle to drag; it can
//   keep the frame's shape.
// Every change shows at once; each drag is one undo step. It draws the finished frame from the
// timeline's own picture (the same code as the export), so what you see is what you get. The same
// numbers are in the Clip tab beside it, which opens with it, so the picture here gets the room.

type Tab = 'position' | 'crop';
type Zoom = 'fit' | 0.5 | 1 | 2;
const ZOOMS: Zoom[] = ['fit', 0.5, 1, 2];
/** Around the frame, this much of its size on each side is shown in the Position tab. */
const MARGIN = 0.25;
const SNAP_PX = 8;
const HANDLES: CropHandle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

interface Drag {
  handle: CropHandle;
  startX: number;
  startY: number;
  from: Project;
  clip: Clip;
  pl: Placement;
  rect: CropRect;
}

export function PanCropView({
  project,
  clipId,
  frame,
  update,
  timelineCanvas,
  onDone,
}: {
  project: Project;
  clipId: string;
  /** The playhead. */
  frame: number;
  update: Update;
  /** The timeline's own picture, drawn by the preview: the finished frame. */
  timelineCanvas: RefObject<HTMLCanvasElement | null>;
  onDone: () => void;
}) {
  const found = findClip(project, clipId);
  const clip = found?.clip ?? null;
  const m = clip ? project.media.find((x) => x.id === clip.media) : undefined;
  const [tab, setTab] = useState<Tab>('position');
  const [zoom, setZoom] = useState<Zoom>('fit');
  const [thirds, setThirds] = useState(false);
  const [safe, setSafe] = useState(false);
  const W = project.settings.width;
  const H = project.settings.height;
  const aspect = W / H;
  const w = m?.video?.width ?? W;
  const h = m?.video?.height ?? H;
  const l = clip ? layerOf(clip, W, H) : null;
  const [keepShape, setKeepShape] = useState(() => !l || hasShape(cropToRect(l.crop, w, h), aspect));
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [room, setRoom] = useState({ width: 640, height: 360 });
  const [picture, setPicture] = useState<ImageBitmap | null>(null);
  const loader = useRef<ClipPicture | null>(null);
  const drag = useRef<Drag | null>(null);
  const [snapped, setSnapped] = useState(false);
  const onClip = !!clip && clip.at <= frame && frame < clipEnd(clip);

  // The room the stage has.
  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    const measure = () => setRoom({ width: el.clientWidth, height: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // The clip's own picture at the playhead (kept inside the clip).
  useEffect(() => {
    loader.current ??= new ClipPicture();
    return () => {
      void loader.current?.close();
      loader.current = null;
    };
  }, []);
  useEffect(() => {
    if (!clip || !m) return;
    let live = true;
    void loader.current
      ?.at(project, clip, m, frame)
      .then((b) => {
        if (!live) return void b?.close();
        setPicture((old) => {
          old?.close();
          return b;
        });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
    // The picture changes with the playhead or the clip's file and trim, not with its position.
  }, [clip?.id, clip?.media, clip?.in, clip?.at, m?.path, frame]);

  // Escape closes the view, and only that: it runs first, so the timeline's Escape (select nothing) doesn't.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || (e.target as HTMLElement).closest('input, select, [role="dialog"], [role="menu"]')) return;
      e.stopPropagation();
      e.preventDefault();
      onDone();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onDone]);

  // Geometry: screen pixels per project pixel (Position) or per source pixel (Crop), and the stage size.
  const worldW = tab === 'position' ? W * (1 + 2 * MARGIN) : w;
  const worldH = tab === 'position' ? H * (1 + 2 * MARGIN) : h;
  const fitK = Math.max(0.01, Math.min((room.width - 28) / worldW, (room.height - 28) / worldH));
  const k = zoom === 'fit' ? fitK : (zoom as number) * (tab === 'position' ? 1 : Math.min(W / w, H / h));
  const innerW = Math.round(worldW * k);
  const innerH = Math.round(worldH * k);
  const ox = tab === 'position' ? MARGIN * W : 0;
  const oy = tab === 'position' ? MARGIN * H : 0;
  const pl = clip ? placement(clip, w, h, W, H) : null;

  // Drawing, every frame while open: the finished frame comes from the timeline's picture.
  useEffect(() => {
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const c = canvas.current;
      if (!c || !clip || !pl || !l) return;
      if (c.width !== innerW || c.height !== innerH) {
        c.width = innerW;
        c.height = innerH;
      }
      const g = c.getContext('2d')!;
      const css = getComputedStyle(c);
      const token = (n: string) => css.getPropertyValue(n).trim();
      g.clearRect(0, 0, innerW, innerH);
      if (tab === 'position') {
        // The kept part of the picture everywhere, faint; then the finished frame over the frame's area.
        if (picture) {
          g.globalAlpha = 0.35;
          g.drawImage(picture, pl.sx, pl.sy, pl.sw, pl.sh, (pl.dx + ox) * k, (pl.dy + oy) * k, pl.dw * k, pl.dh * k);
          g.globalAlpha = 1;
        }
        const t = timelineCanvas.current;
        if (t && t.width > 0) g.drawImage(t, ox * k, oy * k, W * k, H * k);
        g.strokeStyle = token('--pp-border-strong');
        g.lineWidth = 1;
        g.strokeRect(ox * k + 0.5, oy * k + 0.5, W * k - 1, H * k - 1);
        g.strokeStyle = token('--pp-muted');
        g.setLineDash([4, 4]);
        if (thirds) {
          for (const f of [1 / 3, 2 / 3]) {
            g.beginPath();
            g.moveTo((ox + W * f) * k, oy * k);
            g.lineTo((ox + W * f) * k, (oy + H) * k);
            g.moveTo(ox * k, (oy + H * f) * k);
            g.lineTo((ox + W) * k, (oy + H * f) * k);
            g.stroke();
          }
        }
        if (safe) g.strokeRect((ox + W * 0.05) * k, (oy + H * 0.05) * k, W * 0.9 * k, H * 0.9 * k);
        g.setLineDash([]);
      } else if (picture) {
        // The whole picture, faint; the kept part bright.
        const r = cropToRect(l.crop, w, h);
        g.globalAlpha = 0.35;
        g.drawImage(picture, 0, 0, w, h, 0, 0, w * k, h * k);
        g.globalAlpha = 1;
        g.drawImage(picture, r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0, r.x0 * k, r.y0 * k, (r.x1 - r.x0) * k, (r.y1 - r.y0) * k);
      }
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [tab, innerW, innerH, k, ox, oy, picture, pl?.dx, pl?.dy, pl?.dw, pl?.dh, pl?.sx, pl?.sy, pl?.sw, pl?.sh, thirds, safe, clip, l, w, h, W, H, timelineCanvas]);

  if (!clip || !l || !pl || !m || !found) {
    return (
      <div className="pp-pancrop" data-testid="pancrop">
        <p className="pp-muted">That clip isn't on the timeline any more.</p>
        <button type="button" className="pp-button" onClick={onDone}>
          Done
        </button>
      </div>
    );
  }

  const set = (change: LayerChange, live: boolean) => update((p) => setLayer(p, [clip.id], change), undefined, live ? { history: false } : undefined);
  const locked = !!found.track.lock;

  // ---- dragging ----

  const begin = (e: React.PointerEvent, handle: CropHandle) => {
    if (e.button !== 0 || locked) return;
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).focus();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { handle, startX: e.clientX, startY: e.clientY, from: project, clip, pl, rect: cropToRect(l.crop, w, h) };
  };

  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = (e.clientX - d.startX) / k;
    const dy = (e.clientY - d.startY) / k;
    set(tab === 'position' ? positionChange(d, dx, dy, e.shiftKey) : { crop: rectToCrop(dragCrop(d.rect, d.handle, dx, dy, w, h, keepShape ? aspect : null), w, h) }, true);
  };

  /** A drag in the Position tab: move (snapping), a corner (size, the opposite corner stays), or an edge (crop that side). */
  const positionChange = (d: Drag, dx: number, dy: number, free: boolean): LayerChange => {
    const now = layerOf(d.clip, W, H);
    if (d.handle === 'move') {
      const moved = { ...d.pl, dx: d.pl.dx + dx, dy: d.pl.dy + dy };
      const snap = free ? { dx: 0, dy: 0 } : snapPlacement(moved, W, H, SNAP_PX / k);
      setSnapped(snap.dx !== 0 || snap.dy !== 0);
      return { x: now.x + dx + snap.dx, y: now.y + dy + snap.dy };
    }
    if (d.handle.length === 2) {
      const east = d.handle.includes('e');
      const south = d.handle.includes('s');
      const fixedX = east ? d.pl.dx : d.pl.dx + d.pl.dw;
      const fixedY = south ? d.pl.dy : d.pl.dy + d.pl.dh;
      const wantW = Math.abs((east ? d.pl.dx + d.pl.dw + dx : d.pl.dx + dx) - fixedX);
      const wantH = Math.abs((south ? d.pl.dy + d.pl.dh + dy : d.pl.dy + dy) - fixedY);
      const size = clampSize(now.size * Math.max(wantW / d.pl.dw, wantH / d.pl.dh));
      const f = size / now.size;
      return { size, x: fixedX + (now.x - fixedX) * f, y: fixedY + (now.y - fixedY) * f };
    }
    // An edge crops that side, in the picture's own pixels; the rest stays where it is.
    const sp = Math.min(W / w, H / h) * (now.size / 100);
    const edge = { n: 'top', s: 'bottom', e: 'right', w: 'left' }[d.handle as 'n' | 's' | 'e' | 'w'] as 'top' | 'bottom' | 'right' | 'left';
    const along = edge === 'left' ? dx : edge === 'right' ? -dx : edge === 'top' ? dy : -dy;
    return { crop: { [edge]: Math.max(0, now.crop[edge] + along / sp) } };
  };

  const end = () => {
    const d = drag.current;
    drag.current = null;
    setSnapped(false);
    if (d) update((p) => p, undefined, { historyFrom: d.from });
  };

  /** The arrow keys on the picture, the crop rectangle or a handle: a pixel (Shift: 10). */
  const key = (e: React.KeyboardEvent, handle: CropHandle) => {
    const n = e.shiftKey ? 10 : 1;
    const by = e.key === 'ArrowLeft' ? [-n, 0] : e.key === 'ArrowRight' ? [n, 0] : e.key === 'ArrowUp' ? [0, -n] : e.key === 'ArrowDown' ? [0, n] : null;
    if (!by || locked) return;
    e.preventDefault();
    e.stopPropagation();
    const d: Drag = { handle, startX: 0, startY: 0, from: project, clip, pl, rect: cropToRect(l.crop, w, h) };
    if (tab === 'crop') set({ crop: rectToCrop(dragCrop(d.rect, handle, by[0], by[1], w, h, keepShape ? aspect : null), w, h) }, false);
    else set(positionChange(d, by[0], by[1], true), false);
  };

  // ---- buttons ----

  const crop = l.crop;
  const fill = () => {
    const size = fillSize(w, h, crop, W, H);
    set({ size, ...centredOnCrop(w, h, crop, size, W, H) }, false);
  };
  const fit = () => {
    const size = fitCropSize(w, h, crop, W, H);
    set({ size, ...centredOnCrop(w, h, crop, size, W, H) }, false);
  };
  const centre = () => set(centredOnCrop(w, h, crop, l.size, W, H), false);
  const zoomToCrop = () => {
    const size = fillSize(w, h, crop, W, H);
    set({ size, ...centredOnCrop(w, h, crop, size, W, H) }, false);
  };
  const toggleShape = (on: boolean) => {
    setKeepShape(on);
    // Turning it on gives the crop the frame's shape straight away, as large as fits inside it.
    if (on && !hasShape(cropToRect(crop, w, h), aspect)) {
      const r = cropToRect(crop, w, h);
      const inner = frameShapedCrop(r.x1 - r.x0, r.y1 - r.y0, aspect);
      set({ crop: { left: crop.left + inner.left, top: crop.top + inner.top, right: crop.right + inner.right, bottom: crop.bottom + inner.bottom } }, false);
    }
  };

  // ---- the overlay ----

  const box =
    tab === 'position'
      ? { left: (pl.dx + ox) * k, top: (pl.dy + oy) * k, width: pl.dw * k, height: pl.dh * k }
      : (() => {
          const r = cropToRect(crop, w, h);
          return { left: r.x0 * k, top: r.y0 * k, width: (r.x1 - r.x0) * k, height: (r.y1 - r.y0) * k };
        })();
  const handleLabel = (hd: CropHandle) =>
    tab === 'position'
      ? hd.length === 2
        ? `${cornerName(hd)} corner: resize the picture`
        : `${edgeName(hd)} edge: crop that side`
      : hd.length === 2
        ? `${cornerName(hd)} corner of the crop`
        : `${edgeName(hd)} edge of the crop`;
  const scaleText = zoom === 'fit' ? `Fit (${Math.round(k * 100)}%)` : `${(zoom as number) * 100}%`;

  return (
    <div className="pp-pancrop" data-testid="pancrop" data-tab={tab}>
      <div className="pp-pancrop-bar">
        <span className="pp-strong pp-ellipsis" data-testid="pancrop-name">
          {fileName(m.path)}
        </span>
        <span className="pp-muted">on {trackName(project, found.track)}</span>
        <div className="pp-segmented" role="group" aria-label="Position or crop">
          <button type="button" className="pp-segment" aria-pressed={tab === 'position'} onClick={() => setTab('position')} data-testid="pancrop-tab-position">
            Position
          </button>
          <button type="button" className="pp-segment" aria-pressed={tab === 'crop'} onClick={() => setTab('crop')} data-testid="pancrop-tab-crop">
            Crop
          </button>
        </div>
        <label className="pp-pancrop-zoom">
          <span>Zoom</span>
          <select
            value={String(zoom)}
            data-testid="pancrop-zoom"
            onChange={(e) => setZoom(e.target.value === 'fit' ? 'fit' : (Number(e.target.value) as Zoom))}
            aria-label={`Zoom, now ${scaleText}`}
          >
            {ZOOMS.map((z) => (
              <option key={String(z)} value={String(z)}>
                {z === 'fit' ? 'Fit' : `${(z as number) * 100}%`}
              </option>
            ))}
          </select>
        </label>
        <span className="pp-tl-sep" />
        {tab === 'position' ? (
          <>
            <button type="button" className="pp-button pp-small" disabled={locked} onClick={fill} data-testid="pancrop-fill" title="As large as covers the frame; what doesn't fit is cut off">
              Fill the frame
            </button>
            <button type="button" className="pp-button pp-small" disabled={locked} onClick={fit} data-testid="pancrop-fit" title="As large as fits in the frame">
              Fit in the frame
            </button>
            <button type="button" className="pp-button pp-small" disabled={locked} onClick={centre} data-testid="pancrop-centre">
              Centre
            </button>
            <button type="button" className="pp-button pp-small" disabled={locked} onClick={() => update((p) => resetLayer(p, [clip.id]))} data-testid="pancrop-reset">
              Put back
            </button>
            <span className="pp-tl-sep" />
            <button type="button" className="pp-button pp-small" aria-pressed={thirds} onClick={() => setThirds((v) => !v)} data-testid="pancrop-thirds" title="Lines at a third and two thirds">
              <Icon name="grid" size={14} />
              Thirds
            </button>
            <button type="button" className="pp-button pp-small" aria-pressed={safe} onClick={() => setSafe((v) => !v)} data-testid="pancrop-safe" title="What every screen shows: keep text and faces inside it">
              Safe area
            </button>
          </>
        ) : (
          <>
            <label className="pp-check">
              <input type="checkbox" checked={keepShape} disabled={locked} onChange={(e) => toggleShape(e.target.checked)} data-testid="pancrop-keep-shape" />
              Keep the frame's shape
            </label>
            <button type="button" className="pp-button pp-small" disabled={locked} onClick={() => set({ crop: NO_CROP }, false)} data-testid="pancrop-whole">
              Use the whole picture
            </button>
            <button type="button" className="pp-button pp-small" disabled={locked} onClick={zoomToCrop} data-testid="pancrop-zoom-crop" title="Size and position so the kept part fills the frame">
              Zoom to the crop
            </button>
          </>
        )}
        <span className="pp-tl-grow" />
        <button type="button" className="pp-button pp-primary pp-small" onClick={onDone} data-testid="pancrop-done" title="Back to the timeline (Escape)">
          Done
        </button>
      </div>

      {!onClip && <p className="pp-muted pp-pancrop-note">The playhead isn't on this clip, so the frame doesn't show it. Move the playhead onto the clip to see it there.</p>}
      {locked && <p className="pp-warning pp-pancrop-note">{trackName(project, found.track)} is locked, so nothing can be changed here.</p>}

      <div
        className="pp-pancrop-stage"
        ref={stage}
        data-testid="pancrop-stage"
        data-scale={k.toFixed(5)}
        onWheel={(e) => {
          if (e.shiftKey) return;
          e.preventDefault();
          // The wheel steps through the zoom choices: Fit, 50%, 100%, 200%.
          setZoom((z) => ZOOMS[Math.min(ZOOMS.length - 1, Math.max(0, ZOOMS.indexOf(z) + (e.deltaY < 0 ? 1 : -1)))]);
        }}
        onKeyDown={(e) => {
          if (e.key === '+' || e.key === '=') setZoom((z) => ZOOMS[Math.min(ZOOMS.length - 1, ZOOMS.indexOf(z) + 1)] ?? 'fit');
          else if (e.key === '-') setZoom((z) => ZOOMS[Math.max(0, ZOOMS.indexOf(z) - 1)] ?? 'fit');
        }}
      >
        <div className="pp-pancrop-inner" style={{ width: innerW, height: innerH }}>
          <canvas ref={canvas} className="pp-pancrop-canvas" data-testid="pancrop-canvas" />
          <div
            className="pp-pancrop-box"
            role="group"
            tabIndex={0}
            aria-label={tab === 'position' ? 'The picture: drag it, or use the arrow keys, to move it' : 'The kept part: drag it, or use the arrow keys, to move it over the picture'}
            data-testid="pancrop-box"
            data-snapped={snapped ? 'true' : undefined}
            style={box}
            onPointerDown={(e) => begin(e, 'move')}
            onPointerMove={move}
            onPointerUp={end}
            onPointerCancel={end}
            onKeyDown={(e) => key(e, 'move')}
          >
            {HANDLES.map((hd) => (
              <span
                key={hd}
                className="pp-pancrop-handle"
                data-handle={hd}
                role="button"
                tabIndex={0}
                aria-label={handleLabel(hd)}
                data-testid={`pancrop-handle-${hd}`}
                onPointerDown={(e) => begin(e, hd)}
                onPointerMove={move}
                onPointerUp={end}
                onPointerCancel={end}
                onKeyDown={(e) => key(e, hd)}
              />
            ))}
          </div>
        </div>
      </div>

    </div>
  );
}

function cornerName(hd: CropHandle): string {
  return { nw: 'Top left', ne: 'Top right', se: 'Bottom right', sw: 'Bottom left' }[hd as 'nw' | 'ne' | 'se' | 'sw'];
}

function edgeName(hd: CropHandle): string {
  return { n: 'Top', e: 'Right', s: 'Bottom', w: 'Left' }[hd as 'n' | 'e' | 's' | 'w'];
}
