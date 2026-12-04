import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { answerDialogs, blockedRequests, closeApp, dragOntoTimeline, FIXTURES, hashes, importFiles, launch, menu, newProject, tempDir } from './helpers';

// Stop 3d: caption tracks (docs/Plan_Phase3.md section 3): importing SRT and WebVTT files, including
// awkward ones (UTF-16, the Western European encoding, missing blank lines, overlapping times, emoji
// and Ω), with the right text and times to the frame; damaged files naming their line; the captions
// drawn in the preview; and editing them entirely by keyboard, with every edit undone.

const key = (win: Page, k: string) => win.keyboard.press(k);
const row = (win: Page, id: string) => win.getByTestId('timeline').locator(`[data-track="${id}"]`);
const captions = (win: Page, track = 'cc1') => row(win, track).locator('[data-testid="clip"]');
const sha = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');

/** UTF-16 (little end first), with its byte order mark. */
function utf16(text: string): Buffer {
  return Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, 'utf16le')]);
}

/** Western European (windows-1252): every letter here is in Latin-1, which it matches. */
function western(text: string): Buffer {
  return Buffer.from(text, 'latin1');
}

/** Each caption on a track, as [start, end, text]. */
async function cues(win: Page, track = 'cc1'): Promise<[number, number, string][]> {
  return captions(win, track).evaluateAll((els) =>
    els.map((e) => {
      const d = (e as HTMLElement).dataset;
      return [Number(d.at), Number(d.at) + Number(d.out) - Number(d.in), d.caption ?? ''] as [number, number, string];
    }),
  );
}

async function importCaptions(app: ElectronApplication, win: Page, file: string, start: 'start' | 'playhead' = 'start') {
  await answerDialogs(app, { open: [file], messageResponse: 0 });
  await menu(app, 'import-captions');
  const dialog = win.getByTestId('caption-import-dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByTestId(`caption-start-${start}`).check();
  await dialog.getByTestId('caption-import').click();
  await expect(dialog).toBeHidden();
}

async function goToFrame(win: Page, frame: number) {
  await win.getByTestId('show-timeline').click();
  await win.getByLabel('Position').fill(String(frame));
  await expect(win.getByTestId('timeline-screen')).toHaveAttribute('data-frame', String(frame));
}

/** The box round the preview's bright pixels (fractions of the frame), once it has settled; null when there are none. */
async function brightBox(win: Page): Promise<number[] | null> {
  await expect(win.getByTestId('timeline-screen')).toHaveAttribute('data-rate', '0');
  let last = '';
  for (let i = 0; i < 40; i++) {
    await win.waitForTimeout(60);
    const now = JSON.stringify(
      await win.evaluate(() => {
        const c = document.querySelector<HTMLCanvasElement>('[data-testid="timeline-canvas"]')!;
        const { width: w, height: h } = c;
        const d = c.getContext('2d')!.getImageData(0, 0, w, h).data;
        let x0 = w, y0 = h, x1 = -1, y1 = -1;
        for (let y = 0; y < h; y += 2)
          for (let x = 0; x < w; x += 2) {
            const k = (y * w + x) * 4;
            if ((d[k] + d[k + 1] + d[k + 2]) / 3 > 160) {
              x0 = Math.min(x0, x);
              x1 = Math.max(x1, x);
              y0 = Math.min(y0, y);
              y1 = Math.max(y1, y);
            }
          }
        return x1 < 0 ? null : [x0 / w, y0 / h, (x1 + 1) / w, (y1 + 1) / h];
      }),
    );
    if (now === last) return JSON.parse(now);
    last = now;
  }
  return JSON.parse(last);
}

test('caption files import with the right text and times, to the frame, and show in the preview; damaged files name their line', async ({}, info) => {
  test.setTimeout(180_000);
  const before = hashes(FIXTURES);
  const dir = tempDir();
  // UTF-16, with the blank lines between captions missing, overlapping times, emoji and Ω.
  const srt = path.join(dir, 'Film.en.srt');
  writeFileSync(
    srt,
    utf16('1\r\n00:00:01,000 --> 00:00:02,500\r\nPixelPhantΩ 🎬 <i>café</i>\r\n2\r\n00:00:02,000 --> 00:00:04,016\r\nOverlaps the <font color="red">first</font>\r\n\r\n3\r\n00:00:05,517 --> 00:00:07,000\r\nTwo lines\r\nof text\r\n'),
  );
  // Western European text, with WebVTT names, settings and a note.
  const vtt = path.join(dir, 'Film.fr.vtt');
  writeFileSync(vtt, western('WEBVTT\n\nNOTE written by hand\n\nun\n00:01.000 --> 00:02.000 line:10%\nÀ bientôt, café\n\n00:03.000 --> 00:04.000\n<b>Très</b> bien\n'));
  const damaged = path.join(dir, 'Damaged.srt');
  writeFileSync(damaged, '1\n00:00:01,000 --> 00:00:02,000\nFine\n\n2\n00:00:03,0O0 --> 00:00:04,000\nBroken\n');
  const files = [srt, vtt, damaged];
  const sums = Object.fromEntries(files.map((f) => [f, sha(f)]));

  const { app, win } = await launch(info.project.name);
  await newProject(win);

  // The SRT file: a new caption track, named from the file, in English, every time to the frame.
  await importCaptions(app, win, srt);
  await expect(captions(win)).toHaveCount(3);
  expect(await cues(win)).toEqual([
    // 1 s to 2 s: cut short where the next starts (they overlapped in the file).
    [30, 60, 'PixelPhantΩ 🎬 <i>café</i>'],
    // 2.000 s to 4.016 s: 60 to 120.48, so 120.
    [60, 120, 'Overlaps the first'],
    // 5.517 s is 165.51 frames: 166.
    [166, 210, 'Two lines\nof text'],
  ]);
  await expect(win.getByTestId('track-head').filter({ hasText: 'Film.en' })).toBeVisible();
  await expect(win.getByTestId('message')).toContainText('Added 3 captions');
  await expect(win.getByTestId('message')).toContainText('shortened');

  // The WebVTT file, from the playhead at 150: a second caption track, its accents read.
  await goToFrame(win, 150);
  await importCaptions(app, win, vtt, 'playhead');
  expect(await cues(win, 'cc2')).toEqual([
    [180, 210, 'À bientôt, café'],
    [240, 270, '<b>Très</b> bien'],
  ]);
  await expect(win.getByTestId('message')).toContainText('Western European');

  // A damaged file: a plain message naming the line, and nothing added.
  await answerDialogs(app, { open: [damaged], messageResponse: 0 });
  await menu(app, 'import-captions');
  await expect(win.getByTestId('message')).toContainText('Damaged.srt couldn\'t be imported. Line 6: the times');
  await expect(win.getByTestId('caption-import-dialog')).toBeHidden();
  await expect(win.getByTestId('track-caption')).toHaveCount(2);

  // In the preview: drawn over the picture at the bottom, inside the safe area; gone where there's none.
  await goToFrame(win, 40);
  const box = await brightBox(win);
  expect(box).not.toBeNull();
  expect(box![1]).toBeGreaterThan(0.7);
  expect(box![3]).toBeLessThanOrEqual(0.905);
  expect(box![0]).toBeGreaterThan(0.1);
  expect(box![2]).toBeLessThan(0.9);
  await goToFrame(win, 140);
  expect(await brightBox(win)).toBeNull();
  // At the top, when the track says so.
  await goToFrame(win, 40);
  await win.locator('[data-track-head="cc1"]').click({ button: 'right' });
  await win.getByTestId('menu-caption-style').click();
  await win.getByTestId('caption-place-top').click();
  const top = await brightBox(win);
  expect(top![1]).toBeGreaterThanOrEqual(0.095);
  expect(top![3]).toBeLessThan(0.3);
  // Hidden: not drawn.
  await win.locator('[data-track-head="cc1"]').getByTestId('track-hidden').click();
  expect(await brightBox(win)).toBeNull();
  await key(win, 'Control+z');
  expect(await brightBox(win)).not.toBeNull();

  // Undo takes each import off again.
  await win.getByTestId('timeline-screen').click();
  await key(win, 'Control+z');
  await key(win, 'Control+z');
  await expect(captions(win, 'cc2')).toHaveCount(0);

  for (const f of files) expect(sha(f)).toBe(sums[f]);
  expect(await blockedRequests(app)).toEqual([]);
  await closeApp(app);
  expect(hashes(FIXTURES)).toEqual(before);
});

test('captions are edited entirely by keyboard: add, type, Enter, Tab, move, trim, split, delete, undo', async ({}, info) => {
  test.setTimeout(180_000);
  const { app, win } = await launch(info.project.name);
  await newProject(win);
  await win.getByTestId('timeline-screen').click();

  // Ctrl+Shift+K: caption track 1 appears with an empty caption at the playhead, its text box ready.
  await key(win, 'Control+Shift+K');
  await expect(captions(win)).toHaveCount(1);
  await expect(win.getByTestId('caption-text')).toBeFocused();
  await win.keyboard.type('Hello there');
  await key(win, 'Shift+Enter');
  await win.keyboard.type('<b>friend</b>');
  await key(win, 'Enter');
  expect(await cues(win)).toEqual([[0, 60, 'Hello there\n<b>friend</b>']]);

  // Tab: a new caption after it, ready to type; Shift+Tab back.
  await key(win, 'Tab');
  await expect(captions(win)).toHaveCount(2);
  await expect(win.getByTestId('caption-text')).toBeFocused();
  await win.keyboard.type('This one is far too long to read in the two seconds it is on the screen for');
  await expect(captions(win).nth(1)).toHaveAttribute('data-reading', '2');
  await expect(win.getByTestId('caption-reading')).toContainText('letters a second');
  await key(win, 'Shift+Tab');
  await expect(win.getByTestId('caption-text')).toHaveValue('Hello there\n<b>friend</b>');

  // Escape: back to the caption on the timeline, where the clip keys work.
  await key(win, 'Escape');
  await expect(captions(win).first()).toBeFocused();
  // Alt+Right: a frame later (the next caption moves along to make room, as every clip does).
  await key(win, 'Alt+ArrowRight');
  expect((await cues(win))[0].slice(0, 2)).toEqual([1, 61]);
  // ] trims its end to the playhead; S splits it; Delete removes the selected caption.
  await goToFrame(win, 30);
  await win.getByTestId('timeline-screen').click();
  await captions(win).first().focus();
  await key(win, 'Enter');
  await key(win, 'BracketRight');
  expect((await cues(win))[0].slice(0, 2)).toEqual([1, 31]);
  await goToFrame(win, 15);
  await captions(win).first().focus();
  await key(win, 'Enter');
  await key(win, 's');
  await expect(captions(win)).toHaveCount(3);
  expect((await cues(win)).map((c) => c[2])).toEqual(['Hello there\n<b>friend</b>', 'Hello there\n<b>friend</b>', expect.stringContaining('far too long')]);
  await key(win, 'Escape');
  await captions(win).nth(1).focus();
  await key(win, 'Enter');
  // F2 types into the selected caption.
  await key(win, 'F2');
  await expect(win.getByTestId('caption-text')).toBeFocused();
  await key(win, 'Escape');
  await key(win, 'Delete');
  await expect(captions(win)).toHaveCount(2);

  // Every edit undoes, one at a time, back to an empty timeline; and redoes.
  const steps = ['delete', 'split', 'trim', 'move', 'text 2', 'add 2', 'text 1', 'add 1'];
  for (const _ of steps) await key(win, 'Control+z');
  await expect(captions(win)).toHaveCount(0);
  for (const _ of steps) await key(win, 'Control+y');
  await expect(captions(win)).toHaveCount(2);

  // Saved and opened again, exactly.
  const file = path.join(tempDir(), 'Captions.pphant');
  await answerDialogs(app, { saveAs: file, messageResponse: 0 });
  await menu(app, 'save-project-as');
  await expect(win.getByTestId('save-state')).toHaveText('All changes saved');
  const saved = await cues(win);
  await menu(app, 'close-project');
  await answerDialogs(app, { open: [file], messageResponse: 0 });
  await menu(app, 'open-project');
  await expect(captions(win)).toHaveCount(2);
  expect(await cues(win)).toEqual(saved);
  expect(JSON.parse(readFileSync(file, 'utf8')).version).toBe(11);

  expect(await blockedRequests(app)).toEqual([]);
  await closeApp(app);
});

/** The menu bar's items under a menu, as shown. */
const menuLabels = (app: ElectronApplication, top: string) =>
  app.evaluate(({ Menu }, t) => Menu.getApplicationMenu()!.items.find((i) => i.label === t)!.submenu!.items.filter((i) => i.type !== 'separator').map((i) => i.label), top);

/** Chooses an item in the menu bar, as a click on it does. */
async function choose(app: ElectronApplication, top: string, label: string) {
  await app.evaluate(
    ({ Menu, BrowserWindow }, [t, l]) => {
      const item = Menu.getApplicationMenu()!.items.find((i) => i.label === t)!.submenu!.items.find((i) => i.label === l)!;
      item.click(undefined, BrowserWindow.getAllWindows()[0], undefined as never);
    },
    [top, label],
  );
}

test('the Captions menu has every way to add captions, and each one works; a drop that is turned down says why', async ({}, info) => {
  test.setTimeout(120_000);
  const { app, win } = await launch(info.project.name);
  // docs/Plan_PreviewCopyFixes.md: one menu for captions, between Edit and Help.
  expect(await app.evaluate(({ Menu }) => Menu.getApplicationMenu()!.items.map((i) => i.label))).toEqual(['&File', '&Edit', '&Captions', '&Help']);
  expect(await menuLabels(app, '&Captions')).toEqual(['&Add a caption', '&Import captions…', '&Make captions from speech…', '&Export captions…']);
  expect((await menuLabels(app, '&File')).filter((l) => /caption/i.test(l))).toEqual([]);

  // Without a project, it says what to do first.
  await choose(app, '&Captions', '&Add a caption');
  await expect(win.getByTestId('message')).toContainText('Create or open a project first, then add captions to it.');

  await newProject(win);
  await expect(win.getByText('Captions: the Captions menu.')).toBeVisible();
  // Add a caption: one at the playhead, its text box open, as Ctrl+Shift+K.
  await choose(app, '&Captions', '&Add a caption');
  await expect(captions(win)).toHaveCount(1);
  await expect(win.getByTestId('caption-text')).toBeFocused();
  await key(win, 'Escape');

  // Make captions from speech: from the timeline's mix, or, with a sound clip selected, that clip.
  await choose(app, '&Captions', '&Make captions from speech…');
  const speech = win.getByTestId('speech-dialog');
  await expect(speech.getByTestId('speech-mix')).toBeChecked();
  await expect(speech.getByTestId('speech-clip')).toHaveCount(0);
  await speech.getByRole('button', { name: 'Cancel' }).click();
  await win.getByRole('tab', { name: /Project media/ }).click();
  await importFiles(app, win, [path.join(FIXTURES, 'w-speech.wav')]);
  const media = win.getByTestId('media-list').locator('[data-name="w-speech.wav"]');
  await expect(media).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
  await dragOntoTimeline(win, media.locator('.pp-media-main'), 0, (await row(win, 'a1').boundingBox())!.y - (await win.getByTestId('timeline').boundingBox())!.y + 20);
  const sound = row(win, 'a1').getByTestId('clip');
  await expect(sound).toHaveCount(1);
  await sound.click();
  await choose(app, '&Captions', '&Make captions from speech…');
  await expect(speech.getByTestId('speech-clip')).toBeChecked();
  await speech.getByRole('button', { name: 'Cancel' }).click();

  // Import and Export captions open their windows.
  await answerDialogs(app, { open: [path.join(FIXTURES, 'v-captions.en.srt')], messageResponse: 0 });
  await choose(app, '&Captions', '&Import captions…');
  await expect(win.getByTestId('caption-import-dialog')).toBeVisible();
  await win.getByTestId('caption-import-dialog').getByRole('button', { name: 'Cancel' }).click();
  await choose(app, '&Captions', '&Export captions…');
  await expect(win.getByTestId('caption-export-dialog')).toBeVisible();
  await key(win, 'Escape');
  await expect(win.getByTestId('caption-export-dialog')).toHaveCount(0);

  // A drop on a locked track says why nothing happened.
  await win.locator('[data-track-head="a1"]').getByTestId('track-lock').click();
  await expect(row(win, 'a1')).toHaveAttribute('data-locked', 'true');
  await dragOntoTimeline(win, media.locator('.pp-media-main'), 30, (await row(win, 'a1').boundingBox())!.y - (await win.getByTestId('timeline').boundingBox())!.y + 20);
  await expect(win.getByTestId('message')).toContainText('is locked, so nothing can be added to it.');
  await expect(sound).toHaveCount(1);
  expect(await blockedRequests(app)).toEqual([]);
  await closeApp(app);
});
