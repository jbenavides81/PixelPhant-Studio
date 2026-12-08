// Preview copies can be stopped, and stop when their file is taken out of the project
// (docs/Plan_PreviewCopyFixes.md). Making a copy is stood in for: each one runs until it's cancelled.
import { beforeAll, describe, expect, it, vi } from 'vitest';

/** The copies being made now, by key, and the ones whose part-made file was deleted. */
const running = new Map<string, () => void>();
const deleted: string[] = [];
let nextJob = 1;
const jobs = new Map<number, string>();

vi.mock('mediabunny', () => ({
  QUALITY_MEDIUM: 1,
  Mp4OutputFormat: class {},
  Output: class {},
  StreamTarget: class {},
  Conversion: {
    init: async () => {
      let stop: () => void = () => {};
      const key = [...jobs.values()].at(-1)!;
      return {
        isValid: true,
        onProgress: null,
        execute: () =>
          new Promise<void>((_, reject) => {
            stop = () => reject(new Error('cancelled'));
            running.set(key, stop);
          }),
        cancel: async () => {
          running.delete(key);
          stop();
        },
      };
    },
  },
}));
vi.mock('../../src/renderer/src/media/source', () => ({ openInput: async () => ({ input: {}, close: async () => {} }) }));

type Copies = typeof import('../../src/renderer/src/media/copies').copies;
let copies: Copies;

beforeAll(async () => {
  // Long after any jump in a preview, as in the app, so copies start straight away.
  vi.spyOn(performance, 'now').mockReturnValue(1e9);
  (globalThis as unknown as { window: unknown }).window = {
    pixelphant: {
      copyPath: async () => null,
      copyBegin: async (key: string) => {
        const job = nextJob++;
        jobs.set(job, key);
        return job;
      },
      copyWrite: async () => {},
      copyFinish: async () => null,
      copyCancel: async (job: number) => {
        deleted.push(jobs.get(job)!);
      },
    },
  };
  copies = (await import('../../src/renderer/src/media/copies')).copies;
});

const video = (n: number) =>
  ({ id: `m${n}`, kind: 'video', path: `C:/v${n}.mp4`, fingerprint: `${n}`.repeat(16), video: { width: 3840, height: 2160, frameRate: { num: 30, den: 1 } } }) as never;
const key = (n: number) => `${`${n}`.repeat(16)}-copy-v1`;
const settle = () => new Promise((r) => setTimeout(r, 20));
const state = (n: number) => copies.stateOf(video(n)).state;

describe('preview copies', () => {
  it('stop: the copy stops, its part is deleted, and the next one in line starts', async () => {
    await copies.ensure(video(1), true);
    await copies.ensure(video(2), true);
    await settle();
    expect(state(1)).toBe('making');
    expect(state(2)).toBe('waiting');
    copies.stop(video(1));
    await settle();
    expect(state(1)).toBe('stopped');
    expect(deleted).toContain(key(1));
    expect(state(2)).toBe('making');
    expect([...running.keys()]).toEqual([key(2)]);
  });

  it("a stopped copy isn't started again by itself; Make preview copy starts it; opening a project lets it start by itself", async () => {
    await copies.ensure(video(1), true);
    expect(state(1)).toBe('stopped');
    const made = copies.make(video(1));
    await made;
    expect(state(1)).toBe('waiting');
    copies.stop(video(1));
    expect(state(1)).toBe('stopped');
    copies.forgetStopped();
    expect(state(1)).toBe('none');
  });

  it('taking a file out of the project stops its copy, waiting or being made, and leaves no state behind', async () => {
    await copies.ensure(video(3), true);
    expect(state(3)).toBe('waiting');
    // 2 is being made, 3 waits: only 1 is still in the project.
    copies.keepOnly([video(1)]);
    await settle();
    expect(state(2)).toBe('none');
    expect(state(3)).toBe('none');
    expect(deleted).toContain(key(2));
    expect(running.size).toBe(0);
  });

  it('a copy is kept going while its file is still in the project', async () => {
    await copies.ensure(video(4), true);
    await settle();
    copies.keepOnly([video(4)]);
    await settle();
    expect(state(4)).toBe('making');
    copies.reset();
    await settle();
    expect(running.size).toBe(0);
  });
});
