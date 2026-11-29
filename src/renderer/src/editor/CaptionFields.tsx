import { useEffect, useRef } from 'react';
import {
  CAPTION_LANGUAGES,
  captionName,
  captionStyleOf,
  readingProblems,
  setCaptionLanguage,
  setCaptionStyle,
  setCaptionText,
  type CaptionStyleChange,
} from '../../../shared/captions';
import type { Project } from '../../../shared/project';
import { findClip, fps, type Clip, type Track } from '../../../shared/timeline';
import { TITLE_BLACK, TITLE_FONTS, TITLE_SIZE_MAX, TITLE_SIZE_MIN, TITLE_WEIGHTS } from '../../../shared/titles';
import { trackName } from '../../../shared/tracks';
import { timecode } from '../../../shared/media';
import type { Update } from '../App';
import { Icon } from '../components/Icon';
import { useOneStep } from './ClipPanel';
import { SlideNumber } from './SlideNumber';

// A caption's text, and its track's style and language, in the Clip tab (stop 3d, docs/Plan_Phase3.md
// sections 3.1 and 3.3). Typing is one undo step from when you start until you press Enter or leave
// the box. Enter ends the caption; Tab goes on to the next one (adding one at the playhead when
// there's none after it), Shift+Tab back to the one before; Shift+Enter starts a second line;
// Escape goes back to the timeline.

export function CaptionFields({
  project,
  update,
  clip,
  disabled,
  focusText = 0,
  onNext,
  onDone,
}: {
  project: Project;
  update: Update;
  clip: Clip;
  disabled?: boolean;
  /** Changes when the text box should take the keyboard (a new caption, or F2). */
  focusText?: number;
  /** Tab or Shift+Tab: on to the next caption, or back to the one before. */
  onNext: (back: boolean) => void;
  /** Escape: back to the timeline. */
  onDone: () => void;
}) {
  const box = useRef<HTMLTextAreaElement>(null);
  const typing = useRef<Project | null>(null);
  const projectRef = useRef(project);
  projectRef.current = project;
  useEffect(() => {
    if (!focusText || !box.current) return;
    box.current.focus();
    box.current.select();
  }, [focusText]);
  // Another caption chosen: whatever was typed into the last one is its own undo step.
  useEffect(() => () => endTyping(), [clip.id]);
  const endTyping = () => {
    const from = typing.current;
    typing.current = null;
    if (from) update((p) => p, undefined, { historyFrom: from });
  };
  const f = findClip(project, clip.id);
  const rate = fps(project);
  const problems = readingProblems(project, clip);
  return (
    <fieldset className="pp-fields" disabled={disabled}>
      <legend className="pp-strong">Text</legend>
      <textarea
        ref={box}
        className="pp-title-text pp-caption-text"
        rows={2}
        value={clip.caption ?? ''}
        aria-label="The caption's text"
        aria-describedby="caption-keys"
        data-testid="caption-text"
        spellCheck
        onChange={(e) => {
          const text = e.target.value;
          typing.current ??= projectRef.current;
          update((p) => setCaptionText(p, clip.id, text), undefined, { history: false });
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.altKey) {
            // Enter ends this caption's text (Shift+Enter is a new line).
            e.preventDefault();
            endTyping();
          } else if (e.key === 'Tab' && !e.ctrlKey && !e.altKey) {
            e.preventDefault();
            endTyping();
            onNext(e.shiftKey);
          } else if (e.key === 'Escape') {
            e.preventDefault();
            endTyping();
            onDone();
          }
        }}
        onBlur={endTyping}
      />
      <p className="pp-muted pp-clip-panel-note" id="caption-keys">
        Enter ends the caption, Tab goes on to the next one, Shift+Enter starts a second line. Put &lt;b&gt; and &lt;/b&gt; round words to make them bold, or &lt;i&gt; and &lt;/i&gt; to slant them.
      </p>
      <p className="pp-muted pp-clip-panel-note" data-testid="caption-times">
        {timecode(clip.at / rate, rate)} to {timecode((clip.at + clip.out - clip.in) / rate, rate)}
        {f ? `, on ${trackName(project, f.track)}` : ''}.
      </p>
      {problems.length > 0 && (
        <div className="pp-caption-reading" data-testid="caption-reading">
          <Icon name="warning" size={16} />
          <div>
            <p className="pp-strong">This caption may be hard to read</p>
            {problems.map((t) => (
              <p key={t} className="pp-muted">
                {t}
              </p>
            ))}
          </div>
        </div>
      )}
    </fieldset>
  );
}

/** A caption track's style and language: one look for all its captions (stop 3d). */
export function CaptionStyleFields({ project, update, track }: { project: Project; update: Update; track: Track }) {
  const s = captionStyleOf(project, track);
  const step = useOneStep(project, update);
  const set = (change: CaptionStyleChange) => update((p) => setCaptionStyle(p, track.id, change));
  const num = (c: (v: number) => CaptionStyleChange) => step((p, v) => setCaptionStyle(p, track.id, c(v)));
  const count = track.clips.length;
  return (
    <section className="pp-section" aria-label="Caption track" data-testid="caption-track">
      <h2 className="pp-strong pp-clip-panel-title">{trackName(project, track)}: all its captions</h2>
      <p className="pp-muted pp-clip-panel-note">
        {count === 0 ? 'No captions yet.' : `${count === 1 ? '1 caption' : `${count} captions`}, from ${captionName(track.clips[0].caption ?? '')}.`} The look here is for every caption on this track.
      </p>
      {track.lock && <p className="pp-muted pp-clip-panel-note">This track is locked, so nothing here can be changed.</p>}
      <fieldset className="pp-fields" disabled={!!track.lock}>
        <legend className="pp-strong">Language</legend>
        <label className="pp-field">
          <span>Language</span>
          <select value={track.language ?? ''} data-testid="caption-language" onChange={(e) => update((p) => setCaptionLanguage(p, track.id, e.target.value || undefined))}>
            <option value="">Not set</option>
            {track.language && !CAPTION_LANGUAGES.some((l) => l.id === track.language) && <option value={track.language}>{track.language}</option>}
            {CAPTION_LANGUAGES.map((l) => (
              <option key={l.id} value={l.id}>
                {l.label}
              </option>
            ))}
          </select>
        </label>
      </fieldset>
      <fieldset className="pp-fields" disabled={!!track.lock}>
        <legend className="pp-strong">Where they sit</legend>
        <div className="pp-field" role="radiogroup" aria-label="Where the captions sit">
          <span>Place</span>
          <span className="pp-title-aligns">
            {(
              [
                ['bottom', 'Bottom'],
                ['top', 'Top'],
              ] as const
            ).map(([id, label]) => (
              <button key={id} type="button" role="radio" aria-checked={s.place === id} className="pp-button pp-small" data-testid={`caption-place-${id}`} onClick={() => set({ place: id })}>
                {label}
              </button>
            ))}
          </span>
        </div>
        <p className="pp-muted pp-clip-panel-note">In the middle, inside the safe area for text. Top is for when something important is at the bottom of the picture.</p>
      </fieldset>
      <fieldset className="pp-fields" disabled={!!track.lock}>
        <legend className="pp-strong">Letters</legend>
        <label className="pp-field">
          <span>Font</span>
          <select value={s.font} data-testid="caption-font" onChange={(e) => set({ font: e.target.value as typeof s.font })}>
            {TITLE_FONTS.map((x) => (
              <option key={x.id} value={x.id}>
                {x.label}
              </option>
            ))}
          </select>
        </label>
        <label className="pp-field">
          <span>Weight</span>
          <select value={s.weight} data-testid="caption-weight" onChange={(e) => set({ weight: Number(e.target.value) })}>
            {TITLE_WEIGHTS.map((w) => (
              <option key={w.id} value={w.id}>
                {w.label}
              </option>
            ))}
          </select>
        </label>
        <SlideNumber label="Size" unit="px" kind="pixels" value={s.size} min={TITLE_SIZE_MIN} max={TITLE_SIZE_MAX} defaultValue={Math.round((48 * project.settings.height) / 1080)} slider={[8, 200]} testId="caption-size" {...num((v) => ({ size: v }))} />
        <label className="pp-field">
          <span>Colour</span>
          <input type="color" value={s.colour} data-testid="caption-colour" onChange={(e) => set({ colour: e.target.value })} />
        </label>
      </fieldset>
      <fieldset className="pp-fields" disabled={!!track.lock}>
        <legend className="pp-strong">Outline and box</legend>
        <label className="pp-check">
          <input type="checkbox" checked={!!s.outline} data-testid="caption-outline" onChange={(e) => set({ outline: e.target.checked ? { colour: TITLE_BLACK, width: Math.max(1, Math.round(s.size / 16)) } : null })} />
          A line around the letters
        </label>
        {s.outline && (
          <>
            <label className="pp-field">
              <span>Its colour</span>
              <input type="color" value={s.outline.colour} data-testid="caption-outline-colour" onChange={(e) => set({ outline: { ...s.outline!, colour: e.target.value } })} />
            </label>
            <SlideNumber label="Its width" unit="px" kind="pixels" value={s.outline.width} min={1} max={100} defaultValue={3} testId="caption-outline-width" {...num((v) => ({ outline: { ...s.outline!, width: v } }))} />
          </>
        )}
        <label className="pp-check">
          <input type="checkbox" checked={!!s.box} data-testid="caption-box" onChange={(e) => set({ box: e.target.checked ? { colour: TITLE_BLACK, opacity: 60 } : null })} />
          A box behind each line
        </label>
        {s.box && (
          <>
            <label className="pp-field">
              <span>Its colour</span>
              <input type="color" value={s.box.colour} data-testid="caption-box-colour" onChange={(e) => set({ box: { ...s.box!, colour: e.target.value } })} />
            </label>
            <SlideNumber label="How solid" unit="%" kind="percent" value={s.box.opacity} min={0} max={100} defaultValue={60} slider={[0, 100]} testId="caption-box-opacity" {...num((v) => ({ box: { ...s.box!, opacity: v } }))} />
          </>
        )}
      </fieldset>
    </section>
  );
}
