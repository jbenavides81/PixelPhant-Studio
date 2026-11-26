# Plan: slide-to-change numbers, and a Position and crop window

_2026-11-26, at the owner's request after stop 2b. **Approved by the owner with "go" on 2026-11-26**, with every recommended answer below. Stop 2b was committed first (6bc5723); this is stop 2b2._

## What the owner asked for

1. **In the Clip tab:** sliders, or numbers you can click, hold and slide up and down to change, instead of only typing them.
2. **A control directly on the picture,** like VEGAS's Event Pan/Crop: a window or view just for position, size and crop, where you work on the picture itself.

## Where it goes

A new stop, **2b2: Position and crop**, straight after 2b. Version 1.3.0.
- Stop 2b is built and tested, so I recommend committing it as it is first ([question 1](#questions-for-the-owner)).
- The later stops each move up one version (2c becomes 1.4.0, and so on). The last stop is still 2.0.0.

The project file doesn't change: everything here edits the same position, size, crop and opacity that 2b added.

---

## 1. Slide-to-change numbers (every number in the Clip tab)

**With the mouse:**
- Press on a number (or its label) and drag left or right, or up or down, to change it. The pointer turns into a two-way arrow over it.
- How much it changes:
  - **Position and crop:** a pixel for each pixel you move;
  - **Size:** half a percent;
  - **Opacity:** one percent.
- **Shift** while dragging goes 10 times faster; **Alt** goes 10 times finer.
- **The pointer never runs into the edge of the screen:** while you slide, it's hidden and held in place, so you can keep going as far as you like. This uses Chromium's built-in pointer lock, so there's no new package.
- Letting go ends the change, and **one slide is one undo step**.
- **Double-click** a number to put it back to its default: the middle, 100%, no crop, solid.
- **A click without moving** still lets you type, as now.

**Sliders** too, where a range makes sense:
- **Size:** 1% to 400%. Typing or sliding still reaches 1000%.
- **Opacity:** 0% to 100%.
- **The track's opacity:** 0% to 100%.

**Keyboard** (as now, plus):
- Up and Down arrow change a number a step, and Shift+Up and Shift+Down 10 steps.
- Page Up and Page Down change it 100 steps.

---

## 2. The Position and crop view (like VEGAS's Event Pan/Crop)

### How you open it
- **A small button on each video or picture clip** (a crop-frame icon), as VEGAS has on its events.
- **The clip menu:** Position and crop…
- **The Clip tab:** an **Open Position and crop** button.
- **The keyboard:** Ctrl+Shift+C on the selected clip.

### Where it opens
**In place of the preview** ([question 2](#questions-for-the-owner)): next to Timeline and File, the preview gets a third view, **Position and crop**.
- The timeline stays usable. Scrubbing or playing shows the clip's own frames there.
- It closes with **Done**, Escape, or by choosing Timeline again.
- Every change shows at once, and is one undo step per drag.

### Two tabs inside it

**Position** (where the picture sits in the finished frame):
- **The frame:** the whole frame, with the picture in it.
  - The area around the frame is shown dimmed, so a picture partly outside it is still visible and can be dragged back.
- **Moving and resizing the picture:**
  - drag the picture to move it;
  - drag a corner handle to resize it, keeping its shape ([question 4](#questions-for-the-owner));
  - drag an edge handle to crop that side from the frame view.
- **Snapping:** as in the preview (frame edges and middle), plus optional **guides**:
  - a rule-of-thirds grid;
  - the safe area, where text and faces won't be cut off on some screens.
- **Zoom:** Fit, 50%, 100% and 200%, and the mouse wheel. At 100% one picture pixel is one screen pixel, so placing exactly is easy.
- **Buttons:**
  - **Fill the frame:** large enough to cover it, cutting off what doesn't fit;
  - **Fit in the frame:** as large as fits (the default);
  - **Centre;**
  - **Put back.**

**Crop** (which part of the source picture is used):
- **The whole source picture**, as large as fits, with the kept part bright and the cut-off part darkened.
- **The crop rectangle:**
  - drag its edges and corners to change the crop;
  - drag inside it to move the kept part;
  - with **Keep the frame's shape** on, its shape stays the frame's shape (16:9 for a 1080p project), so the cropped picture fills the frame without black bars. This is how VEGAS's pan/crop is mostly used, to zoom in on part of a picture.
- **Buttons:** **Use the whole picture** (no crop), and **Zoom to the crop**, which sets the size so the kept part fills the frame.

**Under both tabs:** the same numbers as the Clip tab (position, size, crop, opacity), with slide-to-change.

**Keyboard:**
- Tab reaches the picture and each handle.
- The arrow keys move the picture or a handle a pixel (Shift: 10).
- + and − zoom the view.

### How it works
- It draws with the same code as the preview and the export (`draw.ts`), so what you see there is what you get.
- The Crop tab draws the source frame on its own, with the crop rectangle over it, in theme colours.
- No new packages.

---

## Left out (each could have its own plan later)

- **Changing these over time** (keyframes, as VEGAS's pan/crop has): a picture that drifts or zooms during a clip. Stop 2c adds points over time for volume, pan and opacity. Position, size and crop over time would need a further plan ([question 3](#questions-for-the-owner)).
- **Rotation.** Easy to draw, but it adds a field and a handle. I'd add it together with changes over time.
- **A separate window** that can go on a second monitor ([question 2](#questions-for-the-owner)).

---

## Checks for stop 2b2

- **Unit tests:**
  - slide amounts, with Shift, Alt and the limits;
  - double-click defaults;
  - Fill, Fit, Centre and Zoom to the crop give the right numbers for pictures of every shape (wider, taller, the same as the frame);
  - Keep the frame's shape keeps the crop's shape at every handle.
- **Whole-app tests, by mouse and keyboard:**
  - sliding a number (one undo step);
  - a slider;
  - opening the view all four ways;
  - moving and resizing in the Position tab;
  - cropping in the Crop tab, with and without the frame's shape;
  - Zoom to the crop.
- **The result:** the picture lands to the pixel where the numbers say, in the preview and in the export.
- **The usual checks:** everything runs on both builds, no network requests, your test files unchanged, screenshots of the view in every theme and at the three text sizes, and a manual test of about 20 minutes.

---

## Questions for the owner (answered: every recommendation accepted)

1. **Commit 2b first?** Stop 2b is built and every check passes. Should I commit it as it is, and add this as a new stop, 2b2?
   _I recommend yes. 2b then stays a clean, tested step, and 2b2 builds on it._
2. **Where should Position and crop open?** As a third view in the preview (Timeline, File, Position and crop), or as a separate window you can move, even to another monitor, as in VEGAS?
   _I recommend the third view in the preview. It's simpler, works on one screen, keeps the timeline in reach, and follows the app's single-window design. A separate window can follow later if you work with two monitors._
3. **Changes over time (keyframes)?** Should position, size and crop be able to change during a clip, as VEGAS's pan/crop can?
   _I recommend not in 2b2. It needs points on the timeline for these values, which is what 2c builds for volume, pan and opacity. It's best as its own plan once 2c shows how points feel to use._
4. **The corner handle's shape:** keep the picture's shape by default (Ctrl to stretch freely), or stretch freely by default?
   _I recommend keeping the shape by default, as now: stretched faces look wrong. Free stretching would also need a separate width and height, which the project file doesn't have yet. So for now, Ctrl would be left out rather than added._
