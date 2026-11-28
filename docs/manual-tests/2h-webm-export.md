# Manual test: stop 2h, WebM exports

About 20 minutes, in trial mode. You'll export the same timeline as MP4, WebM with VP9 and WebM with AV1, and check each file plays, looks and sounds right.

Each step says what to do, then **what you should see**. If something doesn't match, note the step number and what you saw.

## What you agreed to for this stop

From [the Phase 2 plan](../Plan_Phase2.md) (section 2.8 and its measurements), approved with "go" on 2026-11-24, and my report on this stop:

- **WebM with VP9 video and Opus sound:** plays in web browsers and is free of patent fees (section 2.8).
- **WebM with AV1 video and Opus sound:** smaller files than VP9 at the same quality, but slower to make (section 2.8).
- **Both are made on the processor** on this PC, because its graphics card doesn't offer them through Electron (section 2.8; measured in section 3).
- **The same presets as MP4:** the project's own size, 1080p30, 1080p60 and 4K30 (section 2.8).
- **The default stays MP4** (H.264 and AAC), which plays everywhere (section 2.8).
- **The HEVC preset stays MP4-only** (my decision: HEVC doesn't go in WebM).
- **VP9 uses 70% of H.264's bitrate and AV1 50%,** for about the same quality, and Opus 160 kbit/s (my decision, from how efficient each codec is).
- **The file's name follows the kind of file:** switching to WebM changes `.mp4` to `.webm` (my decision).
- **Where another PC's graphics card does offer VP9 or AV1, it's used** (my decision, as for H.264).

## Checklist

Tick these off as you go; the step numbers are below.

- [ ] The Export dialog has Kind of file, with MP4 chosen (step 3)
- [ ] Choosing WebM changes the name to .webm, and hides the HEVC preset (step 4)
- [ ] Back to MP4 changes it back (step 5)
- [ ] A VP9 WebM exports, shows the time left, and says it was made on the processor (step 6)
- [ ] It plays in a web browser and in the Windows media player, looking and sounding right (step 7)
- [ ] An AV1 WebM exports too, a little slower (step 8)
- [ ] The AV1 file is smaller than the VP9 one (step 9)
- [ ] Change… in the dialog offers WebM files when WebM is chosen (step 10)
- [ ] Cancel leaves nothing behind (step 11)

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

1. Press **Ctrl+N** and choose **1080p, 30 frames a second**. Press **Ctrl+I** and choose `n-beeps.mp4` and `a-1080p30.mp4` from `tests\fixtures\out`.
2. Drag `n-beeps.mp4` onto **Video 1** at the start, and `a-1080p30.mp4` straight after it. Press **Ctrl+S** and save the project as `Formats` somewhere easy to find, such as your Desktop.

## 1. The Export dialog (about 4 minutes)

3. Press **Ctrl+E**. **A section "Kind of file": MP4 (chosen), WebM with VP9, and WebM with AV1, each with a word on what it's good for. The file is `Formats.mp4`.**
4. Choose **WebM: VP9 video and Opus sound**. **The file becomes `Formats.webm`. The 4K HEVC preset (if your PC offered it) is gone. The line under the name says it's made on the processor.**
5. Choose **MP4** again. **Back to `Formats.mp4`, and the HEVC preset is back (if offered).**

## 2. Exporting (about 12 minutes)

6. Choose **WebM: VP9**, and click **Export**. **A progress bar, the frame it's on, and the time left. It finishes in a few seconds: "Exported Formats.webm", made on the processor.** Click **Show in folder**.
7. Open `Formats.webm` in a web browser (drag it onto a browser window), and in the Windows media player. **The frame numbers count up, the beeps come once a second as the numbers reach a whole second (6000, 6030…), then the second clip plays with its tone.**
8. Press **Ctrl+E**, choose **WebM: AV1**, and click **Export**. **You're asked before `Formats.webm` is replaced: choose Replace. It takes a little longer than VP9.** Play it. **The same as the VP9 one.**
9. Rename the AV1 file to `Formats AV1.webm`, export the VP9 one again, and compare their sizes in File Explorer. **The AV1 file is smaller.**
10. Press **Ctrl+E**, choose **WebM: VP9**, and click **Change…**. **Windows' Save dialog offers "WebM video" files.** Type a name without an extension and save. **The name gets `.webm` added.** Click **Cancel** in the Export dialog.
11. Press **Ctrl+E**, choose **WebM: AV1** and **4K, 30 frames a second**, click **Export**, then **Cancel the export** straight away. **"The export was cancelled. Nothing was saved." No `.webm.partial` file is left in the folder.**

Close the app, and run `npm run trial:reset`.

Note anything that didn't match, with the step number. When you're happy, reply "commit 2h".
