# Manual test: stop 2b2, Position and crop

About 20 minutes, in trial mode. You'll slide numbers, then use the Position and crop view to place, resize and crop a picture.

Each step says what to do, then **what you should see**. If something doesn't match, note the step number and what you saw.

## What you agreed to for this stop

From [the Position and crop plan](../Plan_PanCrop.md), approved with "go" on 2026-11-26, at your request after stop 2b:

- **Every number in the Clip tab can be slid:** press on it (or its name) and drag. Position and crop change a pixel for each pixel moved, size half a percent, opacity a percent (section 1).
- **Shift slides 10 times faster, Alt 10 times finer;** the pointer is hidden and held in place while sliding (section 1).
- **One slide is one undo step; a double-click puts a number back** to its default (section 1).
- **Sliders for size (1% to 400%), opacity and the track's opacity;** typing still reaches 1000% (section 1).
- **Keyboard:** Up and Down change a number a step (Shift: 10), Page Up and Page Down 100 steps (section 1).
- **A Position and crop view, like VEGAS's Event Pan/Crop,** as a third view in the preview, not a separate window (question 2).
- **Opened four ways:** the crop button on a picture clip, the clip's menu, the Clip tab, or Ctrl+Shift+C (section 2).
- **Two tabs:** Position (move, resize keeping the shape, crop from the edges; thirds, safe area, zoom; Fill, Fit, Put back) and Crop (the whole picture with a crop rectangle, optionally keeping the frame's shape; Use the whole picture, Zoom to the crop) (section 2).
- **No changes over time (keyframes) in this stop** (question 3).
- **The corner handles keep the picture's shape** (question 4).
- **Stop 2b was committed first, and this became stop 2b2** (question 1).

## Checklist

Tick these off as you go; the step numbers are below.

- [ ] Sliding a number, with the pointer held in place (step 3)
- [ ] Shift and Alt slide faster and finer (step 4)
- [ ] One slide is one undo step (step 5)
- [ ] Double-click puts a number back (step 6)
- [ ] Typing, and Up, Shift+Up and Page Down in a number (step 7)
- [ ] The opacity slider (step 8)
- [ ] Opening Position and crop all four ways (steps 9 and 10)
- [ ] Moving, snapping and resizing in the Position tab, with the outside dimmed (steps 11 and 12)
- [ ] Thirds, safe area and zoom (step 13)
- [ ] Fill, Fit and Put back (step 14)
- [ ] The arrow keys move the picture (step 15)
- [ ] The Crop tab, keeping the frame's shape, Zoom to the crop (steps 16 to 18)
- [ ] Free cropping, and Use the whole picture (step 19)
- [ ] Crops survive saving and reopening (step 20)
- [ ] The export shows the same part as the preview (step 21)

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

1. Press **Ctrl+N** and choose **1080p, 30 frames a second**. Press **Ctrl+I** and choose `a-1080p30.mp4` and `i-still.png` from `tests\fixtures\out`.
2. Drag `a-1080p30.mp4` onto **Video 1**, at the start. Click **Add track**, choose **Add a video track**, and drag `i-still.png` onto **Video 2**, at the start. Click the timeline at about 0:01, then click the still picture's clip and open the **Clip** tab.

## 1. Sliding numbers (about 5 minutes)

3. Press on the words **Middle, from the left** and drag to the right. **The pointer disappears while you drag, the number goes up a pixel for each pixel you move, and the picture moves in the preview.** Let go. **The pointer is back where you started.**
4. Drag the **Size** number to the left. **It goes down half a percent a pixel; the picture shrinks.** Do it again holding **Shift** (**10 times faster**), then **Alt** (**10 times finer, in tenths**).
5. Press **Ctrl+Z**. **One step undoes the whole slide.**
6. Double-click **Size**. **It's back to 100%.** Double-click **Middle, from the left**. **960, the middle.**
7. Click the **Middle, from the top** number without moving. **You can type in it.** Type **300** and press **Tab**. Press **Shift+Up arrow** in it. **310.** Press **Page Down**. **210.**
8. Drag the **Opacity** slider. **The picture becomes see-through as you drag.**

## 2. Opening Position and crop (about 3 minutes)

9. Click the small crop button at the bottom right of the still's clip on the timeline. **The preview turns into Position and crop: the frame, the still on it with handles, and the area around the frame dimmed. The Clip tab shows the same picture's numbers.** Press **Escape**. **Back to the timeline.**
10. Open it again from the clip's menu (right-click, **Position and crop…**), then from the **Clip** tab's button, then with **Ctrl+Shift+C**. Close it with **Done**.

## 3. The Position tab (about 5 minutes)

11. Set **Size** to **50**, then open Position and crop. Drag the picture towards the frame's middle. **It snaps there.** Drag it partly outside the frame. **The part outside is still shown, dimmed, so you can drag it back.**
12. Drag the bottom right corner. **It grows, keeping its shape; the top left corner stays.** Drag the right edge (the bar in the middle of the right side) inwards. **That side is cropped; the rest doesn't move.**
13. Click **Thirds** and **Safe area**. **Dashed guide lines appear.** Choose **100%** in **Zoom**. **The view shows the frame pixel for pixel; scroll to see all of it.** Back to **Fit**.
14. Click **Fill the frame**. **The picture covers the frame.** Click **Fit in the frame**. **As large as fits.** Click **Put back**. **As it was before you started.**
15. Click the picture, then press the **arrow keys**. **It moves a pixel at a time (Shift: 10), and the playhead doesn't move.**

## 4. The Crop tab (about 4 minutes)

16. Click **Crop**. **The whole still picture, bright, with a rectangle and handles.** With **Keep the frame's shape** ticked, drag the right edge inwards. **The rectangle shrinks from the top and bottom too, keeping the frame's shape; the cut-off part goes dim.**
17. Drag inside the rectangle. **The kept part moves over the picture.**
18. Click **Zoom to the crop**. Click **Position**. **The kept part now fills the frame.** Click **Done** and play the timeline. **The preview shows the zoomed-in part.**
19. Untick **Keep the frame's shape** and drag one edge. **Only that edge moves.** Click **Use the whole picture**. **No crop.**

## 5. Saving and exporting (about 3 minutes)

20. Crop and zoom in on part of the still again (step 18). Press **Ctrl+S** and save the project, then close it and open it again from **Recent projects**. **The crop and zoom are as you left them.**
21. Press **Ctrl+E** and export. Play the file in Media Player. **It shows the same zoomed-in part as the preview.**

Close the app, and run `npm run trial:reset`.

Note anything that didn't match, with the step number. When you're happy, reply "commit 2b2".
