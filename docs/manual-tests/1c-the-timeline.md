# Manual test: stop 1c, the timeline

About 40 minutes. Everything runs in **trial mode**, so your real settings are never touched. Step 36 uses one of your own videos; it's only read, never changed, and never added to the repo.

Each step says what to do, then **what you should see**. If something doesn't match, note the step number and what you saw.

## Setup

Do these first, in a terminal in the `PixelPhant-Studio` folder.

A. Make the test media (in `tests\fixtures\out`), if you haven't since stop 1b:
```bash
npm run fixtures
```
B. Start from clean trial data, then start trial mode:
```bash
npm run trial:reset
```
```bash
npm run trial
```
C. In File Explorer, make a folder for this test, for example `Documents\PixelPhant 1c`, with a subfolder `Footage`. Copy `a-1080p30.mp4`, `b-1080p60.mp4`, `c-1080p2997.mp4`, `d-4k30.mp4`, `g-tone.wav` and `i-still.png` from `tests\fixtures\out` into `Footage`.

## Putting clips on the timeline

1. Press **Ctrl+N** and create a **1080p, 30 frames a second** project. **At the bottom: a timeline with a row of buttons, a ruler, a Video track and a Sound track. It says "Drag clips here…". The preview has two buttons at the top: Timeline (chosen) and File.**
2. Press **Ctrl+I** and import `a-1080p30.mp4`, `b-1080p60.mp4` and `c-1080p2997.mp4` from `Footage`.
3. Drag `a-1080p30.mp4` from Project media onto the Video track, a little way in, and hold it there. **A dashed outline, as long as the clip, shows where it will land.** Let go. **The clip is on the Video track, with its thumbnail and name, and its sound is under it on the Sound track. Both show a small link mark.**
4. Drag the clip to the very start. As it gets close to 0, **it jumps to 0 and a thin line shows what it snapped to.** Let go.
5. Click `b-1080p60.mp4` in Project media (the preview switches to File and shows it). Click **Timeline** at the top of the preview, press **End**, then press **Insert**. **b is placed straight after a, with its sound.**
6. In File Explorer, drag `c-1080p2997.mp4` from `Footage` straight onto the timeline, after b. **A line shows where it will go. When you let go, it's on the timeline after b.** Project media still has 3 files, because it was already there.
7. In File Explorer, drag `d-4k30.mp4` onto the timeline, after c. **It's added to Project media (now 4 files) and placed on the timeline, in one step.**
8. Click the **Explorer** tab, open your `Footage` folder, and drag `i-still.png` onto the timeline after d. **It's added to Project media and placed: a picture lasts 5 seconds, on the Video track only.** Drag `g-tone.wav` onto the **Sound** track, past the end. **It goes on the Sound track only.**
9. Drag `a-1080p30.mp4` from Project media onto the middle of b's clip. **It doesn't cover b: it lands at b's nearer edge, and everything after it moves along to make room, on both tracks.** Press **Ctrl+Z**. **It's gone again, and everything is back where it was.**

## The preview follows the timeline

10. Click an empty part of the Video track near the start. **The playhead (a line from the ruler down) goes there, and the preview shows that frame of a, with its number.**
11. Drag along the ruler. **The playhead and the picture follow.**
12. Press **Home**, then **Right arrow** a few times. **The number goes up by one each time.** Press **Down arrow**. **The playhead jumps to the cut between a and b, and shows b's first frame, 1000.** Press **Left arrow**. **299, the last frame of a.** Press **Right arrow**. **1000 again: no gap.**
13. Step through b with the Right arrow. **The numbers go up by 2 each time (b is 60 fps; the project is 30).** Step into c. **Its numbers start at 2000 and go up by 1.**
14. Press **Home**, then **Space**. **The timeline plays smoothly from clip to clip, with no pause or jump at the cuts. Each clip's tone changes with its picture.** The 4K clip plays just as smoothly. **It stops by itself at the end.**
15. Press **L** twice (2×, no sound), then **K**. Press **J**. **It plays backwards.** Press **K**.

## Trimming

16. Point at the left edge of a's clip. **The pointer becomes a left-right arrow.** Drag the edge right, slowly. **The preview shows the exact first frame you'd keep, and its number changes as you drag.** Let go a second or so in. **a now starts later, and its sound is trimmed too. The preview goes back to where the playhead was.**
17. Drag a's right edge left. **The preview shows the last frame you'd keep.** Let go. **A gap opens before b.**
18. Try to drag a's right edge past b. **It stops at b.** Try to drag a's left edge back past its first frame. **It stops there: you can't trim past the start or end of the file.**
19. Keyboard: click **b**, then move the playhead into it with the arrows. Press **]**. **b's end is trimmed to the playhead.** Move the playhead back a little and press **[**. **b's start is trimmed to there.**

## Moving and selecting

20. Drag c onto the first part of b. **The outline shows it landing before b, and b and the rest move along. Nothing is covered.**
21. Click one clip, then **Ctrl+click** another. **Both (and their sound) are outlined.** Drag one of them. **They move together, keeping their spacing.**
22. Press **Escape**. Drag a box across an empty part of the tracks, over two clips. **Both are selected.**
23. Press **Alt+Right arrow**, then **Alt+Shift+Right arrow**. **The selected clips move 1 frame, then 10 frames, with their sound.**
24. Press **Tab** until a clip has the focus outline. Press **Enter**. **It's selected.** Tab to another and press **Ctrl+Enter**. **It's added to the selection.** Press **Ctrl+A**. **Every clip is selected.**
25. Press **N**. **"Snapping is off." The button says Snapping off.** Drag a clip near another's edge. **It doesn't jump.** Press **N** again.

## Split, delete, unlink

26. Put the playhead in the middle of a clip, press **Escape**, then **S**. **The clip and its sound are split in two at the playhead. The picture doesn't change.**
27. Click the second half and press **Delete**. **It's gone, leaving a gap.** Press **Ctrl+Z**. Click it again and press **Shift+Delete**. **It's gone and the gap closes on both tracks.**
28. Click a video clip and press **Ctrl+L** (or **Unlink**). **The link marks go.** Drag just the picture somewhere else. **Its sound stays where it was.** Click the picture, **Ctrl+click** its sound, and click **Link**. **They're linked again.**
29. Press **Ctrl+Z** several times, then **Ctrl+Y** a few times. **Each edit is undone and redone in order.** Try **Edit > Undo** in the menu. **The same.**

## Zoom, and the shortcuts

30. Press **=** a few times. **The timeline zooms in around the playhead; the ruler shows finer marks.** Press **-**. **It zooms out.** Hold **Ctrl** and use the mouse wheel over the timeline. **It zooms around the pointer.** Press **\\**. **The whole timeline fits.**
31. Press **Space** with the timeline zoomed in. **The view scrolls along with the playhead.**
32. Press **F1** (or **Help > Keyboard shortcuts**). **A list of every shortcut, in three groups.** Press **Escape**.
33. Go to **Settings**, then back to **Project**. **The timeline, its zoom, the selection and the playhead are as you left them.**

## Saving, and your files

34. Press **Ctrl+S** and save as `PixelPhant 1c\Edit\Test 1c.pphant`. **"All changes saved".** Split a clip (**S**), then press **Ctrl+Z**. **Back to "All changes saved".**
35. Press **Ctrl+W**, then open the project from Recent projects. **The timeline is exactly as you left it, and plays the same.**
36. Drag one of your own videos (a phone or screen recording is best) onto the timeline and play across the cut into it. **It plays at the right speed, with sound in step.**
37. In File Explorer, check `Footage`. **Nothing was moved, renamed or changed.**
38. In Project media, click the **×** of a file that's on the timeline. **A box asks first: it's used by some clips, and removing it takes them off the timeline too.** Click **Cancel**. **Nothing changes.** Click **×** again and choose **Remove the file and its clips**. **The file and its clips are gone, leaving gaps.** Press **Ctrl+Z**. **Both come back.**
39. Click the **Explorer** tab, click a video there (the preview shows it, with a note saying it's showing one file), then drag it onto the timeline. **The preview goes back to the timeline.** Press **Space** straight away. **The timeline plays.**

## Preview volume

40. Press **Space** to play. Drag the **volume** slider (right of the timecode) to the left. **The sound gets quieter smoothly, with no click, and the number shows the level, for example 40%.** Click the **speaker** button. **The sound stops, the button shows a crossed-out speaker and the number says Muted, but the picture keeps playing.** Press **Tab** to move to the slider and press **Right arrow**. **The sound comes back, 5% louder.** The project still says **All changes saved** (if it was saved): the volume isn't an edit.
41. Close the app and start it again with `npm run trial`. Open the project. **The volume is where you left it.**

## Finish

42. Close the app. Run `npm run trial:reset` if you want to delete the trial data. Delete your test folder if you like.
