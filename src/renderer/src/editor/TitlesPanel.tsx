import { TITLE_STYLES, type TitleStyle } from '../../../shared/titles';
import { Icon } from '../components/Icon';
import { setDraggedTitle } from './drag';

// The Titles tab (Muse; stop 2e, docs/Plan_Phase2.md section 2.5): the title styles, to drag onto
// a video track. Each also has a button that adds it at the playhead on the highest video track
// (Ctrl+Shift+T does the same with a Plain title), so it all works from the keyboard too.

export function TitlesPanel({ onAdd }: { onAdd: (style: TitleStyle) => void }) {
  return (
    <div className="pp-transitions" data-testid="titles-panel">
      <p className="pp-muted">
        Drag a title onto a video track on the timeline, or add one at the playhead. Then type its text in the Clip tab. A title is a clip like any other: move it, trim it, fade it or
        crossfade it.
      </p>
      <ul className="pp-transition-list">
        {TITLE_STYLES.map((t) => (
          <li key={t.id} className="pp-transition" draggable data-testid={`title-${t.id}`} onDragStart={(e) => setDraggedTitle(e, t.id)} title={`Drag onto a video track: ${t.help}.`}>
            <span className="pp-transition-icon" aria-hidden="true">
              <Icon name="title" size={32} />
            </span>
            <span className="pp-transition-text">
              <span className="pp-strong">{t.label}</span>
              <span className="pp-muted">{t.help}.</span>
            </span>
            <span className="pp-transition-actions">
              <button type="button" className="pp-button pp-small" data-testid={`title-add-${t.id}`} title="Add it at the playhead, on the highest video track" onClick={() => onAdd(t.id)}>
                Add at playhead
              </button>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
