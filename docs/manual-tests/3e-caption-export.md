# Manual test: stop 3e, exporting captions

About 20 minutes, in trial mode. You'll export a video with captions burned into the picture and as a separate `.srt` file, check both in a video player and in Notepad, then export captions on their own as SRT and WebVTT.

Each step says what to do, then **what you should see**. If something doesn't match, note the step number and what you saw.

## What you agreed to for this stop

From [the Phase 3 plan](../Plan_Phase3.md) (section 3.4, and section 10, question 9), approved with "go" on 2026-11-28:

- **The Export dialog gets a Captions choice:** none, **burned in** (the chosen caption track drawn into the picture, so it shows everywhere and can't be turned off), or **as a separate file** (an `.srt` file next to the video, with the same name, such as `My film.srt`).
- **Burned in and the separate file can both be chosen at once.**
- **The separate file has the video's safety:** written as `.partial` and renamed at the end, and asked about before replacing a file that's there.
- **File > Export captions** writes a caption track as `.srt` or `.vtt`, without making a video.
- **Captions inside the video file** (a track viewers turn on and off) wait for a later stop, until it's checked which players show them.

My decisions, within the plan:

- **The Captions part only shows when there are captions.** It offers one caption track at a time. At first it's the first caption track shown in the preview, with **As a separate file** ticked and **Burned into the picture** not, because the file leaves the picture as it is (my decision: the plan said "none" is the default only when there are no captions).
- **A hidden caption track can still be chosen,** and the list says it's hidden in the preview (my decision: choosing it is a clear enough wish).
- **Burned-in captions are drawn by the same code as the preview,** so they're in the same place and style, at any export size.
- **SRT files are UTF-8 with a byte order mark and Windows line ends** (my decision: Windows programs and older players need the mark to read Ω, accents and emoji). **WebVTT files are UTF-8**, with `&`, `<` and `>` written the way WebVTT requires.
- **Times are written to the thousandth of a second,** from the start of the timeline, so importing the file again puts every caption on the same frame (my decision).
- **Bold and slanted text is kept** in both formats. Empty captions and empty lines are left out, because a blank line ends a caption in both formats.
- **File > Export captions starts with the project's name and the track's language,** such as `My film.en.srt`, so players can tell which language it is (my decision). Its shortcut is **Ctrl+Shift+E** (my decision).
- **The export's length doesn't change:** it's as long as the timeline, captions included, as in stop 3d.

## Checklist

Tick these off as you go; the step numbers are below.

- [ ] The Export dialog's Captions part, and the name of the caption file (step 2)
- [ ] Burned into the picture: in a video player, where and when the preview shows them (steps 3 and 4)
- [ ] The separate `.srt` file: in Notepad, the right times and text (step 5)
- [ ] The `.srt` file shown by a video player (step 6)
- [ ] Asked before replacing a caption file, and Cancel keeps it (step 7)
- [ ] Reading the exported file back puts every caption on the same frame (step 8)
- [ ] A hidden caption track can still be burned in (step 9)
- [ ] File > Export captions, as WebVTT and SRT (steps 10 and 11)
- [ ] With no captions, a plain message (step 12)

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

1. Press **Ctrl+N** and choose **1080p, 30 frames a second**. Press **Ctrl+I**, choose `a-1080p30.mp4` from `tests\fixtures\out`, and drag it onto the start of **Video 1**. Press **Ctrl+Shift+I**, pick `v-captions.en.srt`, leave **The start of the timeline** chosen and click **Import**. Do the same with `v-captions.fr.vtt`, also from the start. Save the project (**Ctrl+S**) as `Caption test` in a folder of your choice, such as Documents.

## 1. Exporting with captions (about 10 minutes)

2. Press **Ctrl+E**. **Below "Size and frame rate" there's a Captions part:**
   - **Caption track** says **v-captions.en (English)**; its list also has **v-captions.fr (French)**;
   - **Burned into the picture** isn't ticked;
   - **As a separate file, Caption test.srt** is ticked.

   Tick **Burned into the picture** and click **Export**. **When it's done: "Exported Caption test.mp4 and its captions, Caption test.srt."** Click **Show in folder**: **both files are there, side by side, and no `.partial` file.**
3. Open `Caption test.mp4` in a video player (Windows' Media Player, say). If the player offers captions or subtitles, turn them off for now. **The English captions are in the picture, at the bottom in the middle, white on a dark box, as in the preview:**
   - from about half a second: "PixelPhantΩ Studio 🎬", and "caption test" in slanted letters below it;
   - then "This one overlaps the first", "The blank line after this is missing", and the brief one;
   - "Colour and position left out" from 8 seconds.

   **No French captions are in the picture.**
4. Back in the app, put the playhead at 1 second, then 5 seconds. Pause the player at the same moments. **The captions are in the same place and the same size in both.**
5. Open `Caption test.srt` in Notepad. **Five numbered captions,** with a blank line after each:
   - `00:00:00,500 --> 00:00:02,200`, then "PixelPhantΩ Studio 🎬" and `<i>caption test</i>` on two lines;
   - `00:00:02,200 --> 00:00:04,000`, "This one overlaps the first";
   - `00:00:04,500 --> 00:00:06,500`, "The blank line after this is missing";
   - `00:00:06,500 --> 00:00:07,000`, "This one is on screen far too briefly to read";
   - `00:00:08,000 --> 00:00:09,500`, "Colour and position left out".

   **Ω and the emoji read correctly.** Close Notepad without saving.
6. Export again (**Ctrl+E**), this time **without** **Burned into the picture**. **The dialog warns that a caption file with this name is already there, and that you'll be asked before it's replaced.** Click **Export**, then **Replace** for the video and again for **Caption test.srt**. Open `Caption test.mp4` in the player and turn its captions on (in Media Player, the captions button; if it doesn't find the file by itself, choose `Caption test.srt` from its captions menu). **The same captions show, drawn by the player this time. With captions off, the picture has none.**
7. Press **Ctrl+E** and click **Export**. When it asks about replacing `Caption test.mp4`, click **Replace**; when it asks about **Caption test.srt**, click **Cancel**. **The export doesn't start, and nothing in the folder changes** (the `.srt` file's date and time are as they were).
8. Close the dialog. Import `Caption test.srt` from that folder (**Ctrl+Shift+I**), from the start. **A new caption track, Caption test, with five captions at exactly the same places as v-captions.en, and the same text.** Click the first caption on each track and compare the times in the Clip tab: **00:00:00:15 to 00:00:02:06 on both.** Press **Ctrl+Z**.
9. Click the eye button on the **v-captions.en** track header to hide it. Press **Ctrl+E**. **Caption track now starts on v-captions.fr (French); v-captions.en is still in the list, as "v-captions.en (English), hidden in the preview".** Close the dialog with **Cancel**, and click the eye button again.

## 2. Exporting captions on their own (about 5 minutes)

10. Press **Ctrl+Shift+E** (or **File > Export captions**). **A small window: Caption track (v-captions.en, English), "5 captions. Bold and slanted text is kept.", and Kind of file with SRT chosen.** Choose **v-captions.fr (French)** and **WebVTT (.vtt)**, then click **Export…**. **Windows' Save dialog suggests `Caption test.fr.vtt`.** Save it next to the video. **"Exported Caption test.fr.vtt."** Open it in Notepad: **it starts with `WEBVTT`, then a blank line, then:**
    - `00:00:01.000 --> 00:00:03.000`, "À bientôt, café crème";
    - `00:00:04.000 --> 00:00:06.000`, `<b>Très</b> bien, déjà vu`.

    **The accents read correctly.**
11. Press **Ctrl+Shift+E** again, leave **v-captions.en** and **SRT**, and click **Export…**. **It suggests `Caption test.en.srt`.** Save it, and open it in Notepad: **the same five captions as in step 5.**
12. Press **Ctrl+N** for a new project (choose not to save if asked) and press **Ctrl+Shift+E**. **"There are no captions to export", with only a Close button.**

Close the app, and run `npm run trial:reset`. Delete the files you exported if you don't want them.

Note anything that didn't match, with the step number. When you're happy, reply "commit 3e".
