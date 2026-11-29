# Manual test: stop 3d, caption tracks

About 25 minutes, in trial mode. You'll import caption files (ordinary and awkward ones), look at them in the preview, change a caption track's style, and type and edit captions using only the keyboard.

Each step says what to do, then **what you should see**. If something doesn't match, note the step number and what you saw.

## What you agreed to for this stop

From [the Phase 3 plan](../Plan_Phase3.md) (sections 3.1 to 3.3, 6.1 and 6.3, and section 10), approved with "go" on 2026-11-28:

- **Caption tracks below the sound tracks, up to 4, one for each language**, each with a name, a language, Lock and Hide (section 3.1, question 7).
- **A caption is a clip with text.** It moves, trims and splits like any other clip, and snaps to the cuts. Dropping one onto another never covers it (section 3.1).
- **Ctrl+Shift+K adds a caption at the playhead, ready to type; Enter in the text box, then Tab, goes on to the next one** (section 3.1).
- **Reading speed marks:** more than 20 letters a second, or a line over 42 letters, gets a small mark and a note. Nothing is changed for you (section 3.1).
- **Import captions** (in File, or by dragging the file onto the timeline): SRT, and WebVTT too, onto a new caption track, from the start of the timeline or the playhead (section 3.2, question 8).
- **UTF-8 and UTF-16 are read as they are; Windows' Western European encoding is read with a note.** Bold and italic are kept; other markup is removed with a note. Times are rounded to the nearest frame. A damaged file gets a plain message naming the line (section 3.2).
- **One style for each caption track**, drawn by the same code as titles: font, weight, size, colour, outline and box; bottom centre inside the safe area for text, or the top (section 3.3).
- **Project format version 11**; older projects open unchanged (section 6.1). Caption files are only read, with a 10 MB limit (section 6.3).
- **Exporting captions is the next stop (3e).** Until then they show in the preview only.

My decisions, within the plan:

- **Typing keys:** Enter ends the caption, Shift+Enter starts a second line, Tab goes on to the next caption (or adds one at the playhead when there's none after it), Shift+Tab goes back, Escape returns to the caption on the timeline, and F2 types into the selected caption (my decision: the plan said "Enter, then Tab").
- **A new caption is 2 seconds long, or shorter if the next caption starts sooner.** If the playhead is inside a caption, it goes straight after it. Nothing else moves, on any track (my decision: so typing along with the video never pushes your footage).
- **Overlapping captions in a file:** the earlier one is cut short to end where the next starts; two starting on the same frame become one caption (my decision: captions on a track never overlap).
- **The track's name comes from the file name, and so does its language** when the name ends in a code such as `.fr.srt` (my decision). The language list has 18 common languages.
- **The usual style:** Inter Semibold, 48 pixels high in a 1080p frame, white, on a black box at 60% behind each line, at the bottom (my decision). Bold parts are three weights heavier.
- **A line too wide for the safe area is broken between words** in the preview (my decision).
- **A third reading mark:** more than two lines also gets a mark, as the plan says captions have two lines at most (my decision). Letters are counted with spaces, but not the `<b>` and `<i>` marks or line breaks.
- **The style is in the track's menu, under Caption style and language,** and also shows under a selected caption in the Clip tab. A locked caption track's style can't be changed either (my decision).
- **The scopes leave captions out**, because they're for judging the picture's colour (my decision).
- **Notes about a file** (its encoding, what was left out, what was shortened) are under Details in the message after importing (my decision).

## Checklist

Tick these off as you go; the step numbers are below.

- [ ] Importing an SRT file: a new track, five captions at the right times (steps 2 and 3)
- [ ] The notes say what was shortened and left out (step 2)
- [ ] A reading speed mark on the caption that's too brief, with a note saying why (step 3)
- [ ] Captions in the preview, at the bottom, with Ω, the emoji and the slanted words (step 4)
- [ ] WebVTT in the Western European encoding, from the playhead, in French (step 5)
- [ ] UTF-16 reads the same as UTF-8 (step 6)
- [ ] A damaged file names its line, and nothing is added (step 7)
- [ ] The track's style: top, size, outline, box; and Hide (steps 8 and 9)
- [ ] Typing captions by keyboard: Ctrl+Shift+K, Shift+Enter, Enter, Tab, Shift+Tab, Escape (step 10)
- [ ] Moving, trimming, splitting and deleting by keyboard, and every step undone (step 11)
- [ ] Dropping a caption file on the timeline (step 12)
- [ ] Saved and opened again exactly (step 13)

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

1. Press **Ctrl+N** and choose **1080p, 30 frames a second**. Press **Ctrl+I**, choose `a-1080p30.mp4` from `tests\fixtures\out`, and drag it onto the start of **Video 1**.

## 1. Importing (about 10 minutes)

2. Choose **File > Import captions** (or press **Ctrl+Shift+I**) and pick `v-captions.en.srt` from `tests\fixtures\out`. **A small window says "5 captions", and asks where they start.** Leave **The start of the timeline** chosen and click **Import**. **A new track, v-captions.en, appears below Sound 1 with five captions on it.** Open **Details** in the message at the top: **it says one caption overlapped the next and was shortened, and that a colour and a position code were left out.**
3. Click each caption in turn and look at the times in the **Clip** tab. **They should be:**
   - 00:00:00:15 to 00:00:02:06, "PixelPhantΩ Studio 🎬" and "caption test" on two lines (it was cut short where the next one starts);
   - 00:00:02:06 to 00:00:04:00, "This one overlaps the first";
   - 00:00:04:15 to 00:00:06:15, "The blank line after this is missing";
   - 00:00:06:15 to 00:00:07:00, "This one is on screen far too briefly to read";
   - 00:00:08:00 to 00:00:09:15, "Colour and position left out".

   **The fourth one has a small warning mark on the timeline.** Hover over it: **a note says it's on screen too briefly for its words.** With it selected, **the Clip tab says the same, in a box headed "This caption may be hard to read".**
4. Put the playhead about 1 second in. **In the preview, at the bottom in the middle: "PixelPhantΩ Studio 🎬" and, below it, "caption test" in slanted letters, white on a dark box.** Put the playhead at about 4 seconds 5 frames (between the second and third captions): **no caption shows.**
5. Put the playhead at 5 seconds. Import `v-captions.fr.vtt` and choose **The playhead** this time. **A second caption track, v-captions.fr, appears, with captions from 00:00:06:00 to 00:00:08:00 and 00:00:09:00 to 00:00:11:00.** Their text is **"À bientôt, café crème"** and **"Très bien, déjà vu"** with "Très" in bold. **Details says the file was read as Western European text.** Right-click its track header and choose **Caption style and language…**: **Language says French.**
6. Import `v-captions-utf16.srt`, from the start. **A third caption track with the same five captions and text as v-captions.en.** Press **Ctrl+Z**: **that track goes.**
7. Import `v-captions-damaged.srt`. **A message says it couldn't be imported, and names line 6: the times "00:00:03,0O0 --> 00:00:04,000" can't be read. No track is added.**

## 2. The track's style (about 5 minutes)

8. Right-click the **v-captions.en** track header and choose **Caption style and language…**. Put the playhead 1 second in again. In the Clip tab, click **Top**: **the caption moves to the top of the preview, inside the safe area** (turn on the safe-areas button under the preview to see the inner line). Set **Size** to 72: **bigger letters.** Tick **A line around the letters**, and untick **A box behind each line**: **white letters with a black line round them, no box.** Press **Ctrl+Z** a few times: **each change goes back, one at a time.**
9. Click the eye button on the **v-captions.en** track header: **its caption disappears from the preview.** Click it again: **it comes back.**

## 3. Typing captions by keyboard (about 8 minutes)

Use only the keyboard from here to the end of step 11.

10. Click an empty part of the timeline. Press **Down arrow** until the playhead is at the end of the last English caption, 00:00:09:15 (Up and Down jump between clip edges), then **Right arrow** five times, to 00:00:09:20. Press **Ctrl+Shift+K**. **A new caption appears on v-captions.en at the playhead, and its text box in the Clip tab is ready to type.** Type `Typed by hand`, press **Shift+Enter**, type `<b>second line</b>`, then press **Enter**. **The preview shows two lines, the second in bold.** Press **Tab**: **another new caption is added straight after it, ready to type.** Type `Another one`. Press **Shift+Tab**: **back to the first, with its text in the box.** Press **Escape**: **the caption on the timeline has the keyboard (its outline shows).**
11. With that caption selected:
    - press **Alt+Right arrow**: **it moves one frame later;**
    - put the playhead in the middle of it and press **]**: **its end is trimmed to the playhead;**
    - move the playhead back into it and press **S**: **it's split in two, both with the same text;**
    - press **Delete**: **the selected half goes;**
    - press **Tab** until the other half has the keyboard (its outline shows), press **Enter** to select it, then press **F2**: **its text box takes the keyboard again;** press **Escape**.

    Now press **Ctrl+Z** over and over: **each of those steps goes back, one at a time, until the captions you typed are gone.** Press **Ctrl+Y** to bring them back.

## 4. Dropping, saving and reopening (about 2 minutes)

12. Drag `v-captions.en.srt` from File Explorer onto the timeline. **The same small window asks where they start;** choose either and click **Import**. **A new caption track appears.** Press **Ctrl+Z**.
13. Save the project (**Ctrl+S**), close it (**Ctrl+W**) and open it again. **The caption tracks, their captions, styles and languages are exactly as they were.**

Close the app, and run `npm run trial:reset`.

Note anything that didn't match, with the step number. When you're happy, reply "commit 3d".
