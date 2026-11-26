import { VideoSampleSink } from 'mediabunny';
import { MAX_IMAGE_BYTES } from '../../../shared/media';
import type { Project } from '../../../shared/project';
import { clipEnd, fps, sourceSeconds, type Clip } from '../../../shared/timeline';
import { openInput, readWhole, type OpenedInput } from './source';

// One clip's own picture at a timeline frame, whole and uncropped, for the Position and crop view
// (docs/Plan_PanCrop.md). The file stays open while the view does, so moving the playhead is quick.

type Media = Project['media'][number];

export class ClipPicture {
  private opened: { key: string; input: OpenedInput; sink: VideoSampleSink | null; first: number } | null = null;
  private still: { key: string; bitmap: ImageBitmap } | null = null;
  private closed = false;

  /** The clip's picture at timeline frame `frame` (kept inside the clip), or null if it can't be read. */
  async at(project: Project, clip: Clip, m: Media, frame: number): Promise<ImageBitmap | null> {
    const k = Math.min(clipEnd(clip) - 1, Math.max(clip.at, frame));
    if (m.kind === 'image') {
      if (this.still?.key !== m.path) {
        const bytes = await readWhole(m.path, MAX_IMAGE_BYTES);
        const bitmap = await createImageBitmap(new Blob([bytes]));
        if (this.closed) return null;
        this.still?.bitmap.close();
        this.still = { key: m.path, bitmap };
      }
      return createImageBitmap(this.still.bitmap);
    }
    if (this.opened?.key !== m.path) {
      await this.close(false);
      const input = await openInput(m.path);
      const track = await input.input.getPrimaryVideoTrack();
      this.opened = { key: m.path, input, sink: track ? new VideoSampleSink(track, { hardwareAcceleration: 'prefer-hardware' }) : null, first: await input.input.getFirstTimestamp() };
    }
    const o = this.opened!;
    if (!o.sink) return null;
    const rate = m.video?.frameRate;
    const sample = await o.sink.getSample(o.first + sourceSeconds(project, clip, k, rate ? rate.num / rate.den : fps(project)));
    if (!sample) return null;
    try {
      return await createImageBitmap(sample.toCanvasImageSource());
    } finally {
      sample.close();
    }
  }

  async close(forGood = true): Promise<void> {
    if (forGood) this.closed = true;
    const o = this.opened;
    this.opened = null;
    await o?.input.close();
    if (forGood) {
      this.still?.bitmap.close();
      this.still = null;
    }
  }
}
