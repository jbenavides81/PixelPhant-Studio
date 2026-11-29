import { useEffect, useRef, useState } from 'react';
import { GRID, HIST_HEIGHT, LEVELS, MARK, SKIN_ANGLE, TARGETS, targetAt, VECTOR_RANGE, vectorAt } from '../../../shared/scopes';
import type { ScopeResult } from '../media/scopeWorker';
import ScopeWorker from '../media/scopeWorker?worker';
import type { PreviewHandle } from './Preview';

// The Scopes tab (stop 3c, docs/Plan_Phase3.md section 2.3): the waveform, the vectorscope and the
// histogram of the timeline's frame at the playhead. They read a small copy of each frame the
// preview draws (timelinePlayer.ts), and update as the colour changes and while the preview plays,
// as often as they can without taking time from playback: the reading back and the working out are
// done by a worker (scopeWorker.ts), away from the thread that plays, and a new frame is only
// sent once the last one is done.
//
// What's inside each scope's picture is drawn in the video's own colours, as the video frame is;
// the labels round them use the theme.

/** The waveform's grid: 0, 25, 50, 75 and 100%. */
const STEPS = [100, 75, 50, 25, 0];
/** While playing, the scopes update at most this often (ms): 15 times a second. With 4K playing (stop 3c), both 15 and 30 dropped no frames; 15 is the cautious choice. */
const PLAYING_EVERY = 66;

export function Scopes({ handle, visible, showingFile }: { handle: PreviewHandle; visible: boolean; showingFile: boolean }) {
  const wave = useRef<HTMLCanvasElement>(null);
  const vector = useRef<HTMLCanvasElement>(null);
  const hist = useRef<HTMLCanvasElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const [empty, setEmpty] = useState(true);
  const updates = useRef(0);

  useEffect(() => {
    if (!visible) return;
    const worker = new ScopeWorker();
    let raf = 0;
    let lastN = 0;
    let lastAt = 0;
    let busy = false;
    let frame = 0;
    let closed = false;
    worker.onmessage = (e: MessageEvent<ScopeResult>) => {
      busy = false;
      if (closed) return;
      draw(e.data, wave.current, vector.current, hist.current);
      // How many times they've been drawn, since the tab was first opened (for the tests).
      updates.current++;
      root.current?.setAttribute('data-updates', String(updates.current));
      root.current?.setAttribute('data-frame', String(frame));
      setEmpty(false);
    };
    worker.onerror = () => {
      busy = false;
    };
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const t = handle.timeline;
      if (!t || busy) return;
      t.watchScopes(true);
      if (t.current.rate !== 0) {
        if (now - lastAt < PLAYING_EVERY) return;
        t.wantScopeFrame();
      }
      const f = t.scopeFrame(lastN);
      if (!f) return;
      lastN = f.n;
      lastAt = now;
      busy = true;
      const at = t.current.frame;
      f.bitmap.then(
        (bitmap) => {
          if (closed) return bitmap.close();
          frame = at;
          worker.postMessage({ bitmap }, [bitmap]);
        },
        () => {
          busy = false;
        },
      );
    };
    raf = requestAnimationFrame(tick);
    return () => {
      closed = true;
      cancelAnimationFrame(raf);
      worker.terminate();
      handle.timeline?.watchScopes(false);
    };
  }, [visible, handle]);

  return (
    <div className="pp-scopes" ref={root} data-testid="scopes" data-updates="0">
      {showingFile && (
        <p className="pp-scopes-note pp-muted" data-testid="scopes-file-note">
          The scopes show the timeline. The preview is showing a file from Project media now; click the timeline to see its picture again.
        </p>
      )}
      {empty && !showingFile && <p className="pp-scopes-note pp-muted">The scopes show the timeline&rsquo;s picture at the playhead. Put a clip on the timeline to see them.</p>}

      <section className="pp-scope" aria-labelledby="scope-waveform-title">
        <h3 id="scope-waveform-title">Waveform</h3>
        <p className="pp-muted">Brightness across the picture, from left to right. The top is white (100%), the bottom black (0%).</p>
        <div className="pp-scope-wave">
          <div className="pp-scope-scale" aria-hidden="true">
            {STEPS.map((s) => (
              <span key={s} style={{ top: `${100 - s}%` }}>
                {s}
              </span>
            ))}
          </div>
          <canvas ref={wave} className="pp-scope-canvas" data-testid="scope-waveform" width={320} height={LEVELS} role="img" aria-label="Waveform" />
        </div>
      </section>

      <section className="pp-scope" aria-labelledby="scope-vector-title">
        <h3 id="scope-vector-title">Vectorscope</h3>
        <p className="pp-muted">How strong each colour is: grey in the middle, stronger further out. The squares are colour bars; the outline is the strongest colour video can hold; the line is where skin tones fall.</p>
        <div className="pp-scope-vector">
          <canvas ref={vector} className="pp-scope-canvas" data-testid="scope-vectorscope" width={LEVELS} height={LEVELS} role="img" aria-label="Vectorscope" />
          {TARGETS.map((t) => {
            // Each colour's name, just outside its square (further from the middle), inside the scope.
            const [cb, cr] = targetAt(t.rgb, 0.75);
            const a = Math.atan2(cr, cb);
            const r = (Math.hypot(cb, cr) / VECTOR_RANGE) * 50 + 12;
            return (
              <span key={t.id} className="pp-scope-target" style={{ left: `${50 + Math.cos(a) * r}%`, top: `${50 - Math.sin(a) * r}%` }} aria-hidden="true">
                {t.name}
              </span>
            );
          })}
        </div>
      </section>

      <section className="pp-scope" aria-labelledby="scope-hist-title">
        <h3 id="scope-hist-title">Histogram</h3>
        <p className="pp-muted">How much of the picture is at each level, for red, green and blue. Where they overlap it&rsquo;s lighter.</p>
        <canvas ref={hist} className="pp-scope-canvas" data-testid="scope-histogram" width={LEVELS} height={HIST_HEIGHT} role="img" aria-label="Histogram" />
        <div className="pp-scope-ends pp-muted" aria-hidden="true">
          <span>Dark</span>
          <span>Bright</span>
        </div>
      </section>
    </div>
  );
}

/** Puts the worker's three pictures on the canvases, with their marks over them. */
function draw(r: ScopeResult, wave: HTMLCanvasElement | null, vector: HTMLCanvasElement | null, hist: HTMLCanvasElement | null) {
  if (wave) {
    if (wave.width !== r.width) wave.width = r.width;
    const g = wave.getContext('2d')!;
    g.putImageData(new ImageData(r.wave, r.width, LEVELS), 0, 0);
    g.strokeStyle = GRID;
    g.lineWidth = 1;
    for (const s of STEPS) {
      const y = Math.min(LEVELS - 0.5, Math.max(0.5, Math.round(((100 - s) / 100) * (LEVELS - 1)) + 0.5));
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(r.width, y);
      g.stroke();
    }
  }
  if (vector) {
    const g = vector.getContext('2d')!;
    g.putImageData(new ImageData(r.vector, LEVELS, LEVELS), 0, 0);
    const c = LEVELS / 2;
    // The strongest colour video can hold: the six full-strength colours joined up.
    g.strokeStyle = GRID;
    g.lineWidth = 1;
    g.beginPath();
    TARGETS.forEach((t, i) => {
      const [x, y] = vectorAt(...targetAt(t.rgb, 1), LEVELS);
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    });
    g.closePath();
    g.stroke();
    // The middle, and the skin tone line.
    g.beginPath();
    g.moveTo(c - 4, c);
    g.lineTo(c + 4, c);
    g.moveTo(c, c - 4);
    g.lineTo(c, c + 4);
    const a = (SKIN_ANGLE * Math.PI) / 180;
    g.moveTo(c, c);
    g.lineTo(c + Math.cos(a) * c * 0.95, c - Math.sin(a) * c * 0.95);
    g.stroke();
    // Colour bars at 75%, the usual test signal: a square for each colour.
    g.strokeStyle = MARK;
    for (const t of TARGETS) {
      const [x, y] = vectorAt(...targetAt(t.rgb, 0.75), LEVELS);
      g.strokeRect(Math.round(x) - 5.5, Math.round(y) - 5.5, 11, 11);
    }
  }
  if (hist) hist.getContext('2d')!.putImageData(new ImageData(r.hist, LEVELS, HIST_HEIGHT), 0, 0);
}
