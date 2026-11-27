# Plan: curved envelopes, and envelopes that are easier to find

_2026-11-26, at the owner's request during stop 2c. **Approved by the owner with "go" on 2026-11-26**, with every recommended answer below._

## What the owner asked for

1. **Curves between envelope points**, not only straight lines, like the fade shapes.
2. **Envelopes that are easier to find.** The opacity envelope was hard to discover: it only shows after choosing Opacity in a small list above the timeline that says "No envelopes".

## Where it goes

Both go into **stop 2c** (version 1.4.0), before it's committed, since they build directly on its envelopes.

The project file stays at **format version 5**. Version 5 hasn't been released yet, so the curves can be added to it without a new version. Projects from 1.3.0 and earlier still open unchanged.

---

## 1. Curves between points

### What you can choose
Each section between two points gets a shape, using the same names as the fades:

| Shape | What it does |
|---|---|
| **Straight** (the default) | An even change from one point to the next, as now. |
| **Smooth** | Starts and ends gently, quickest in the middle. |
| **Fast** | Changes quickly at first, then settles. |
| **Slow** | Changes slowly at first, then speeds up. |
| **Hold** | Stays at the first point's value, then jumps at the next point ([question 2](#questions-for-the-owner)). |

### How you choose it
- **Right-click the line** between two points: a **Shape of this section** menu with the five shapes. The current one is ticked.
- **Right-click a point:** the same menu, for the section that starts at that point. It also has **Remove this point**.
- **The keyboard:** with a point selected, **C** cycles the shape of the section that starts at it. The menu key or Shift+F10 opens the point's menu.
- The line is drawn with its real curve, so you can see the shape on the clip.
- Every change is one undo step.

### What it affects
- **Volume:** the curve works in dB, as the straight lines do.
- **Pan:** the curve moves the sound between left and right.
- **Opacity:** the curve changes how see-through the picture is.
- **The export** follows the same curves as the preview. The checks will measure this, as they did for straight lines.

### Moving, trimming and splitting
- Moving a clip or a point keeps each section's shape.
- **Cutting through a curved section** (a split or a trim): the value at the cut stays exact, so there's no jump. Each half keeps the shape's name, so its bend changes slightly ([question 3](#questions-for-the-owner)).

---

## 2. Making envelopes easier to find

### Above the timeline
- The list gets a label and an icon: **Envelopes: Off**, **Envelopes: Volume**, **Envelopes: Pan**, **Envelopes: Opacity**. The toolbar still fits on one row at a normal window width; I'll check the narrowest window too.
  - _As built:_ with an icon or a longer label, the row no longer fit at the normal window width, so the list keeps its short names and no icon. Instead, it gets a coloured border while an envelope is showing, and a fuller tooltip. The other ways in (the clip menu, the marks, the side panel and the note) are all there.
- Hovering over it says what it does, and that **E** goes through the choices.

### On the clips
- **Right-click a clip** for a new **Envelopes** section in its menu:
  - a video or picture clip offers **Show the opacity envelope**;
  - a sound clip offers **Show the volume envelope** and **Show the pan envelope**.
  - Choosing one switches the view to that envelope, so the line appears at once on the clip.
  - When the clip already has that envelope, the entry is ticked, and **Remove the … envelope** sits next to it, as now.
- **Clips with an envelope get a small mark** in their corner, even with **Envelopes: Off**, so you can see which clips have one. Hovering over the mark says which envelopes they are, and clicking it shows the envelope.

### In the side panel
- **The Clip tab** (video and picture clips) gets an **Opacity over time** row under Opacity, with:
  - **Show the opacity envelope**;
  - how many points it has, or "None yet. Double-click the clip's line to add a point."
- **The Mixer**, for the selected sound clip, gets the same for **Volume over time** and **Pan over time**.

### A first-time hint
The first time an envelope shows and the clip has no points, a short note appears above the timeline: "Double-click the line to add a point. Drag a point to change it." It goes after the first point is added, and stays gone.

---

## Checks

- **Unit tests:**
  - each shape's values between points;
  - Hold;
  - cutting through a curved section;
  - undo;
  - reading and saving projects with shapes.
- **Whole-app tests:**
  - choosing a shape with the mouse and with C;
  - the new clip-menu entries;
  - the Clip tab and Mixer rows;
  - the mark on clips;
  - the toolbar still on one row.
- **Exports:**
  - a curved volume envelope, measured against the curve;
  - a Hold opacity envelope, checking the jump lands on the right frame.
- **Screenshots:** curved lines and the new menus in every theme.
- **Manual test:** a new part in `docs/manual-tests/2c-envelopes.md`, about 8 minutes more.

---

## Questions for the owner

1. **Should this go into 2c, before committing it?**
   I recommend **yes**: it changes how envelopes are saved, and doing it before 2c is released keeps the format at version 5.

2. **Should Hold be one of the shapes?**
   I recommend **yes**. It's for sudden changes, such as cutting the sound or the picture at an exact frame, and VEGAS has it too.

3. **When a split or trim cuts through a curved section, what should happen?**
   I recommend **each half keeps the shape's name, with the value at the cut exact**. It's simple and there's no jump; the bend changes a little. The other way is to add extra points at the cut so the curve stays exactly as it was. That's exact, but it leaves points you didn't add.

4. **Should the clips' envelope mark show even with Envelopes: Off?**
   I recommend **yes**. It's how you'd know a clip fades or moves without looking for it.

Reply "go" to accept every recommendation, or tell me which to change.
