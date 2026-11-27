import type { Project } from '../../../shared/project';
import { findClip, type Clip } from '../../../shared/timeline';
import { keepsPitch, setKeepPitch, setSpeed, SPEED_MAX, SPEED_MIN } from '../../../shared/speed';
import type { Update } from '../App';
import { useOneStep } from './ClipPanel';
import { SlideNumber } from './SlideNumber';

// A clip's speed in the Clip tab (stop 2f, docs/Plan_Phase2.md section 2.6): 25% to 400%, slid or
// typed like any number (one undo step), and whether its sound keeps its pitch. A video's own sound
// changes with it. Ctrl+Alt-dragging the clip's end on the timeline does the same by stretching.

export function SpeedFields({ project, update, clip, disabled }: { project: Project; update: Update; clip: Clip; disabled?: boolean }) {
  const step = useOneStep(project, update);
  const partner = clip.linkedTo ? findClip(project, clip.linkedTo) : undefined;
  const sound = findClip(project, clip.id)?.track.kind === 'audio' ? clip : partner?.track.kind === 'audio' ? partner.clip : null;
  return (
    <fieldset className="pp-fields" disabled={disabled} data-testid="speed-fields">
      <legend className="pp-strong">Speed</legend>
      <SlideNumber label="Speed" unit="%" kind="percent" value={clip.speed ?? 100} min={SPEED_MIN} max={SPEED_MAX} step={1} defaultValue={100} slider={[25, 400]} testId="clip-speed" {...step((p, v) => setSpeed(p, [clip.id], v))} />
      {sound && (
        <label className="pp-check">
          <input type="checkbox" checked={keepsPitch(sound)} data-testid="keep-pitch" onChange={(e) => update((p) => setKeepPitch(p, [sound.id], e.target.checked))} />
          Keep the sound's pitch (voices don't sound high or low)
        </label>
      )}
      <p className="pp-muted pp-clip-panel-note">
        Slower makes the clip longer, and the clips after it move along; faster makes it shorter. {sound && !partner ? '' : "Its sound changes speed with it. "}You can also hold Ctrl+Alt and drag the clip's end.
      </p>
    </fieldset>
  );
}
