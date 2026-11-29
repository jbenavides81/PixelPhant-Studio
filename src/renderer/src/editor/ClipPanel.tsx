import { useRef } from 'react';
import { fileName } from '../../../shared/media';
import { BLEND_MODES, layerOf, resetLayer, setLayer, setTrackLayer, SIZE_MAX, SIZE_MIN, type BlendMode, type LayerChange } from '../../../shared/layers';
import type { Project } from '../../../shared/project';
import { findClip, type Clip, type Track } from '../../../shared/timeline';
import { trackName } from '../../../shared/tracks';
import type { Update } from '../App';
import { Icon } from '../components/Icon';
import { TitleFields } from './TitleFields';
import { SpeedFields } from './SpeedFields';
import { canChangeSpeed } from '../../../shared/speed';
import { titleName } from '../../../shared/titles';
import { SlideNumber } from './SlideNumber';
import { EnvelopeRows } from './EnvelopeRows';
import type { EnvelopeKind } from '../../../shared/envelopes';
import { setColour, setTrackColour } from '../../../shared/colour';
import { ColourFields } from './ColourFields';
import { colourClipboard } from './colourClipboard';
import type { MediaView } from './useProjectMedia';
import { CaptionFields, CaptionStyleFields } from './CaptionFields';
import { captionName } from '../../../shared/captions';

// The Clip tab (stop 2b, docs/Plan_Phase2.md section 2.2; slide-to-change numbers and sliders from
// stop 2b2, docs/Plan_PanCrop.md): the selected picture clip's position, size, crop and opacity,
// and its track's opacity and blend mode. A change made in one go is one undo step.

/** The picture clip the tab shows: the selected one, or the picture of a selected sound clip. */
/** The one sound clip selected (with nothing else), for its speed. */
function soundOnly(project: Project, ids: readonly string[]): Clip | null {
  const found = ids.map((id) => findClip(project, id)).filter((f) => !!f);
  if (found.length !== 1 || found[0].track.kind !== 'audio' || !canChangeSpeed(project, found[0].clip)) return null;
  return found[0].clip;
}

/** The one caption selected (with nothing else), for its text (stop 3d). */
export function captionOf(project: Project, ids: readonly string[]): Clip | null {
  if (ids.length !== 1) return null;
  const f = findClip(project, ids[0]);
  return f && f.clip.caption !== undefined ? f.clip : null;
}

export function pictureOf(project: Project, ids: readonly string[]): Clip | null {
  const pictures = new Set<string>();
  for (const id of ids) {
    const f = findClip(project, id);
    if (!f) continue;
    if (f.track.kind === 'video') pictures.add(f.clip.id);
    else if (f.clip.linkedTo && findClip(project, f.clip.linkedTo)?.track.kind === 'video') pictures.add(f.clip.linkedTo);
  }
  if (pictures.size !== 1) return null;
  return findClip(project, [...pictures][0])!.clip;
}

/** Begin, set and end for one change made in one go (a slide, a typed field, a drag): one undo step. */
export function useOneStep(project: Project, update: Update) {
  const projectRef = useRef(project);
  projectRef.current = project;
  const began = useRef<Project | null>(null);
  return (change: (p: Project, v: number) => Project) => ({
    onBegin: () => {
      began.current ??= projectRef.current;
    },
    onSet: (v: number) => {
      if (began.current) update((p) => change(p, v), undefined, { history: false });
      else update((p) => change(p, v));
    },
    onEnd: () => {
      const from = began.current;
      began.current = null;
      if (from) update((p) => p, undefined, { historyFrom: from });
    },
  });
}

/** A picture clip's position, size, crop and opacity, as numbers you can slide or type. */
export function LayerFields({ project, update, clip, disabled, parts = ['position', 'crop', 'opacity'] }: { project: Project; update: Update; clip: Clip; disabled?: boolean; parts?: ('position' | 'crop' | 'opacity')[] }) {
  const step = useOneStep(project, update);
  const W = project.settings.width;
  const H = project.settings.height;
  const l = layerOf(clip, W, H);
  const layer = (c: (v: number) => LayerChange) => step((p, v) => setLayer(p, [clip.id], c(v)));
  return (
    <>
      {parts.includes('position') && (
        <fieldset className="pp-fields" disabled={disabled}>
          <legend className="pp-strong">Position and size</legend>
          <SlideNumber label="Middle, from the left" unit="px" kind="pixels" value={l.x} min={-100_000} max={100_000} defaultValue={Math.round(W / 2)} testId="layer-x" {...layer((v) => ({ x: v }))} />
          <SlideNumber label="Middle, from the top" unit="px" kind="pixels" value={l.y} min={-100_000} max={100_000} defaultValue={Math.round(H / 2)} testId="layer-y" {...layer((v) => ({ y: v }))} />
          <SlideNumber label="Size" unit="%" kind="size" value={l.size} min={SIZE_MIN} max={SIZE_MAX} step={0.1} defaultValue={100} slider={[1, 400]} testId="layer-size" {...layer((v) => ({ size: v }))} />
        </fieldset>
      )}
      {parts.includes('crop') && (
        <fieldset className="pp-fields" disabled={disabled}>
          <legend className="pp-strong">Crop (the picture's own pixels)</legend>
          {(
            [
              ['left', 'Left'],
              ['top', 'Top'],
              ['right', 'Right'],
              ['bottom', 'Bottom'],
            ] as const
          ).map(([edge, name]) => (
            <SlideNumber
              key={edge}
              label={name}
              unit="px"
              kind="pixels"
              value={l.crop[edge]}
              min={0}
              max={100_000}
              defaultValue={0}
              testId={`layer-crop-${edge}`}
              {...layer((v) => ({ crop: { [edge]: v } }))}
            />
          ))}
        </fieldset>
      )}
      {parts.includes('opacity') && (
        <fieldset className="pp-fields" disabled={disabled}>
          <legend className="pp-strong">Opacity</legend>
          <SlideNumber label="This clip" unit="%" kind="percent" value={l.opacity} min={0} max={100} defaultValue={100} slider={[0, 100]} testId="layer-opacity" {...layer((v) => ({ opacity: v }))} />
        </fieldset>
      )}
    </>
  );
}

export function ClipPanel({
  project,
  update,
  selected,
  trackId,
  onPanCrop,
  showing,
  envelope = null,
  onEnvelope,
  focusTitle = 0,
  focusCaption = 0,
  onCaptionNext,
  onCaptionDone,
  views,
}: {
  project: Project;
  update: Update;
  selected: readonly string[];
  trackId: string | null;
  /** Opens the Position and crop view for a clip. */
  onPanCrop: (clipId: string) => void;
  /** The clip the Position and crop view is open on: shown here, whatever is selected. */
  showing?: string | null;
  /** The envelope showing on the timeline, and showing one (the Opacity over time row). */
  envelope?: EnvelopeKind | null;
  onEnvelope?: (env: EnvelopeKind | null) => void;
  /** Changes when a new title is added: its text box takes the keyboard. */
  focusTitle?: number;
  /** Changes when a caption is added, or F2 is pressed on one: its text box takes the keyboard. */
  focusCaption?: number;
  /** Tab in a caption's text: the next caption (or the one before). */
  onCaptionNext?: (clipId: string, back: boolean) => void;
  /** Escape in a caption's text: back to the timeline. */
  onCaptionDone?: (clipId: string) => void;
  /** Whether each file is there now (for a LUT that's offline). */
  views?: Record<string, MediaView>;
}) {
  const open = showing ? findClip(project, showing) : undefined;
  const clip = open?.track.kind === 'video' ? open.clip : pictureOf(project, selected);
  const found = clip ? findClip(project, clip.id) : undefined;
  // A track chosen from its menu wins over the selected clip's own track.
  const track: Track | undefined = project.tracks.find((t) => t.id === trackId && t.kind === 'video') ?? found?.track;
  const step = useOneStep(project, update);
  const m = clip ? project.media.find((x) => x.id === clip.media) : undefined;
  const locked = !!found?.track.lock;
  // The clip whose speed shows (stop 2f): the picture, or a sound clip selected on its own.
  const speedClip = clip && canChangeSpeed(project, clip) ? clip : !clip ? soundOnly(project, selected) : null;
  // Paste colour goes to every selected picture (a video's sound counts for its picture), or this one.
  const pasteTargets = () => {
    const ids = new Set<string>();
    for (const id of selected) {
      const f = findClip(project, id);
      if (f?.track.kind === 'video') ids.add(id);
      else if (f?.clip.linkedTo && findClip(project, f.clip.linkedTo)?.track.kind === 'video') ids.add(f.clip.linkedTo);
    }
    if (clip) ids.add(clip.id);
    return [...ids];
  };
  const caption = !clip ? captionOf(project, selected) : null;
  const captionTrack = caption ? findClip(project, caption.id)!.track : (project.tracks.find((t) => t.id === trackId && t.kind === 'caption') ?? null);
  const clipColour = clip && (
    <ColourFields
      project={project}
      update={update}
      colour={clip.colour}
      set={(p, change, replace) => setColour(p, [clip.id], change, replace)}
      disabled={locked}
      testId="colour"
      title="Colour"
      views={views}
      onCopy={() => colourClipboard.set(clip.colour)}
      onPaste={() => {
        const held = colourClipboard.get();
        if (held !== undefined) update((p) => setColour(p, pasteTargets(), held ?? {}, true));
      }}
    />
  );

  return (
    <div className="pp-clip-panel" data-testid="clip-panel">
      {caption ? (
        <section className="pp-section" aria-label="Caption">
          <h2 className="pp-strong pp-clip-panel-title" data-testid="clip-panel-name">
            Caption: {captionName(caption.caption ?? '')}
          </h2>
          {captionTrack?.lock && <p className="pp-muted pp-clip-panel-note">This track is locked, so nothing here can be changed.</p>}
          <CaptionFields
            project={project}
            update={update}
            clip={caption}
            disabled={!!captionTrack?.lock}
            focusText={focusCaption}
            onNext={(back) => onCaptionNext?.(caption.id, back)}
            onDone={() => onCaptionDone?.(caption.id)}
          />
        </section>
      ) : clip?.title ? (
        <section className="pp-section" aria-label="Title">
          <h2 className="pp-strong pp-clip-panel-title" data-testid="clip-panel-name">
            Title: {titleName(clip.title)}
          </h2>
          <p className="pp-muted pp-clip-panel-note">
            On {trackName(project, found!.track)}. Type the text below. In the preview, drag the title to move it, or a corner to make it bigger or smaller.
            {locked ? ' This track is locked, so nothing here can be changed.' : ''}
          </p>
          <TitleFields project={project} update={update} clip={clip} disabled={locked} focusText={focusTitle} />
          <LayerFields project={project} update={update} clip={clip} disabled={locked} parts={['opacity']} />
          {onEnvelope && <EnvelopeRows clip={clip} kind="video" showing={envelope} onShow={onEnvelope} />}
          {clipColour}
        </section>
      ) : clip ? (
        <section className="pp-section" aria-label="Picture">
          <h2 className="pp-strong pp-clip-panel-title" data-testid="clip-panel-name">
            {m ? fileName(m.path) : 'Clip'}
          </h2>
          <p className="pp-muted pp-clip-panel-note">
            On {trackName(project, found!.track)}. Drag a number to change it, or click it and type; double-click puts it back. In the preview, drag the picture or its corners.
            {locked ? ' This track is locked, so nothing here can be changed.' : ''}
          </p>
          <button type="button" className="pp-button pp-clip-panel-open" disabled={locked} data-testid="open-pancrop" onClick={() => onPanCrop(clip.id)}>
            <Icon name="crop" size={18} />
            Open Position and crop (Ctrl+Shift+C)
          </button>
          <LayerFields project={project} update={update} clip={clip} disabled={locked} />
          {speedClip && <SpeedFields project={project} update={update} clip={speedClip} disabled={locked} />}
          {onEnvelope && <EnvelopeRows clip={clip} kind="video" showing={envelope} onShow={onEnvelope} />}
          {clipColour}
          <button type="button" className="pp-button" disabled={locked} data-testid="layer-reset" onClick={() => update((p) => resetLayer(p, [clip.id]))}>
            Put back to fill the frame
          </button>
        </section>
      ) : speedClip ? (
        <section className="pp-section" aria-label="Sound clip">
          <h2 className="pp-strong pp-clip-panel-title" data-testid="clip-panel-name">
            {fileName(project.media.find((x) => x.id === speedClip.media)?.path ?? '')}
          </h2>
          <SpeedFields project={project} update={update} clip={speedClip} disabled={!!findClip(project, speedClip.id)?.track.lock} />
        </section>
      ) : captionTrack ? null : (
        <p className="pp-muted" data-testid="clip-panel-empty">
          Select one video, picture or title clip on the timeline to set where it sits in the frame, its size, crop and opacity, or a title's text and look. Select a caption to type its text.
        </p>
      )}
      {captionTrack && <CaptionStyleFields project={project} update={update} track={captionTrack} />}
      {track && !caption && (
        <section className="pp-section" aria-label="Track" data-testid="track-layer">
          <fieldset className="pp-fields">
            <legend className="pp-strong">{trackName(project, track)}: the whole track</legend>
            <SlideNumber
              label="Opacity"
              unit="%"
              kind="percent"
              value={track.opacity ?? 100}
              min={0}
              max={100}
              defaultValue={100}
              slider={[0, 100]}
              testId="track-opacity"
              {...step((p, v) => setTrackLayer(p, track.id, { opacity: v }))}
            />
            <label className="pp-field">
              <span>Blend mode</span>
              <select value={track.blend ?? 'normal'} data-testid="track-blend" onChange={(e) => update((p) => setTrackLayer(p, track.id, { blend: e.target.value as BlendMode }))}>
                {BLEND_MODES.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              </select>
            </label>
            <p className="pp-muted pp-clip-panel-note">How this track's pictures are laid over the tracks below it. Video 1 is laid over black.</p>
          </fieldset>
          <ColourFields
            project={project}
            update={update}
            colour={track.colour}
            set={(p, change, replace) => setTrackColour(p, track.id, change, replace)}
            disabled={!!track.lock}
            testId="track-colour"
            title={`Colour for all of ${trackName(project, track)}`}
            views={views}
          />
          <p className="pp-muted pp-clip-panel-note">Laid on after each clip's own colour, so one look goes over the whole track.</p>
        </section>
      )}
    </div>
  );
}
