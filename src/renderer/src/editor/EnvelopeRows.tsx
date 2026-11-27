import { ENVELOPES, envelopeKinds, type EnvelopeKind } from '../../../shared/envelopes';
import type { Project } from '../../../shared/project';
import { Icon } from '../components/Icon';

type Clip = Project['tracks'][number]['clips'][number];

/**
 * "Opacity over time", "Volume over time", "Pan over time" (docs/Plan_EnvelopeCurves.md): how many
 * points a clip's envelope has, and a button that shows it on the timeline. In the Clip tab for
 * pictures and the Mixer for sound.
 */
export function EnvelopeRows({
  clip,
  kind,
  showing,
  onShow,
}: {
  clip: Clip;
  kind: 'audio' | 'video';
  showing: EnvelopeKind | null;
  onShow: (env: EnvelopeKind | null) => void;
}) {
  return (
    <>
      {envelopeKinds(kind).map((env) => {
        const n = clip.envelopes?.[env]?.length ?? 0;
        const name = ENVELOPES[env].label;
        const on = showing === env;
        return (
          <div key={env} className="pp-env-row" data-testid={`env-row-${env}`} data-points={n}>
            <div className="pp-env-row-text">
              <span className="pp-strong">{name} over time</span>
              <span className="pp-muted">
                {n ? `${n === 1 ? '1 point' : `${n} points`}.` : `None yet. Show it, then double-click the line on the clip to add a point.`}
              </span>
            </div>
            <button type="button" className="pp-button" aria-pressed={on} data-testid={`env-show-${env}`} onClick={() => onShow(on ? null : env)}>
              <Icon name="envelope" size={16} />
              {on ? `Hide the ${name.toLowerCase()} envelope` : `Show the ${name.toLowerCase()} envelope`}
            </button>
          </div>
        );
      })}
    </>
  );
}
