import { useState } from 'react';
import { DIRECTIONS, hasDirection, TRANSITIONS, type Direction, type TransitionKind } from '../../../shared/transitions';
import { Icon, type IconName } from '../components/Icon';
import { setDraggedTransition } from './drag';

// The Transitions tab (the Boundary; stop 2d, docs/Plan_Phase2.md section 2.4): the five
// transitions, to drag onto the cut between two clips on the timeline, or onto a crossfade to
// change it. Each one also has a button that puts it at the cut nearest the playhead (Ctrl+T does
// the same with a Dissolve), so it all works from the keyboard too.

const ICONS: Record<TransitionKind, IconName> = {
  dissolve: 'tDissolve',
  'dip-black': 'tDip',
  'dip-white': 'tDip',
  wipe: 'tWipe',
  push: 'tPush',
};

export function TransitionsPanel({ onApply }: { onApply: (kind: TransitionKind, dir?: Direction) => void }) {
  const [dirs, setDirs] = useState<Partial<Record<TransitionKind, Direction>>>({});
  return (
    <div className="pp-transitions" data-testid="transitions-panel">
      <p className="pp-muted">
        Drag a transition onto the cut between two clips on the timeline: the clips after it move back to overlap by one second. Drop it on a crossfade to change that one. Or hold
        Ctrl while dragging a clip onto another.
      </p>
      <ul className="pp-transition-list">
        {TRANSITIONS.map((t) => {
          const dir = dirs[t.id] ?? 'left';
          return (
            <li
              key={t.id}
              className="pp-transition"
              draggable
              data-testid={`transition-${t.id}`}
              onDragStart={(e) => setDraggedTransition(e, { kind: t.id, ...(hasDirection(t.id) ? { dir } : {}) })}
              title={`Drag onto a cut on the timeline: ${t.help}.`}
            >
              <span className="pp-transition-icon" data-kind={t.id} aria-hidden="true">
                <Icon name={ICONS[t.id]} size={32} />
              </span>
              <span className="pp-transition-text">
                <span className="pp-strong">{t.label}</span>
                <span className="pp-muted">{t.help}.</span>
              </span>
              <span className="pp-transition-actions">
                {hasDirection(t.id) && (
                  <select
                    aria-label={`${t.label}: which way`}
                    data-testid={`transition-dir-${t.id}`}
                    value={dir}
                    onChange={(e) => setDirs((d) => ({ ...d, [t.id]: e.target.value as Direction }))}
                  >
                    {DIRECTIONS.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                )}
                <button
                  type="button"
                  className="pp-button pp-small"
                  data-testid={`transition-add-${t.id}`}
                  title="Put it at the cut nearest the playhead, or on the crossfade under the playhead"
                  onClick={() => onApply(t.id, hasDirection(t.id) ? dir : undefined)}
                >
                  Add at playhead
                </button>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
