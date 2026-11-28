# Manual test: stop 2b, picture layers

About 20 minutes, in trial mode. You'll put one picture over another, move and resize it, crop it, and try the blend modes.

Each step says what to do, then **what you should see**. If something doesn't match, note the step number and what you saw.

## What you agreed to for this stop

From [the Phase 2 plan](../Plan_Phase2.md) (section 2.2), approved with "go" on 2026-11-24:

- **A Clip tab** next to Project media, Explorer and Mixer, showing the selected clip's settings (section 2.2).
- **Position and size,** as numbers in the Clip tab, or by dragging the picture in the preview, with handles on its corners to resize it (section 2.2).
- **The picture snaps to the frame's edges and centre** (section 2.2).
- **Crop:** each edge cut in by a number of pixels (section 2.2).
- **Opacity** for the whole clip, from 0 to 100% (section 2.2).
- **Each picture track has an opacity and a blend mode:** Normal, Add, Multiply or Screen (section 2.2).
- **Keyboard:** in the preview, the arrow keys move a selected picture 1 pixel (Shift: 10); the Clip tab's fields take typed numbers (section 2.2).
- **The corner handles keep the picture's shape** (my decision, confirmed later in the Position and crop plan, question 4).
- **Shift while dragging in the preview turns snapping off** (my decision).

## Checklist

Tick these off as you go; the step numbers are below.

- [ ] The upper track's picture covers the one below (step 3)
- [ ] The Clip tab shows the picture's position, size, crop and opacity, and the preview its outline (step 4)
- [ ] Typed size and position put the picture exactly where they say (steps 5 and 6)
- [ ] Undo and redo, a step at a time (step 7)
- [ ] Crop and opacity (steps 8 and 9)
- [ ] Dragging the outline snaps to the middle and edges; Shift stops it (step 10)
- [ ] A corner resizes, keeping the shape, as one undo step (steps 11 and 12)
- [ ] The arrow keys move the picture, not the playhead (step 13)
- [ ] Put back to fill the frame (step 14)
- [ ] Each blend mode and the track's opacity (steps 15 to 17)
- [ ] Layers survive saving and reopening (step 18)
- [ ] The export looks like the preview (step 19)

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

## 1. Two layers (about 3 minutes)

1. Press **Ctrl+N** and choose **1080p, 30 frames a second**. Press **Ctrl+I** and choose `a-1080p30.mp4` and `i-still.png` from `tests\fixtures\out`.
2. Drag `a-1080p30.mp4` onto **Video 1**, at the start. Click **Add track**, choose **Add a video track**, and drag `i-still.png` onto **Video 2**, at the start.
3. Click the timeline at about 0:01. **The preview shows the still picture (red), covering `a`.**

## 2. The Clip tab (about 5 minutes)

4. Open the **Clip** tab, and click the still picture's clip on the timeline. **The Clip tab shows `i-still.png`, on Video 2: Middle 960 and 540, Size 100%, no crop, Opacity 100%. The preview shows an outline around the picture, with a square at each corner.**
5. Type **50** in **Size** and press **Tab**. **The picture shrinks to half, still in the middle, with `a` showing around it.**
6. Type **480** in **Middle, from the left** and **270** in **Middle, from the top**. **It sits exactly in the top left quarter.**
7. Press **Ctrl+Z** twice. **It goes back to the middle, one step at a time.** Press **Ctrl+Y** twice.
8. Type **480** in **Crop, Right**. **The right part of the picture is cut off; the rest stays where it was.** Put it back to **0**.
9. Type **50** in **Opacity**. **You can see `a` through the picture.** Put it back to **100**.

## 3. Moving and resizing in the preview (about 5 minutes)

10. Drag the picture's outline in the preview towards the middle. **Close to the frame's middle or edges, it snaps there, and the outline changes colour.** Let go. Hold **Shift** and drag it a little. **It moves freely, without snapping.**
11. Drag the bottom right corner square outwards. **The picture grows, keeping its shape; its top left corner stays put. The Size in the Clip tab follows.**
12. Press **Ctrl+Z**. **One step undoes the whole drag.**
13. Click the outline, then press the **Right arrow** three times and **Shift+Down arrow** once. **The picture moves 3 pixels right and 10 down (the Middle numbers change), and the playhead doesn't move.**
14. Click **Put back to fill the frame**. **The picture fills the frame again.**

## 4. Opacity and blend modes (about 4 minutes)

15. Make the picture smaller again (Size **60**), so `a` shows around it. Right-click **Video 2**'s name and choose **Opacity and blend mode…**. **The Clip tab shows Video 2: the whole track, with Opacity and Blend mode.**
16. Choose each **Blend mode** in turn. **Add: brighter. Multiply: darker. Screen: lighter, but softer than Add. Normal: the picture as it is.**
17. Set the track's **Opacity** to **50**. **The picture is see-through.** Put both back to **Normal** and **100**.

## 5. Saving and exporting (about 3 minutes)

18. Set the picture to Size **50**, in the top left quarter (as in step 6), and Video 2's blend mode to **Screen**. Press **Ctrl+S** and save the project. Close it, and open it again from **Recent projects**. **The picture is where you left it, and the blend mode is Screen.**
19. Press **Ctrl+E** and export. Play the file in Media Player. **It looks as the preview does: the picture in the top left quarter, blended with Screen.**

Close the app, and run `npm run trial:reset`.

Note anything that didn't match, with the step number. When you're happy, reply "commit 2b".
