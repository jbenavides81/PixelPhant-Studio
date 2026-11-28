# Manual test: stop 2g, preview copies

About 20 minutes, in trial mode. You'll watch preview copies being made for 4K footage, scrub with them, check the export still uses your own files, clear the cache, and try the preview quality.

Each step says what to do, then **what you should see**. If something doesn't match, note the step number and what you saw.

## What you agreed to for this stop

From [the Phase 2 plan](../Plan_Phase2.md) (section 2.7), approved with "go" on 2026-11-24, and my report on this stop:

- **Preview copies are smaller copies of a video** (half size, 1920 × 1080 for 4K), made in the background, **used only for the preview** (section 2.7).
- **They have a keyframe every 10 frames,** so scrubbing is quick (section 2.7).
- **The export always uses your original files** (section 2.7).
- **They're made automatically for footage bigger than 1080p,** which you can turn off in Settings; **Make preview copy** in Project media makes one for any file (section 2.7).
- **They're kept in the app's cache folder,** counted in the cache limit. **Clear cache** deletes them, and they're made again when needed. A project never depends on them (section 2.7).
- **A Preview quality setting under the preview: Full, Half or Quarter.** Lower is smoother on slower PCs; it never changes the export (section 2.7).
- **Project media shows a copy's progress, and "Preview copy ready"** (section 2.7).
- **Your footage is only read.** Copies are new files in the cache, never next to your footage (section 2.7).
- **The preview plays the sound from your original file,** and only the picture from the copy (my decision: a copy keeps no sound, so it's smaller and quicker to make).
- **A copy is never made bigger than the original:** a 1080p file's copy stays 1080p, with the quick keyframes (my decision).
- **The preview quality is remembered,** like the preview volume (my decision).

## Checklist

Tick these off as you go; the step numbers are below.

- [ ] 4K footage gets a preview copy by itself, with its progress shown (step 3)
- [ ] 1080p footage doesn't, but has Make preview copy (step 4)
- [ ] Scrubbing 4K is quick with the copy (step 6)
- [ ] The copy shows the same frames as the original (step 7)
- [ ] The export uses the original (step 8)
- [ ] Clear cache removes the copy, and it's made again (step 9)
- [ ] Turning it off in Settings stops copies being made by themselves (step 10)
- [ ] Preview quality: Half and Quarter look softer; the export doesn't change (steps 11 and 12)
- [ ] Your footage folder has no new files (step 13)

## Setup

In a terminal in the `PixelPhant-Studio` folder:

```bash
npm run fixtures
```
```bash
npm run trial:reset
```
```bash
npm run trial
```

1. Press **Ctrl+N** and choose **1080p, 30 frames a second**.
2. If you have some 4K footage of your own, use it too: it shows the difference best. The steps use the test file `d-4k30.mp4`, which is only 3 seconds long.

## 1. Copies being made (about 6 minutes)

3. Press **Ctrl+I** and choose `d-4k30.mp4` and `a-1080p30.mp4` from `tests\fixtures\out` (and your own 4K file, if you have one). **Under `d-4k30.mp4`, "Making a preview copy…" with a percentage, then "Preview copy ready". Your own 4K file does the same, more slowly.**
4. Look at `a-1080p30.mp4`. **No copy line, but a Make preview copy button under it.** Click it. **It makes one too, then says Preview copy ready.**
5. Drag `d-4k30.mp4` onto **Video 1** (and your own 4K file after it).
6. Drag along the scrub bar under the preview, back and forth, quickly. **The picture keeps up, as it does with 1080p.**
7. Step through with the **arrow keys**. **The frame numbers go up one at a time (3000, 3001…), the same as the file's own.**

## 2. The export and the cache (about 8 minutes)

8. Press **Ctrl+E** and export. Play the file. **It's sharp, full 1080p from your 4K original, not from the copy.** (With your own 4K footage, compare a fine detail with the preview at Full quality: the export is at least as sharp.)
9. Go to **Settings**. **Under Autosave and cache: "Keep thumbnails, waveforms and preview copies up to", the switch for making preview copies by themselves, and how much the cache holds.** Click **Clear cache**. **"The cache is empty."** Go back to the project. **The preview still works, and the copies are made again ("Making a preview copy…", then ready).**
10. In **Settings**, untick **Make preview copies of footage bigger than 1080p by themselves**, and click **Clear cache** again. Go back to the project. **No copy is made this time; `d-4k30.mp4` has a Make preview copy button.** Tick the switch again.

## 3. Preview quality (about 4 minutes)

11. Next to the timecode under the preview, choose **Half**, then **Quarter**. **The picture gets softer each time, and playing is smoother on a slow PC.** Choose **Full**. **Sharp again.**
12. Choose **Quarter**, export again, and play the file. **It's as sharp as before: the preview quality never changes the export.** Close the app and start it again (`npm run trial`). **The preview quality is still Quarter.** Set it back to **Full**.
13. Open the `tests\fixtures\out` folder in File Explorer. **No new files next to the test media: copies are only in the app's cache.**

Close the app, and run `npm run trial:reset`.

Note anything that didn't match, with the step number. When you're happy, reply "commit 2g".
