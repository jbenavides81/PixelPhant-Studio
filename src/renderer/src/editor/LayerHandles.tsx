import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { fileName } from '../../../shared/media';
import { clampSize, layerOf, placement, setLayer, snapPlacement, type Placement } from '../../../shared/layers';
import type { Project } from '../../../shared/project';
import { clipEnd, findClip, type Clip } from '../../../shared/timeline';
import type { Update } from '../App';
import { setTitle, titleName, TITLE_SIZE_MAX, TITLE_SIZE_MIN } from '../../../shared/titles';
import { titleRect } from '../media/titles';

// The selected picture's outline in the preview (stop 2b): drag inside it to move the picture,
// drag a corner to resize it (keeping its shape). It snaps to the frame's edges and middle. When
// the outline has the keyboard focus, the arrow keys move the picture a pixel (Shift: 10). A drag
// is one undo step. Shift while dragging turns snapping off.

const SNAP_PX = 8;
const NUDGE = 1;
const NUDGE_BIG = 10;

type Corner = 'nw' | 'ne' | 'sw' | 'se';

interface Drag {
  kind: 'move' | Corner;
  startX: number;
  startY: number;
  from: Project;
  clip: Clip;
  pl: Placement;
}

export function LayerHandles({
  project,
  clip,
  frame,
  canvas,
  update,
}: {
  project: Project;
  /** The selected picture clip, or null. */
  clip: Clip | null;
  /** The playhead: the outline shows only while the clip is there. */
  frame: number;
  canvas: RefObject<HTMLCanvasElement | null>;
  update: Update;
}) {
  const [box, setBox] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  const drag = useRef<Drag | null>(null);
  const [snap, setSnap] = useState<{ x: boolean; y: boolean }>({ x: false, y: false });

  // Where the canvas is shown, inside the preview area.
  useLayoutEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const measure = () => setBox({ left: c.offsetLeft, top: c.offsetTop, width: c.offsetWidth, height: c.offsetHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(c);
    return () => ro.disconnect();
  }, [canvas]);

  const W = project.settings.width;
  const H = project.settings.height;
  const found = clip ? findClip(project, clip.id) : undefined;
  const m = clip ? project.media.find((x) => x.id === clip.media) : undefined;
  const title = clip?.title;
  const shown = !!(clip && found && found.track.kind === 'video' && !found.track.hidden && !found.track.lock && (m?.video || title) && clip.at <= frame && frame < clipEnd(clip));
  useEffect(() => {
    if (!shown) drag.current = null;
  }, [shown]);
  if (!shown || !box || !clip || box.width === 0) return null;

  const scale = box.width / W;
  // A title (stop 2e): its text block, where it is at this frame (titles.ts, as it's drawn).
  const tr = title ? titleRect(clip, frame, H) : null;
  const pl: Placement = tr ? { sx: 0, sy: 0, sw: tr.w, sh: tr.h, dx: tr.x, dy: tr.y, dw: tr.w, dh: tr.h } : placement(clip, m!.video!.width, m!.video!.height, W, H);
  const name = title ? `Title ${titleName(title)}` : fileName(m!.path);

  const begin = (e: React.PointerEvent, kind: Drag['kind']) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    // The outline takes the keyboard, so the arrow keys move the picture straight after.
    (e.currentTarget.closest('.pp-layer-box') as HTMLElement | null)?.focus();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { kind, startX: e.clientX, startY: e.clientY, from: project, clip, pl };
  };

  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = (e.clientX - d.startX) / scale;
    const dy = (e.clientY - d.startY) / scale;
    const reach = SNAP_PX / scale;
    const now = layerOf(d.clip, W, H);
    const t0 = d.clip.title;
    if (d.kind === 'move') {
      const moved = { ...d.pl, dx: d.pl.dx + dx, dy: d.pl.dy + dy };
      const s = e.shiftKey ? { dx: 0, dy: 0 } : snapPlacement(moved, W, H, reach);
      setSnap({ x: s.dx !== 0, y: s.dy !== 0 });
      if (t0) update((p) => setTitle(p, [d.clip.id], { x: t0.x + dx + s.dx, y: t0.y + dy + s.dy }), undefined, { history: false });
      else update((p) => setLayer(p, [d.clip.id], { x: now.x + dx + s.dx, y: now.y + dy + s.dy }), undefined, { history: false });
      return;
    }
    // A corner: the opposite corner stays where it is, and the picture keeps its shape.
    const east = d.kind === 'ne' || d.kind === 'se';
    const south = d.kind === 'sw' || d.kind === 'se';
    const fixedX = east ? d.pl.dx : d.pl.dx + d.pl.dw;
    const fixedY = south ? d.pl.dy : d.pl.dy + d.pl.dh;
    const wantW = Math.abs((east ? d.pl.dx + d.pl.dw + dx : d.pl.dx + dx) - fixedX);
    const wantH = Math.abs((south ? d.pl.dy + d.pl.dh + dy : d.pl.dy + dy) - fixedY);
    const factor = Math.max(wantW / d.pl.dw, wantH / d.pl.dh);
    if (t0) {
      // A title's corner: its letters bigger or smaller, the opposite corner staying put.
      const size = Math.min(TITLE_SIZE_MAX, Math.max(TITLE_SIZE_MIN, Math.round(t0.size * factor)));
      const f = size / t0.size;
      setSnap({ x: false, y: false });
      update((p) => setTitle(p, [d.clip.id], { size, x: fixedX + (t0.x - fixedX) * f, y: fixedY + (t0.y - fixedY) * f }), undefined, { history: false });
      return;
    }
    const size = clampSize(now.size * factor);
    const f = size / now.size;
    // The picture's middle moves so the fixed corner stays put.
    const x = fixedX + (now.x - fixedX) * f;
    const y = fixedY + (now.y - fixedY) * f;
    setSnap({ x: false, y: false });
    update((p) => setLayer(p, [d.clip.id], { size, x, y }), undefined, { history: false });
  };

  const end = () => {
    const d = drag.current;
    drag.current = null;
    setSnap({ x: false, y: false });
    if (d) update((p) => p, undefined, { historyFrom: d.from });
  };

  const onKey = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? NUDGE_BIG : NUDGE;
    const by = e.key === 'ArrowLeft' ? [-step, 0] : e.key === 'ArrowRight' ? [step, 0] : e.key === 'ArrowUp' ? [0, -step] : e.key === 'ArrowDown' ? [0, step] : null;
    if (!by || e.ctrlKey || e.altKey) return;
    // The picture moves; the preview's own arrow keys (frame steps) don't run.
    e.preventDefault();
    e.stopPropagation();
    if (title) update((p) => setTitle(p, [clip.id], (t) => ({ x: t.x + by[0], y: t.y + by[1] })));
    else update((p) => setLayer(p, [clip.id], (c) => ({ x: layerOf(c, W, H).x + by[0], y: layerOf(c, W, H).y + by[1] })));
  };

  const corners: Corner[] = ['nw', 'ne', 'sw', 'se'];
  return (
    <>
      <div
        className="pp-layer-box"
        role="group"
        tabIndex={0}
        aria-label={`${name}: where it sits in the frame. Drag it, or use the arrow keys; drag a corner to resize it.`}
        data-testid="layer-box"
        data-x={Math.round(pl.dx)}
        data-y={Math.round(pl.dy)}
        data-width={Math.round(pl.dw)}
        data-height={Math.round(pl.dh)}
        data-snapped={snap.x || snap.y ? 'true' : undefined}
        style={{ left: box.left + pl.dx * scale, top: box.top + pl.dy * scale, width: pl.dw * scale, height: pl.dh * scale }}
        onPointerDown={(e) => begin(e, 'move')}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        onKeyDown={onKey}
      >
        {corners.map((c) => (
          <span
            key={c}
            className="pp-layer-handle"
            data-corner={c}
            data-testid={`layer-handle-${c}`}
            onPointerDown={(e) => begin(e, c)}
            onPointerMove={move}
            onPointerUp={end}
            onPointerCancel={end}
          />
        ))}
      </div>
    </>
  );
}

