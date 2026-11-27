# Plan: timeline layout (ruler and timeline height)

**Status:** approved by the owner ("go", 2026-11-22). A and B built in stop 1c2; C stays in Phase 2.

This plan comes from the owner's notes while testing stop 1c2. It isn't in the approved plans, so it needs its own "go".

## What the owner asked for

1. **A. The ruler is crowded.** The time labels (`00:00:01:00`) are long and fill the space between the marks. Show only the numbers that matter, perhaps with the labels on a row above the marks.
2. **B. The timeline is too small.** Add a bar between the preview and the timeline that you drag to make the timeline taller, so it has room for more tracks later.
3. **C. Clips can't overlap to crossfade.** You can fade one clip out and the next one in, but you can't overlap them so one blends into the other.

## A. A clearer ruler

- **Two rows.** Labels go in a row on top. Below them is a row of tick marks: a tall mark at each label and short marks in between (for example, a short mark every second between labels 5 seconds apart).
- **Short labels.** Labels show only what matters:
  - whole seconds as minutes and seconds: `0:05`, `1:30`;
  - hours only once the timeline passes an hour: `1:02:00`;
  - when zoomed in past one second, the marks in between show the frame: `15f`.
- **Spacing.** Labels sit at least about 80 pixels apart at every zoom, so they never touch. The full timecode stays where it is now, under the preview.
- **No change to the ruler's behaviour.** Dragging along it still scrubs.

## B. Making the timeline taller

- **A drag bar** runs across the window between the top half (media and preview) and the timeline. Drag it up to make the timeline taller and the preview smaller, or down for the opposite. The pointer changes to an up-down arrow over it.
- **Limits.** The preview always keeps enough room to be usable, and so does the timeline.
- **Double-click** the bar to put it back to the default.
- **The default** (changed in stop 2d, at the owner's request on 2026-11-27): room for two video tracks and two sound tracks at their usual size on a tall window (a maximized one on a 1080p screen). On the app's first window size (1280 × 860) it's as before, one of each, so the media panel keeps its room; in between, in between. The tracks grow once the timeline is dragged taller than that.
- **Keyboard.** Tab to the bar, then use Up and Down arrows to move it. Home and End take it to its limits.
- **Remembered.** The bar's position is an app setting, not part of the project. It's the same in every project and after a restart.
- **The extra space** makes the tracks taller, up to twice their current height. The level line and fade handles get easier to grab. Once Phase 2 adds more tracks, the same space holds them, with a scrollbar when they don't all fit.

## C. Crossfades: already planned for Phase 2

Overlapping two clips to make a crossfade is already in the Phase 2 list in the roadmap: "overlapping two clips on a track makes a crossfade; dragging the overlap changes its length". I recommend keeping it there, for these reasons:

- **The timeline's main rule changes.** Today nothing on a track ever overlaps or covers another clip, and every edit and test is built on that. A crossfade changes the rule, so moves, trims, splits and undo all need new rules and tests.
- **The preview needs two videos at once.** During a crossfade it has to decode and blend two videos together, smoothly, with the sound of both. That's the same work as having several video tracks, which is also Phase 2.
- **Export comes first.** Doing crossfades now would push export (stop 1e) and the 1.0 release further back.

**What you can do now:** fade the first clip out and the next clip in, back to back. You get a dip to black, and the sound dips with it.

If you'd rather have crossfades before 1.0, I'll write a separate plan for a new stop between 1d and 1e.

## Where A and B go

I recommend adding A and B to stop 1c2 before it's committed. They only change the timeline's layout, not the mixing, and you're already testing that stop. I'll add a few steps to the 1c2 manual test, so you test everything once.

## Checks

- **Ruler labels.** A whole-app test zooms from the whole timeline down to single frames and checks at each level that no two labels overlap and that each label shows the right time.
- **The drag bar.**
  - A whole-app test drags the bar and checks that the timeline gets taller and the preview smaller.
  - A second test does the same by keyboard.
  - A third test checks that the position is remembered after a restart and that double-click resets it.
- **Taller tracks.** The existing tests for dragging clips, fades and level lines pass at the default height and with a tall timeline.
- **Unit tests** check the new short labels.
- **Everything else** runs as usual: all existing tests, no network requests, and your test files unchanged.
