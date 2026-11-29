# Manual test: stop 3a, colour adjustments

About 25 minutes, in trial mode. You'll change a clip's colour with each setting, try the looks and the colour wheels, give a whole track a look, compare before and after, copy colour between clips, and export.

Each step says what to do, then **what you should see**. If something doesn't match, note the step number and what you saw.

## What you agreed to for this stop

From [the Phase 3 plan](../Plan_Phase3.md) (section 2.1, and section 10), approved with "go" on 2026-11-28:

- **A Colour part in the Clip tab,** for video, picture and title clips: Exposure, Contrast, Saturation, Temperature and Tint (section 2.1).
- **Shadows, Midtones and Highlights,** each with a level and a colour wheel (question 2).
- **Ready-made looks:** Black and white, Warm, Cool, Faded and Punchy, which just set the numbers (section 2.1).
- **Put back** removes a clip's colour changes (section 2.1).
- **Copy colour and Paste colour,** in the clip menu and with Ctrl+Alt+C and Ctrl+Alt+V (section 2.1).
- **Before and after** in the preview, with a line you can drag; never in the export (section 2.1).
- **Colour on whole video tracks,** laid on after each clip's own (question 3).
- **Worked out on the graphics card, by the same code in the preview and the export** (section 2.4).
- **A wheel's colour is kept when you choose it before its amount,** so typing the colour first isn't lost (my decision, after a test caught it).
- **A track's colour is laid on each picture before pictures are mixed,** so during a crossfade each clip gets the track's look, then they mix (my decision: it looks the same in nearly every case, and keeps it fast).
- **Each wheel's arrow keys:** Left and Right turn its colour 5 degrees, Up and Down change how much by 5 (Shift: 1); Delete puts it back (my decision).
- **The looks use the clip's own colour settings,** replacing what was there (my decision).

## Checklist

Tick these off as you go; the step numbers are below.

- [ ] The Colour part is in the Clip tab, with the looks and five numbers (step 3)
- [ ] Each of the five numbers changes the picture as it says (steps 4 to 8)
- [ ] Put back, and one undo step for each change (steps 9 and 10)
- [ ] The looks (step 11)
- [ ] The Shadows, Midtones and Highlights levels (step 12)
- [ ] A colour wheel by dragging, and by keyboard (steps 13 and 14)
- [ ] Before and after, by dragging and by keyboard (steps 15 and 16)
- [ ] A whole track's colour (step 17)
- [ ] Copy colour and Paste colour (steps 18 and 19)
- [ ] A title's colour (step 20)
- [ ] Colour survives saving and reopening (step 21)
- [ ] The export looks like the preview, without the before and after line (step 22)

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

1. Press **Ctrl+N** and choose **1080p, 30 frames a second**. Press **Ctrl+I** and choose `a-1080p30.mp4`, `k-red.png` and `l-blue.png` from `tests\fixtures\out`.
2. Drag `a-1080p30.mp4` onto **Video 1** at the start, and `k-red.png` straight after it, then `l-blue.png` after that.

## 1. The numbers (about 8 minutes)

3. Click `a`'s picture clip, put the playhead about one second in, and open the **Clip** tab. Scroll down. **A Colour part: Black and white, Warm, Cool, Faded and Punchy, then Exposure, Contrast, Saturation, Temperature and Tint, each with a slider, then Shadows, Midtones and Highlights, each with a colour wheel.**
4. Drag the word **Exposure** to the right. **The picture gets brighter; the number goes up in hundredths.** Double-click it. **Back to 0.**
5. Type `50` in **Contrast**. **Darks get darker and lights lighter.** Type `-100`. **The picture is flat grey.** Double-click it.
6. Type `0` in **Saturation**. **Black and white.** Type `200`. **Strong colours.** Double-click it.
7. Drag **Temperature** right, then left. **Warmer (more orange), then cooler (bluer).** Double-click it.
8. Drag **Tint** right, then left. **More magenta, then greener.** Double-click it.
9. Set **Contrast** to `40` and **Saturation** to `50`, then click **Put back**. **The picture is as it was, and Put back can't be pressed again.**
10. Set **Exposure** to `1`, then click the preview and press **Ctrl+Z**. **One step puts it back to 0.** Press **Ctrl+Y**, then **Put back**.

## 2. Looks and wheels (about 6 minutes)

11. Click each look in turn. **Black and white: grey. Warm: more orange. Cool: bluer. Faded: soft, with lifted blacks. Punchy: stronger contrast and colour. Each sets the numbers below, which you can change afterwards.** Click **Put back**.
12. Type `50` in **Shadows**' **Level**. **The dark parts get lighter; the light parts hardly change.** Put it back to `0`. Type `-50` in **Highlights**' **Level**. **The light parts get darker.** Put it back. Type `50` in **Midtones**' **Level**. **The middle tones get lighter, the blacks stay black.** Put it back.
13. Drag the dot in the **Midtones** wheel towards blue (bottom left), about halfway out. **The picture turns bluer, and the Colour and Amount numbers follow.** Double-click the wheel. **The dot goes back to the middle.**
14. Press **Tab** until the Highlights wheel has a focus ring. Press **Up arrow** four times and **Right arrow** a few times. **The dot moves out by 5 each time, then round; the picture's light parts take on that colour.** Press **Delete**. **Back to the middle.**

## 3. Before and after (about 3 minutes)

15. Click **Warm**, then click the **before and after** button under the preview (next to the safe areas button). **The left half shows the picture as it was ("Before"), the right half warmer ("After"), with a line between them.**
16. Drag the line left and right. **The split follows.** Click the line, then press **Left arrow** and **Right arrow**. **It moves a little each time (Shift: further).** Leave it on.

## 4. Tracks, copying and titles (about 5 minutes)

17. Still in the Clip tab, scroll down to **Colour for all of Video 1**. Click **Cool**. **Every clip on Video 1 gets bluer, on top of its own colour: `a` is now warm and cool together, and the red and blue pictures are cooler.** Click that part's **Put back**.
18. Right-click `a` and choose **Copy colour**. **A message names the settings copied.**
19. Click `k-red.png`, hold **Ctrl** and click `l-blue.png`, then press **Ctrl+Alt+V**. **"Colour pasted onto 2 clips." Both pictures are warmer.** Press **Ctrl+Z**. **Both are back, in one step.** Press **Ctrl+Y**.
20. Put the playhead on `a` and press **Ctrl+Shift+T**. Type a few words, then scroll down to the title's **Colour** and set **Exposure** to `-2`. **The white letters turn grey.**

## 5. Saving and exporting (about 3 minutes)

21. Press **Ctrl+S** and save, close the project and open it again. **Every clip's and the track's colour is as you left it.**
22. Press **Ctrl+E** and export. Play the file. **The colours are as in the preview's "After" side, all the way across: the before and after line is never in the export.**

Close the app, and run `npm run trial:reset`.

Note anything that didn't match, with the step number. When you're happy, reply "commit 3a".
