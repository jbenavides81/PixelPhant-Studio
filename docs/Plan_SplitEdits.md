# Plan: separate picture and sound edits (J-cuts, L-cuts and separate fades)

**Status:** approved by the owner ("go", 2026-11-24). Built in stop 1d2.

This plan comes from the owner's questions after stop 1d. It changes a rule from the approved stop 1c2 ("linked clips keep the same fades"), so it needs its own "go".

## What the owner asked for

A video clip's sound should be able to fade in or out on its own, and start before its picture or carry on after it. It's an artistic choice: the sound of the next scene can arrive before the cut (a **J-cut**), or a scene's sound can linger over the next picture (an **L-cut**).

## Where it goes

A new stop, **1d2: separate picture and sound edits**, before export (1e). It changes how clips are edited, and it's easier to settle that before export depends on it. Version 0.6.0.

Crossfades (two clips overlapping on the same track) stay in Phase 2. Here, a clip's sound only runs past its own picture, into empty space on the sound track or into room made by trimming the next sound clip.

## What stays the same

- **Linked clips stay linked.** A video's picture and its sound still move together, are selected together, and are deleted, split and undone together. Ctrl+L still links and unlinks.
- **They stay in sync.** "In sync" means the same moment of the file plays at the same moment on the timeline, in both clips. That's always true for linked clips, even when their edges are in different places.
- **The project file doesn't change.** Each clip already stores its own start, end and fades. The format stays version 2, and older projects open unchanged.
- **Without Alt, everything works as it does now.**

## Separate fades

- **Dragging a fade handle changes only the clip you grabbed:** the picture's handle fades the picture, and the sound's handle fades the sound.
- **Holding Alt while dragging a handle** changes both, as now.
- **Keyboard:**
  - Shift+[ and Shift+] fade only the clip you selected (the picture or the sound).
  - Alt+Shift+[ and Alt+Shift+] fade both.
  - If both are selected, both change.
- **The clip menu** (right-click) gets **Match fades on picture and sound**, which copies the fades of the clip you clicked onto its partner.
- **Fade shapes** in the clip menu also change only the clip you clicked.
- **Linking two clips** (Ctrl+L) no longer copies the picture's fades onto the sound. Each keeps its own.

## J-cuts and L-cuts

- **Holding Alt while dragging a clip's edge** trims only that clip, not its partner. For example, Alt-drag the end of a clip's sound to the right, and the sound carries on after the picture ends.
- **Rolling the cut between two sound clips.** If the edge you Alt-drag touches the next (or previous) sound clip, the cut between them moves: one gets longer and the other shorter. This makes an L-cut or J-cut in one drag.
- **Limits are the same as for any trim:** not past the start or end of the file, never over another clip, always at least one frame long. Rolling also stops at the other clip's limits.
- **While dragging,** the preview shows the frame at the edge, as trims do now. A label shows how far the sound now runs before or after its picture, for example "Sound +0:01 12f".
- **Keyboard:** Alt+[ and Alt+] trim only the selected clip (picture or sound) to the playhead, like [ and ] do for both.
- **On the timeline,** a clip whose partner's edges don't line up shows a small mark at the uneven edge, so you can see where the sound runs on.
- **Plain trims (no Alt)** move both clips' edges by the same amount, keeping any J or L offset.
- **Moving** the clips moves both together, keeping the offset.
- **Splitting at the playhead** splits whichever clips the playhead crosses. The pieces on each side stay linked when both have a piece there.
- **Deleting and closing the gap** work as now, on both clips.

## What else changes

- **Undo:** every Alt-drag, roll and keyboard trim is one undo step.
- **Preview and export** already play each clip on its own track, so the sound plays exactly where its clip is. The export (1e) uses the same timeline.
- **Help:** the shortcuts list (F1) and the README describe the new keys and Alt-drags.

## Checks

- **Unit tests** on the edit model:
  - Alt-trims and rolls at every limit (first frame, last frame, a neighbour, one frame long).
  - Linked clips stay in sync after every operation (move, trim, roll, split, delete, close the gap, undo).
  - Fades change only on the clip asked for, or on both with Alt.
  - Matching fades, and linking two clips, keep each clip's own fades.
- **Whole-app tests**, each by mouse and by keyboard:
  - a fade on the sound only;
  - an L-cut by Alt-dragging the sound's end;
  - a J-cut by rolling the cut between two sound clips;
  - Match fades.
- **The preview:** playing across an L-cut, the sound is heard on the exact frames it should be, and the picture cuts where it should.
- **Version 1 and 2 projects** still open and play the same.
- **Everything else** runs as usual: all existing tests on both builds, no network requests, your test files unchanged, screenshots in every theme, and a manual test script of about 20 minutes.

## Roadmap changes, after "go"

- Add stop 1d2 between 1d and 1e, with the checks above.
- In stop 1c2, change "linked clips keep the same fades" to "linked clips keep the same fades unless you change one on its own (stop 1d2)".
