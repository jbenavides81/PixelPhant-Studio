# Manual test: stop 3c, scopes

About 15 minutes, in trial mode. You'll look at the three scopes on test pictures whose shapes are known, change a clip's colour and watch them follow, and play 4K with them open.

Each step says what to do, then **what you should see**. If something doesn't match, note the step number and what you saw.

## What you agreed to for this stop

From [the Phase 3 plan](../Plan_Phase3.md) (sections 2.3 and 6.2, and section 10), approved with "go" on 2026-11-28:

- **A Scopes tab next to Mixer, showing the frame at the playhead** (section 2.3, and question 6).
- **Waveform:** brightness from left to right across the frame (section 2.3).
- **Vectorscope:** how strong each colour is, with marks for skin tones and the safe limits (section 2.3).
- **Histogram:** how much of the picture is at each brightness, for red, green and blue (section 2.3).
- **They update as you change the colour, and while the preview plays, as often as the PC allows without making playback stutter** (section 2.3).
- **The scopes' lines are drawn in the video's own colours**, so the style rules don't apply inside them, as for the video frame (section 2.3).
- **They read a smaller copy of the composed frame, made on the graphics card**, so they cost little (section 6.2).
- **While the preview plays, they update up to 15 times a second** (my decision: with 4K playing, both 15 and 30 a second dropped no frames; 15 leaves the most time for playback on a slower PC).
- **The reading back and the sums are done by a worker**, away from the thread that plays (my decision: done on the main thread, they made 4K drop 2 frames in 90).
- **With Before and after on, they show the finished picture**, not the "before" half (my decision: the scopes are for judging what you'll export).
- **When the preview shows a file from Project media, they keep showing the timeline**, with a note saying so (my decision: "the frame at the playhead").
- **The marks on the vectorscope:** a square for each colour of colour bars at 75%, an outline joining the six strongest colours video can hold (the safe limit), and a line where skin tones fall (my decision on what "safe limits" shows).
- **How they're drawn:** the waveform in light grey; each vectorscope point in the colour of the pixels that fall there; the histogram's red, green and blue added together, so where they overlap it's lighter (my decision).

## Checklist

Tick these off as you go; the step numbers are below.

- [ ] The Scopes tab sits next to Mixer (step 3)
- [ ] A grey ramp: a straight line, a dot in the middle, a flat histogram (step 3)
- [ ] Colour bars: seven steps, six coloured dots in their squares, two columns (step 4)
- [ ] One colour: a flat line, one red dot, a red and a cyan column (step 5)
- [ ] The scopes follow a colour change, and Ctrl+Z (step 6)
- [ ] Before and after: the scopes show the finished picture (step 7)
- [ ] Showing a file: the note, and it goes again (step 8)
- [ ] Playing 4K with the scopes open: smooth, and the scopes move (step 9)
- [ ] The labels read clearly in a light theme (step 10)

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

1. Press **Ctrl+N** and choose **1080p, 30 frames a second**. Press **Ctrl+I** and choose `u-ramp.png`, `t-bars.png`, `k-red.png` and `d-4k30.mp4` from `tests\fixtures\out`.
2. Drag them onto **Video 1** one after another, in that order: `u-ramp.png` at the start, then `t-bars.png`, `k-red.png` and `d-4k30.mp4`, each straight after the one before.

## 1. Test pictures (about 5 minutes)

3. Put the playhead about 1 second in (the grey ramp, black on the left to white on the right). Click the **Scopes** tab, next to **Mixer**. **Three scopes, each with a heading and a line saying what it shows:**
   - **Waveform: one straight line from the bottom left to the top right;**
   - **Vectorscope: only a small dot in the middle (grey has no colour);**
   - **Histogram: an even, light band right across (every level is used about as much).**
4. Put the playhead about 6 seconds in (colour bars). **The waveform is seven flat steps, stepping down from left to right: the white bar at the 75 line, the blue bar near the bottom. The vectorscope has six bright dots, each in its own colour and in its square (red by Red, yellow by Yellow, and so on), and one in the middle. The histogram has two light columns: one at the far left, one about three quarters across.**
5. Put the playhead about 11 seconds in (one red colour). **The waveform is one flat line a little above 25. The vectorscope has one red dot, between the middle and the Red square. The histogram has a red column about four fifths across, and a cyan (green and blue together) column near the left.**

## 2. Following the colour (about 4 minutes)

6. Open the **Clip** tab, click the `k-red.png` clip on the timeline, and click **Black and white**. Open **Scopes** again. **The vectorscope's dot is in the middle now, and the histogram is one light column.** Click an empty part of the timeline, then press **Ctrl+Z**. **The scopes go back to red straight away, without changing tab.** Press **Ctrl+Y**.
7. Click **Before and after** (a small button to the right of the preview's quality; its tooltip says Before and after). **The preview's left half is red again, but the scopes stay as they were: they show the finished picture.** Click it again to turn it off.
8. Open **Project media** and click `t-bars.png` in the list, so the preview shows that file. Open **Scopes**. **A note says the scopes show the timeline, and the preview is showing a file.** Click **Timeline** above the preview. **The note goes.**

## 3. Playing (about 3 minutes)

9. Put the playhead at the start of the `d-4k30.mp4` clip, and press **Space**. **The 4K video plays as smoothly as with the scopes closed, and the scopes move with the picture.** Press **K** to stop. Try **Preview quality: Quarter** and play again: **still fine.** Put it back to **Full**.
10. Open **Settings** and choose the **Mask** theme (a light one), then go back to the project and open **Scopes**. **Inside the scopes it's still black, and the labels round them (the numbers, the colour names, Dark and Bright) read clearly.** Put your theme back.

Close the app, and run `npm run trial:reset`.

Note anything that didn't match, with the step number. When you're happy, reply "commit 3c".
