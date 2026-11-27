# Manual test: stop 2d, crossfades and transitions

About 25 minutes, in trial mode. You'll make crossfades by dragging and from the Transitions tab, change them by mouse and keyboard, and check each transition and a sound crossfade in the preview and the export. Use headphones or speakers.

Each step says what to do, then **what you should see**. If something doesn't match, note the step number and what you saw.

## What you agreed to for this stop

From [the Phase 2 plan](../Plan_Phase2.md) (section 2.4 and its questions), approved with "go" on 2026-11-24, and my report on this stop:

- **Plain drags never cover anything** (question 4). Dropping a clip on another puts it beside it.
- **Ctrl makes the overlap** (question 4). Hold Ctrl while dragging a clip, or a file from Project media, onto another clip to make a crossfade.
- **Five transitions** (question 5): Dissolve (the default), Dip to black, Dip to white, Wipe and Push. Wipe and Push go left, right, up or down.
- **Dragging a transition onto a cut** moves the later clips back so the two overlap by one second, or as long as the clips allow. On a crossfade, it changes that one's type.
- **Ctrl+T** puts a one-second Dissolve at the cut nearest the playhead.
- **A video's sound crossfades with its picture**, over the same frames.
- **Sound crossfades keep the level steady** (equal power) unless you choose Straight.
- **At most two clips overlap at once**, and never one inside the other.
- **Changing a crossfade's length moves the later clip and everything after it** on that track (and its sound). Clips on other tracks stay put (my decision, in the report).
- **Nothing splits inside a crossfade** (my decision).
- **Dip to black and Dip to white colour the whole frame**, even for small pictures on upper tracks (my decision).
- **A note while dragging** (you asked, 2026-11-27): dragging a clip over another without Ctrl shows "Hold Ctrl to overlap the clips and make a crossfade."
- **A taller timeline to start with** (you asked, 2026-11-27): on a tall window, such as a maximized one, room for two video tracks and two sound tracks. On the app's first window size it stays as it was, so the media panel and the Explorer keep their room (my decision: on that size, the taller timeline squeezed the Explorer's file list to a row and a half). Your own height, if you've dragged the bar, stays.

## Checklist

Tick these off as you go; the step numbers are below.

- [ ] Maximized, the timeline starts with room for two video and two sound tracks (step 2)
- [ ] A plain drag onto another clip shows the Hold Ctrl note, and doesn't cover it (step 3)
- [ ] Ctrl-drag makes a crossfade, on the picture and the sound (step 4)
- [ ] The preview shows both pictures in the middle, and playing across it has no jump (step 5)
- [ ] Undo takes the crossfade away in one step (step 6)
- [ ] A short clip can't go inside a long one (step 7)
- [ ] Dragging a crossfade's end, and the arrow keys, change its length (steps 8 and 9)
- [ ] The menu changes the transition, its direction and its length (steps 10 and 11)
- [ ] A sound crossfade's menu offers Equal power and Straight (step 12)
- [ ] Delete removes a crossfade, and the clips move back along (step 13)
- [ ] Nothing splits inside a crossfade (step 14)
- [ ] Ctrl+T adds a one-second Dissolve (step 15)
- [ ] The Transitions tab: drag onto a cut, drop onto a crossfade, Add at playhead, and by keyboard (steps 16 to 20)
- [ ] Each transition looks right, stepping frame by frame (step 22)
- [ ] Crossfades survive saving and reopening (step 23)
- [ ] The export looks like the preview (step 24)
- [ ] A sound crossfade stays steady; Straight dips a little (steps 26 and 27)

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

1. Press **Ctrl+N** and choose **1080p, 30 frames a second**. Press **Ctrl+I** and choose `a-1080p30.mp4`, `b-1080p60.mp4`, `k-red.png` and `l-blue.png` from `tests\fixtures\out`.
2. Drag `a-1080p30.mp4` onto **Video 1**, at the start, then `b-1080p60.mp4` straight after it. **Each video's sound goes onto Sound 1 under it.** Maximize the window. **The timeline has room below the tracks for a second video track and a second sound track.** (If you dragged the bar above the timeline in an earlier test, double-click it first to put it back.)

## 1. Ctrl makes a crossfade (about 5 minutes)

3. Drag `b`'s picture clip to the left, over the end of `a`. **While it's over `a`, a note above the tracks says: Hold Ctrl to overlap the clips and make a crossfade.** Let go. **It doesn't cover `a`: it goes back to where it was (a drop never covers anything), and the note goes.**
4. Now hold **Ctrl** and drag it left again by about one second, then let go. **The clips overlap. A box with a cross appears over the overlap, on the picture and on the sound. A message says it's a crossfade.**
5. Put the playhead in the middle of the overlap and look at the preview. **Both pictures show, half and half.** Play across it. **`a` fades into `b`, picture and sound, with no jump.**
6. Press **Ctrl+Z**. **The overlap goes, in one step.** Press **Ctrl+Y**.
7. Hold **Ctrl** and try dragging the short `b` clip right into the middle of `a`. **It can't sit inside `a`: it lands at the nearest place where it just overlaps `a`'s end.** Press **Ctrl+Z**.

## 2. Changing a crossfade (about 5 minutes)

8. Point at the left end of the crossfade box and drag it to the left. **The crossfade gets longer; `b` and everything after it moves back. Let go: a message says how long it is.**
9. Press **Tab** until the crossfade box is outlined, then press **Right arrow** a few times. **A frame longer each time.** Press **Shift+Left arrow**. **10 frames shorter.**
10. Right-click the crossfade. **A menu: Transition (Dissolve ticked), Length, and Remove the crossfade.** Choose **Wipe**. **The preview, in the middle of the overlap, shows half of each picture with a straight edge.** Right-click again. **There's now a Which way part.** Choose **Right**. Play across it. **The edge moves right, uncovering `b`.**
11. With the crossfade outlined, press **Shift+F10**. **The same menu.** Choose **Two seconds** under Length. **The crossfade is two seconds long.**
12. Right-click the crossfade on **Sound 1**. **A Sound crossfade part: Equal power (ticked) and Straight.**
13. With the picture crossfade outlined, press **Delete**. **The crossfade goes; `b` and its sound move along to just after `a` again.**
14. Put the playhead in the middle of `a` and press **S**. **`a` splits.** Press **Ctrl+Z**. Make a crossfade again (Ctrl-drag), put the playhead inside it and press **S**. **Nothing in the crossfade splits.**

## 3. The Transitions tab and Ctrl+T (about 6 minutes)

15. Press **Ctrl+Z** until there's no crossfade. Put the playhead near the cut between `a` and `b` and press **Ctrl+T**. **A one-second Dissolve appears at the cut; the clips after it moved back by a second. A message says so.** Press **Ctrl+Z**.
16. Open the **Transitions** tab. **Five transitions, each with a picture, a line saying what it does, and Add at playhead. Wipe and Push also have a Which way choice.**
17. Drag **Dip to black** onto the cut between `a` and `b`. **While you drag over the cut, a dashed mark shows where it will go. Let go: a one-second crossfade, Dip to black.** Play across it. **`a` goes to black, then `b` comes up.**
18. Drag **Dip to white** onto the crossfade itself. **It changes to Dip to white, the same length.**
19. In the tab, choose **Up** for **Push**, put the playhead inside the crossfade and click its **Add at playhead**. **The crossfade becomes Push up: `b` slides up from below, pushing `a` out.**
20. Tab through the Transitions tab to **Add at playhead** for Dissolve and press **Enter**. **The crossfade becomes a Dissolve.** (Everything works from the keyboard.)

## 4. Each transition, and saving (about 5 minutes)

21. Make a new project (**Ctrl+N**, don't save). Drag `k-red.png` onto **Video 1** at the start and `l-blue.png` straight after it. Put the playhead at the cut and press **Ctrl+T**.
22. Step through the crossfade with **Left arrow** and **Right arrow**, for each transition (right-click the crossfade to change it). **Dissolve: red turns to blue through purple. Dip to black: red darkens to black, then blue comes up. Dip to white: the same through white. Wipe: a straight edge moves across, blue behind it. Push: blue slides in, pushing red out.**
23. Press **Ctrl+S**, save, close the project and open it again. **The crossfade and its transition are as you left them.**
24. Press **Ctrl+E** and export. Play the file. **The transition looks the same as in the preview.**

## 5. A sound crossfade (about 3 minutes)

25. Make a new project. Import `g-tone.wav` and `h-tone.m4a`, drag `g-tone.wav` onto **Sound 1** at the start and `h-tone.m4a` straight after it. Put the playhead at the cut and press **Ctrl+T**. **A one-second sound crossfade.**
26. Play across it, watching the meter in the Mixer. **The first tone fades as the second comes in; the loudness stays steady.**
27. Right-click the crossfade and choose **Straight**. Play it again. **It dips a little in the middle.**

Close the app, and run `npm run trial:reset`.

Note anything that didn't match, with the step number. When you're happy, reply "commit 2d".
