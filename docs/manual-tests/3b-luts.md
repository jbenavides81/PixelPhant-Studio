# Manual test: stop 3b, LUTs

About 20 minutes, in trial mode. You'll import LUTs, put them on a clip and a whole track, change their strength and order, try damaged LUT files, move a LUT so it goes offline, find it again, and export.

Each step says what to do, then **what you should see**. If something doesn't match, note the step number and what you saw.

## What you agreed to for this stop

From [the Phase 3 plan](../Plan_Phase3.md) (section 2.2, and section 10), approved with "go" on 2026-11-28:

- **Import a LUT like media,** with Ctrl+I or by dragging a `.cube` file in; LUTs are listed in Project media under their own heading, **LUTs** (section 2.2).
- **Put one on a clip or a whole video track** by dragging it there, or choosing it in the Colour part (section 2.2, and question 3).
- **Strength,** from 0 to 100% (section 2.2).
- **After the clip's other colour settings,** with a switch to put it first, for camera LUTs (question 4).
- **3D LUTs up to 65 × 65 × 65, and 1D LUTs up to 65,536 points;** damaged, too big or not-a-LUT files get a plain message (section 2.2).
- **The project points at the LUT file** rather than copying it in; a moved LUT shows as offline with Find file, the clip is drawn without it until it's found, and exporting waits for it (question 5).
- **Dropped where there's no clip, a LUT goes on all of that video track** (my decision: there's nothing else for it to go on there).
- **A look keeps the LUT; Put back takes it off with everything else; Copy colour copies it** (my decision: looks only set the numbers, as agreed in 3a).
- **Removing a LUT from the project takes it off the clips and tracks it's on, without asking,** as one undo step (my decision: no clip is lost, and Ctrl+Z puts it all back).
- **A 3D LUT is mixed smoothly between its points by the graphics card, at 16-bit precision; a 1D LUT is read point by point at full precision** (my decision: both stay within one step in 255 of the maths).

## Checklist

Tick these off as you go; the step numbers are below.

- [ ] LUTs import, under their own heading, with their kind and size (step 3)
- [ ] Damaged LUT files are refused with plain messages (step 4)
- [ ] A LUT chosen in the Colour part, and its strength (steps 5 and 6)
- [ ] Before or after the other colour settings (step 7)
- [ ] A 1D LUT (step 8)
- [ ] Looks keep the LUT, Put back takes it off (step 9)
- [ ] A LUT dragged onto a clip, and onto a whole track (steps 10 and 11)
- [ ] Insert doesn't place a LUT as a clip (step 12)
- [ ] A moved LUT is offline, exporting waits, and Find file links it again (steps 13 to 16)
- [ ] The export looks like the preview (step 17)
- [ ] Removing a LUT takes it off, and Ctrl+Z puts it back (step 18)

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

1. Make a folder called `Looks` on your Desktop, and copy `n-warm.cube` from `tests\fixtures\out` into it.
2. In the app, press **Ctrl+N** and choose **1080p, 30 frames a second**. Press **Ctrl+I** and choose `a-1080p30.mp4`, `k-red.png` and `o-curve-1d.cube` from `tests\fixtures\out`. Press **Ctrl+I** again and choose `n-warm.cube` from your `Looks` folder. Drag `a-1080p30.mp4` onto **Video 1** at the start, and `k-red.png` straight after it.

## 1. Importing (about 3 minutes)

3. Look at **Project media**. **Under the files is a heading, LUTs, with `o-curve-1d.cube` ("1D LUT, 1,024 points") and `n-warm.cube` ("3D LUT, 33 × 33 × 33"), each with a cube picture. The count says 5 files.**
4. Press **Ctrl+I** and choose `q-cut-short.cube`, `r-utf16.cube` and `s-huge.cube` from `tests\fixtures\out`. **"3 files were not added."** Click **Details**. **One is cut short or damaged, one is in a text encoding the app can't read (UTF-16), and one is too big. The app carries on as normal.**

## 2. In the Colour part (about 6 minutes)

5. Click `a`'s picture clip, put the playhead about one second in, open the **Clip** tab and scroll down to **LUT** (under the wheels). Choose `n-warm.cube`. **The picture gets warmer and a little lifted. Strength (100%) and "Before the other colour settings" appear.**
6. Drag **Strength** down to about 30. **The look gets weaker; at 0 it's as it was.** Double-click it. **Back to 100.**
7. Set **Exposure** to `1`. Then tick **Before the other colour settings**. **The picture changes a little: the LUT now works on the picture before it's brightened.** Untick it, and double-click **Exposure**.
8. Choose `o-curve-1d.cube` under **LUT**. **A strong purple look (red brighter, green darker, blue turned round).**
9. Click **Black and white**. **The LUT stays chosen, and the picture is grey with the LUT's look on top.** Click **Put back**. **Everything is gone, the LUT too: LUT says None.**

## 3. Dragging (about 3 minutes)

10. Open **Project media** and drag `n-warm.cube` onto the `k-red.png` clip on the timeline. **While you drag, an outline goes round the clip under the pointer. On dropping: "n-warm.cube is on the clip." Put the playhead on it: the red is warmer.**
11. Drag `o-curve-1d.cube` onto **Video 1** to the right of the clips, where there's nothing. **The outline runs along the whole track. "o-curve-1d.cube is on all of Video 1." Both clips take on the purple look, on top of their own.** Press **Ctrl+Z**. **The track's LUT is gone in one step.** Press **Ctrl+Y**.
12. Click `n-warm.cube` in Project media, click the timeline, and press **Insert**. **A message: a LUT isn't a clip. Nothing is added to the timeline.**

## 4. A moved LUT (about 5 minutes)

13. Press **Ctrl+S** and save the project on your Desktop. Close the project (**File > Close project**).
14. In File Explorer, rename `Looks\n-warm.cube` to `renamed look.cube`. Open the project again. **`n-warm.cube` shows as offline, with Find file. The red clip is drawn without it (plain red). In the Clip tab, under LUT, a warning says its file isn't there.**
15. Press **Ctrl+E**. **The export window lists `n-warm.cube` as missing, and Export can't be pressed.** Close it.
16. Click **Find file…** on `n-warm.cube` and choose `renamed look.cube`. **"renamed look.cube is linked again." The red clip is warmer again.**

## 5. Exporting and removing (about 3 minutes)

17. Press **Ctrl+E** and export. Play the file. **The colours are as in the preview: `a` with the track's purple look, and the red picture warmer, then purple on top.**
18. In Project media, click the **×** on `renamed look.cube`. **"Removed renamed look.cube from the project, and took it off the clip or track it was on." The red clip loses its warmth.** Press **Ctrl+Z**. **It's back, on the clip as before.**

Close the app, and run `npm run trial:reset`. You can delete the `Looks` folder: the app never changed it.

Note anything that didn't match, with the step number. When you're happy, reply "commit 3b".
