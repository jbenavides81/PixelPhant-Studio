# Manual test: stop 2e, titles

About 25 minutes, in trial mode. You'll add titles in every way, type their text, change their look, move them in the preview, and check they look the same in the export and after reopening.

Each step says what to do, then **what you should see**. If something doesn't match, note the step number and what you saw.

## What you agreed to for this stop

From [the Phase 2 plan](../Plan_Phase2.md) (section 2.5 and its questions), approved with "go" on 2026-11-24, and my report on this stop:

- **Four title styles** in a Titles tab: Plain, Heading (large, centred), Lower third (a name and a line below it, near the bottom) and Credits (rolling up the screen), to drag onto a video track (section 2.5).
- **A title is a clip with no media file.** It moves, trims, splits and fades like any other clip, and lasts 5 seconds at first (section 2.5).
- **Its text and look are set in the Clip tab,** and you can drag it in the preview (section 2.5).
- **Its look:** the text over several lines, the font and weight, size, colour, an outline, a box behind it with its own colour and opacity, and left, centre or right alignment (section 2.5).
- **Fonts: Inter and Inter Display only,** in all their weights, so a project looks the same on every PC (question 6). They come from the font package the app already ships.
- **Safe-area guides** in the preview, which you can turn on or off (section 2.5).
- **Ctrl+Shift+T** adds a Plain title at the playhead, on the highest video track, and typing goes straight into the Clip tab's text box (section 2.5).
- **Over a video, a new title goes on a new video track above it,** so it never pushes your video along (my decision: "the highest video track" alone would have put it on your video's own track).
- **Titles have no Position and crop view,** since they have no picture of their own to crop. They're moved and sized in the preview and the Clip tab instead (my decision).
- **Typing in the text box is one undo step,** from your first key until you leave the box (my decision, like sliding a number).
- **Credits roll from just below the frame to just above it** over the clip's length: a longer clip rolls more slowly (my decision).

## Checklist

Tick these off as you go; the step numbers are below.

- [ ] Ctrl+Shift+T over a video adds a title on a new track above it, ready to type (steps 3 and 4)
- [ ] Ω, accents and emoji show in the preview (step 4)
- [ ] Typing is one undo step (step 5)
- [ ] Font, weight, size, colour, outline, box and lining up all change the title (steps 6 to 9)
- [ ] Dragging in the preview moves it; a corner resizes it; the arrow keys nudge it (steps 10 and 11)
- [ ] The Titles tab: drag each style onto a video track, and Add at playhead (steps 12 to 14)
- [ ] The lower third and the heading look right (steps 13 and 14)
- [ ] Credits roll up the screen (step 15)
- [ ] A title moves, stretches, splits, fades and crossfades like any clip (steps 16 to 18)
- [ ] The safe-area guides turn on and off, and aren't in the export (steps 19 and 22)
- [ ] Titles survive saving and reopening (step 20)
- [ ] The export looks like the preview (steps 21 and 22)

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

1. Press **Ctrl+N** and choose **1080p, 30 frames a second**. Press **Ctrl+I** and choose `a-1080p30.mp4` from `tests\fixtures\out`.
2. Drag `a-1080p30.mp4` onto **Video 1**, at the start.

## 1. A title from the keyboard (about 6 minutes)

3. Click the preview, put the playhead about one second in, and press **Ctrl+Shift+T**. **A title clip, "Title", appears on a new Video 2 above the video, starting at the playhead. The video doesn't move. The Clip tab opens on it, with its text box selected.**
4. Type `Zoë Ωmega — café 🍎` (copy it from here if that's easier). **The title in the preview changes as you type, with the Ω, the accents and the apple drawn properly. The clip's name on the timeline changes too.**
5. Click the preview and press **Ctrl+Z**. **The whole text goes back to "Title" in one step.** Press **Ctrl+Y**.
6. In the Clip tab, choose **Inter Display** and **Bold**. **The letters change.**
7. Slide **Size** to the right, then type `120` into it. **The text grows.** Pick a colour with **Colour**. **The text changes colour.**
8. Tick **A line around the letters**. **A dark outline appears around each letter.** Tick **A box behind the text**, and slide **How solid**. **A box appears behind the text, more or less see-through.**
9. Click **Left**, then **Right**, then **Centre** under **Line up**. **The text lines up against its left edge, its right edge, then its middle.** Type a second line in the text box (press **Enter**). **Both lines line up the same way.**

## 2. In the preview (about 3 minutes)

10. In the preview, drag the title. **It moves, and snaps to the frame's middle and edges; the numbers under Where it sits change.** Press **Ctrl+Z**. **It goes back in one step.**
11. Drag a corner of its outline outwards. **The letters get bigger, and the opposite corner stays put.** Click inside the outline and press the **arrow keys**. **It moves a pixel at a time (Shift: 10).**

## 3. The Titles tab (about 5 minutes)

12. Open the **Titles** tab. **Four styles, each with a line saying what it is and Add at playhead.**
13. Drag **Lower third** onto **Video 2**, after the first title. **A lower third appears: "Name" with "What they do" smaller below it, on a dark box, near the bottom left. The Clip tab opens on it.** Type a name and a role.
14. Drag **Heading** onto **Video 1**, after the video. **A large, bold "Heading" with an outline, in the middle.**
15. Put the playhead after everything, then click **Add at playhead** for **Credits**. Step through it with **Right arrow**, or play it. **The lines roll up from below the frame and out at the top.** Drag the clip's end to make it longer, and play it again. **It rolls more slowly.**

## 4. A title is a clip (about 4 minutes)

16. Drag the first title along Video 2, then drag its end to stretch it. **It moves and stretches like a picture.**
17. Put the playhead in the middle of it and press **S**. **It splits into two titles with the same text.** Drag a fade handle in from its corner. **It fades in, in the preview.**
18. Put the playhead at the cut between the two halves and press **Ctrl+T**. **A crossfade; the title dissolves into itself.** Press **Ctrl+Z** twice.
19. Click the **safe areas** button under the preview (next to the timecode). **Two dashed lines: the outer one and the inner one.** Click it again. **They go.** Turn them back on.

## 5. Saving and exporting (about 4 minutes)

20. Press **Ctrl+S** and save, close the project and open it again. **Every title is as you left it, text, look and place.**
21. Press **Ctrl+E** and export. Play the file. **The titles are at the same place and size as in the preview, with the same letters, outline and box; the credits roll; the apple is in colour.**
22. **The safe-area lines aren't in the exported file.**

Close the app, and run `npm run trial:reset`.

Note anything that didn't match, with the step number. When you're happy, reply "commit 2e".
