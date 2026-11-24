# Manual test: stop 1d2, separate picture and sound edits

About 25 minutes. Everything runs in **trial mode**, so your real settings are never touched. Use headphones or speakers: some steps are about when you hear the sound change.

Each step says what to do, then **what you should see**. If something doesn't match, note the step number and what you saw.

**Alt-drag** means: hold the Alt key, then press the mouse button and drag. Let go of the mouse before letting go of Alt.

## Setup

Do these first, in a terminal in the `PixelPhant-Studio` folder.

A. Start from clean trial data, then start trial mode:
```bash
npm run trial:reset
```
```bash
npm run trial
```
B. Press **Ctrl+N** and create a **1080p, 30 frames a second** project. Press **Ctrl+I** and import `a-1080p30.mp4` and `c-1080p2997.mp4` from `tests\fixtures\out`.
C. Drag `a-1080p30.mp4` onto the start of the **Video** track. **Its picture goes on Video and its sound on Sound, linked (a small link icon on each).** Zoom in (**=**) a couple of times so the clip fills most of the timeline.

## Separate fades

1. Drag the small square at the top-left corner of the **sound** clip to the right. **Only the sound clip shows a fade curve. The picture above it has none.** Play from the start. **The sound fades in, but the picture starts at full brightness.**
2. Hold **Alt** and drag the top-right square of the **picture** clip to the left. **While dragging, both clips show the same fade-out value. When you let go, both have a fade-out.**
3. Click the picture clip. Move the playhead about a second in (**Right arrow** a few times, or type in Position). Press **Shift+[**. **Only the picture gets a fade-in up to the playhead; the sound keeps its own.**
4. Press **Alt+Shift+[**. **Now the sound has the same fade-in as the picture.**
5. Press **Ctrl+Z** once. **The sound's fade-in goes back to what it was in step 1; the picture's stays.**
6. Right-click the sound clip and choose a different **Fade out shape**, for example **Fast**. **Only the sound's fade-out curve changes.**
7. Right-click the **picture** clip. **The menu has Match fades on the sound.** Choose it. **The sound's fades now match the picture's exactly.** Press **Ctrl+Z**. **Back as before.**

## An L-cut: the sound carries on after its picture

8. Select the picture clip, put the playhead about 3 seconds before its end, and press **]**. **The picture and the sound both end at the playhead.**
9. Drag `c-1080p2997.mp4` onto the Video track straight after it, so the two clips touch. **Its sound lands under it, touching the first sound.**
10. Press **N** to turn snapping off. Alt-drag the **right edge of the first sound clip** to the right, about half a second. **While dragging, a label on it says, for example, "Sound runs on 15 frames after the picture". The second sound clip gets shorter at its start as the first gets longer: the cut between them moves. The pictures don't move.**
11. Let go. **A small coloured mark sits at the bottom of the first sound clip's right end. Pointing at it shows the same words.**
12. Play from a second before the cut. **The picture cuts to the second clip first, and the first clip's sound carries on for a moment before the second clip's sound starts.**

## A J-cut: the sound comes in before its picture

13. Press **Ctrl+Z** to undo the L-cut. The second clip needs some spare footage before its start, so: click the second picture clip, move the playhead half a second into it, and press **[**. **Its picture and sound now both start at the playhead, leaving a gap.** Press **Alt+Shift+Left arrow** until the clip touches the first one again (10 frames a press; **Alt+Left arrow** moves one frame).
14. Alt-drag the **left edge of the second sound clip** to the left, about half a second. **The label says "Sound starts … before the picture". The first sound gets shorter, and the second starts under the end of the first picture.**
15. Play across the cut. **You hear the second clip's sound just before its picture appears.**

## By keyboard

16. Press **Ctrl+Z**. Click the **second sound clip** only, move the playhead a few frames after its start, and press **Alt+[**. **Only the sound's start moves to the playhead; its picture stays where it was.**
17. Click the **first sound clip**, move the playhead a few frames past its end (into the gap you just made), and press **Alt+]**. **Only the first sound gets longer, up to the playhead.** Its picture doesn't change.
18. Press **Alt+[** with nothing selected (press **Escape** first). **A message asks you to select the picture or the sound of one clip first.**

## Everything else still works with them

19. Select the first picture (with its sound running on) and press **Alt+Right arrow** a few times. **Both move together, and the sound still runs on by the same amount.** Undo.
20. Trim the first picture's end with a plain drag (no Alt). **Both ends move together; the sound still runs on by the same amount.**
21. Put the playhead where only the first sound runs on (after its picture ends) and press **S**. **Only the sound splits. The piece under the picture stays linked (link icon); the piece past it isn't.** Undo.
22. Press **Ctrl+L** on the first picture to unlink, then move its sound a little with Alt+Right arrow. Select the picture and Ctrl+click the sound, then press **Ctrl+L**. **A message says they need to line up to play in sync, and they aren't linked.** Undo until they're back in place, then link them again. **Linked.**
23. Press **F1**. **The list includes Alt+[ and Alt+], Alt while dragging a clip edge, Alt+Shift+[ and Alt+Shift+], and Alt while dragging a fade handle.**

## Playing smoothly

24. Click the second picture, put the playhead about a second into it, and press **S** to split it. Give the piece after the split a fade-in of about a second (**Shift+[** with the playhead a second past the split). Put the playhead exactly on the split and press **Space**. **Playing starts on the frame at the playhead, with no jump, and the picture fades in smoothly, as smoothly as a fade-out.** Do the same from a second before the split. **No jerk where the two pieces meet.** Undo the fade and the split.

## Finish

25. Save the project (**Ctrl+S**), close it, and open it again. **The fades, the J-cut or L-cut and the marks are all as you left them.**
26. Close the app. Run `npm run trial:reset` to clear the trial data.

Note anything that didn't match, with the step number. When you're happy, reply "commit 1d2".
