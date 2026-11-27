import { useEffect, useRef } from 'react';
import type { Project } from '../../../shared/project';
import type { Clip } from '../../../shared/timeline';
import {
  setTitle,
  TITLE_ALIGNS,
  TITLE_BLACK,
  TITLE_FONTS,
  TITLE_SIZE_MAX,
  TITLE_SIZE_MIN,
  TITLE_STYLES,
  TITLE_WEIGHTS,
  type TitleChange,
} from '../../../shared/titles';
import type { Update } from '../App';
import { useOneStep } from './ClipPanel';
import { SlideNumber } from './SlideNumber';

// A title's text and look, in the Clip tab (stop 2e, docs/Plan_Phase2.md section 2.5). Typing in the
// text box, like sliding a number, is one undo step from when you start until you leave the box.

export function TitleFields({ project, update, clip, disabled, focusText = 0 }: { project: Project; update: Update; clip: Clip; disabled?: boolean; focusText?: number }) {
  const t = clip.title!;
  const step = useOneStep(project, update);
  const set = (change: TitleChange) => update((p) => setTitle(p, [clip.id], change));
  const num = (c: (v: number) => TitleChange) => step((p, v) => setTitle(p, [clip.id], c(v)));
  const box = useRef<HTMLTextAreaElement>(null);
  // A new title: straight into its text, ready to type over.
  useEffect(() => {
    if (!focusText || !box.current) return;
    box.current.focus();
    box.current.select();
  }, [focusText]);
  // Typing is one undo step: from the first change until the box loses the keyboard.
  const typing = useRef<Project | null>(null);
  const projectRef = useRef(project);
  projectRef.current = project;

  return (
    <>
      <fieldset className="pp-fields" disabled={disabled}>
        <legend className="pp-strong">Text</legend>
        <textarea
          ref={box}
          className="pp-title-text"
          rows={4}
          value={t.text}
          aria-label="The title's text"
          data-testid="title-text"
          spellCheck
          onChange={(e) => {
            const text = e.target.value;
            typing.current ??= projectRef.current;
            update((p) => setTitle(p, [clip.id], { text }), undefined, { history: false });
          }}
          onBlur={() => {
            const from = typing.current;
            typing.current = null;
            if (from) update((p) => p, undefined, { historyFrom: from });
          }}
        />
        <label className="pp-field">
          <span>Style</span>
          <select value={t.style} data-testid="title-style" onChange={(e) => set({ style: e.target.value as typeof t.style })}>
            {TITLE_STYLES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
      </fieldset>
      <fieldset className="pp-fields" disabled={disabled}>
        <legend className="pp-strong">Letters</legend>
        <label className="pp-field">
          <span>Font</span>
          <select value={t.font} data-testid="title-font" onChange={(e) => set({ font: e.target.value as typeof t.font })}>
            {TITLE_FONTS.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>
        </label>
        <label className="pp-field">
          <span>Weight</span>
          <select value={t.weight} data-testid="title-weight" onChange={(e) => set({ weight: Number(e.target.value) })}>
            {TITLE_WEIGHTS.map((w) => (
              <option key={w.id} value={w.id}>
                {w.label}
              </option>
            ))}
          </select>
        </label>
        <SlideNumber label="Size" unit="px" kind="pixels" value={t.size} min={TITLE_SIZE_MIN} max={TITLE_SIZE_MAX} defaultValue={72} slider={[8, 300]} testId="title-size" {...num((v) => ({ size: v }))} />
        <label className="pp-field">
          <span>Colour</span>
          <input type="color" value={t.colour} data-testid="title-colour" onChange={(e) => set({ colour: e.target.value })} />
        </label>
        <div className="pp-field" role="radiogroup" aria-label="Line up the lines">
          <span>Line up</span>
          <span className="pp-title-aligns">
            {TITLE_ALIGNS.map((a) => (
              <button key={a.id} type="button" role="radio" aria-checked={t.align === a.id} className="pp-button pp-small" data-testid={`title-align-${a.id}`} onClick={() => set({ align: a.id })}>
                {a.label}
              </button>
            ))}
          </span>
        </div>
      </fieldset>
      <fieldset className="pp-fields" disabled={disabled}>
        <legend className="pp-strong">Outline and box</legend>
        <label className="pp-check">
          <input type="checkbox" checked={!!t.outline} data-testid="title-outline" onChange={(e) => set({ outline: e.target.checked ? { colour: TITLE_BLACK, width: Math.max(1, Math.round(t.size / 20)) } : null })} />
          A line around the letters
        </label>
        {t.outline && (
          <>
            <label className="pp-field">
              <span>Its colour</span>
              <input type="color" value={t.outline.colour} data-testid="title-outline-colour" onChange={(e) => set({ outline: { ...t.outline!, colour: e.target.value } })} />
            </label>
            <SlideNumber label="Its width" unit="px" kind="pixels" value={t.outline.width} min={1} max={100} defaultValue={4} testId="title-outline-width" {...num((v) => ({ outline: { ...t.outline!, width: v } }))} />
          </>
        )}
        <label className="pp-check">
          <input type="checkbox" checked={!!t.box} data-testid="title-box" onChange={(e) => set({ box: e.target.checked ? { colour: TITLE_BLACK, opacity: 60 } : null })} />
          A box behind the text
        </label>
        {t.box && (
          <>
            <label className="pp-field">
              <span>Its colour</span>
              <input type="color" value={t.box.colour} data-testid="title-box-colour" onChange={(e) => set({ box: { ...t.box!, colour: e.target.value } })} />
            </label>
            <SlideNumber label="How solid" unit="%" kind="percent" value={t.box.opacity} min={0} max={100} defaultValue={60} slider={[0, 100]} testId="title-box-opacity" {...num((v) => ({ box: { ...t.box!, opacity: v } }))} />
          </>
        )}
      </fieldset>
      <fieldset className="pp-fields" disabled={disabled}>
        <legend className="pp-strong">Where it sits</legend>
        <SlideNumber
          label={t.align === 'left' ? 'Left edge, from the left' : t.align === 'right' ? 'Right edge, from the left' : 'Middle, from the left'}
          unit="px"
          kind="pixels"
          value={t.x}
          min={-100_000}
          max={100_000}
          defaultValue={Math.round(project.settings.width / 2)}
          testId="title-x"
          {...num((v) => ({ x: v }))}
        />
        <SlideNumber
          label="Middle, from the top"
          unit="px"
          kind="pixels"
          value={t.y}
          min={-100_000}
          max={100_000}
          defaultValue={Math.round(project.settings.height / 2)}
          testId="title-y"
          {...num((v) => ({ y: v }))}
        />
        {t.style === 'credits' && <p className="pp-muted pp-clip-panel-note">Credits roll up the screen over the clip's length, so where they start up and down is set for you. Make the clip longer to roll them more slowly.</p>}
      </fieldset>
    </>
  );
}
