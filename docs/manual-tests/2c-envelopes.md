# Manual test: stop 2c, envelopes

About 28 minutes, in trial mode. You'll draw volume, pan and opacity envelopes, curve them, and check they stay with their clips and are easy to find. Use headphones or speakers.

Each step says what to do, then **what you should see**. If something doesn't match, note the step number and what you saw.

## What you agreed to for this stop

From [the Phase 2 plan](../Plan_Phase2.md) (section 2.3), approved with "go" on 2026-11-24, and [the envelope curves plan](../Plan_EnvelopeCurves.md), approved with "go" on 2026-11-26 at your request during this stop:

- **Envelopes:** a line across a clip with points, for volume and pan on sound, and opacity on pictures (section 2.3).
- **Double-click the line to add a point, drag a point to move it, Delete removes it** (section 2.3).
- **Keyboard:** Tab goes from point to point, the arrow keys move it, Insert adds a point at the playhead (section 2.3).
- **Points move, trim and split with their clips** (section 2.3).
- **The clip's level and fades still work, on top of the envelope** (section 2.3).
- **Curves between points:** Straight, Smooth, Fast, Slow, and Hold (stays level, then jumps) (curves plan, questions 1 and 2).
- **A split or trim through a curved section keeps the shape on both halves,** with the value at the cut exact (curves plan, question 3).
- **Envelopes easier to find:** the clip menu's Show the … envelope, the Clip tab's Opacity over time, the Mixer's Volume and Pan over time, a first-time note, and a small mark on clips with an envelope that isn't showing, even with envelopes off (curves plan, question 4).
- **The E key goes through No envelopes, Volume, Pan and Opacity** (my decision).
- **No icon or "Envelopes" label on the choice above the timeline,** so the buttons fit on one row; it gets a coloured border while an envelope shows (my decision, in the report).
- **Adding a point inside a curved section gives both halves the same shape** (my decision).

## Checklist

Tick these off as you go; the step numbers are below.

- [ ] The envelope choice, its border and the first-time note (step 3)
- [ ] Double-clicking adds points; the note goes (step 4)
- [ ] Dragging a point shows its value, and the sound follows (step 5)
- [ ] Undo and redo (step 6)
- [ ] The arrow keys, Delete and Insert on points (steps 7 and 8)
- [ ] A pan envelope moves the sound from left to right (steps 9 to 11)
- [ ] An opacity envelope fades the picture in (steps 12 and 13)
- [ ] Points move and split with their clips (steps 14 and 15)
- [ ] Removing an envelope from the clip menu (step 16)
- [ ] Envelopes survive saving and reopening (step 17)
- [ ] The export follows the envelopes (step 18)
- [ ] Curved sections, Hold, and the C key (steps 20 to 23)
- [ ] A split through a curve keeps it, with no jump (step 24)
- [ ] The export follows the curves (step 25)
- [ ] The envelope mark, the clip menu's Show entries, the Clip tab and Mixer rows (steps 26 to 29)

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

1. Press **Ctrl+N** and choose **1080p, 30 frames a second**. Press **Ctrl+I** and choose `a-1080p30.mp4` and `g-tone.wav` from `tests\fixtures\out`.
2. Drag `a-1080p30.mp4` onto **Video 1**, at the start, and `g-tone.wav` onto **Sound 1**, straight after `a`'s sound.

## 1. A volume envelope (about 6 minutes)

3. Above the timeline, choose **Volume** in the envelope choice (next to Snapping). **The choice gets a coloured border. The sound clips show a dashed line instead of their level line; picture clips show nothing new. A note at the top right of the timeline says how to add points.**
4. Double-click the tone's clip near its start, and again near its middle. **Two points appear on the line; the dashed line becomes solid. The note goes, and doesn't come back.**
5. Drag the middle point down. **A label shows the volume, such as "Volume −12.0 dB", while you drag.** Let go, and play the tone. **It gets quieter towards the point, and stays there after it.**
6. Press **Ctrl+Z**. **One step puts the point back.** Press **Ctrl+Y**.
7. Click the point, then press **Up arrow** a few times. **Half a dB each time (Shift: 5 dB).** Press **Left arrow** and **Right arrow**. **It moves a frame.** Press **Delete**. **The point goes; the clip stays.**
8. Click the clip, move the playhead into it, and press **Insert**. **A point is added at the playhead, on the line.**

## 2. A pan envelope (about 4 minutes)

9. Press **E**. **The envelope choice shows Pan. The lines show the pan: the middle of the clip is the centre, the top is left.**
10. On the tone's clip, add a point near the start and one near the end. Drag the first to the top and the second to the bottom. **While dragging: "Pan Left 100", "Pan Right 100".**
11. Play the tone with headphones. **It moves from the left ear to the right.**

## 3. An opacity envelope (about 4 minutes)

12. Press **E** again. **It shows Opacity. Now the picture clip shows the line, and the sound clips don't.**
13. Double-click `a`'s picture clip at its start and about a second in. Drag the first point to the bottom. **"Opacity 0%".** Play from the start. **The picture fades in from black over that second.**

## 4. Points stay with their clips (about 3 minutes)

14. Drag the tone's clip along the timeline. With **Volume** showing, **its points move with it**, and the sound is the same as before when played.
15. Put the playhead in the middle of the volume slope and press **S**. **Both halves keep their part of the line; there's a point at the cut on each.** Play across the cut. **No jump in volume.**
16. Right-click the clip and choose **Remove the volume envelope**. **The points go.** Press **Ctrl+Z**.

## 5. Saving and exporting (about 3 minutes)

17. Press **Ctrl+S** and save, close the project and open it again. **Every envelope is as you left it.**
18. Press **Ctrl+E** and export. Play the file. **The fade-in, the quieter part and the left-to-right sweep are as in the preview.**
19. Choose **No envelopes**. **The level lines are back; the envelopes still work when you play.**

## 6. Curves (about 5 minutes)

20. Choose **Volume** again. Right-click the line between the tone's first two points. **A menu: Shape of this section, with Straight ticked.** Choose **Smooth**. **The line bends: gentle at both ends.** Play it. **The change starts and ends gently.**
21. Click the first point and press **C** a few times. **The line goes Fast, Slow, Hold and back to Straight; a message names each.** With **Hold**, play it. **The volume stays level, then jumps at the next point.**
22. Right-click the first point itself. **The same menu, plus Remove this point.** Press Escape.
23. Click the last point and press **C**. **Nothing changes: a message says the last point has no section after it.**
24. Make the section Smooth again, put the playhead in the middle of it, and press **S**. **Both halves are still curved, and there's no jump at the cut when played.**
25. Press **Ctrl+E** and export. **The curves sound the same as in the preview.**

## 7. Finding envelopes (about 3 minutes)

26. Choose **No envelopes**. **A small envelope mark appears in the bottom corner of each clip that has an envelope.** Click the mark on `a`'s picture clip. **The opacity envelope shows.**
27. Choose **No envelopes**, then right-click `a`'s picture clip. **The menu has an Envelopes part: Show the opacity envelope (2 points).** Choose it. **The opacity envelope shows.**
28. Select `a`'s picture clip and open the **Clip** tab. **Under Opacity: Opacity over time, with the number of points and a Hide/Show button.** Click it twice. **The envelope hides, then shows.**
29. Select the tone's clip and open the **Mixer** tab. **Under the faders: the clip's name, with Volume over time and Pan over time.** Click **Show the pan envelope**. **The pan envelope shows on the timeline.**

Close the app, and run `npm run trial:reset`.

Note anything that didn't match, with the step number. When you're happy, reply "commit 2c".
