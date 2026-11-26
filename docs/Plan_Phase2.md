# Plan: Phase 2, layers

_2026-11-24, after version 1.0.0. **Approved by the owner with "go" on 2026-11-24**, with every recommended answer in section 7._

Phase 1 made a cut editor: one picture track, one sound track, levels and fades, and MP4 export. Phase 2 adds layers: more tracks, pictures laid over each other, crossfades and transitions, titles, speed changes, preview copies for 4K, and more export formats.

This plan covers what the roadmap expects of Phase 2, what's already done, how each part works, the order of the stops, and the questions for you. The same rules as Phase 1 apply throughout: offline, your footage is never changed, plain words, every drag has a keyboard way, and every change can be undone.

---

## 1. What's already done

Some of the roadmap's Phase 2 items were built early, in Phase 1:

| Roadmap item | Where it was built |
|---|---|
| Still images on the timeline | Stop 1c |
| Fade handles on each clip's top corners, for picture and sound | Stop 1c2, made separate for picture and sound in 1d2 |
| Volume, fades and waveforms on the timeline (Echo) | Stop 1c2 |
| A mixer with track and master faders, mute, solo and meters | Stop 1c2 (one sound track for now) |

Phase 2 builds on these and doesn't redo them.

---

## 2. What Phase 2 adds

### 2.1 Several tracks

- **Add, remove, rename and reorder tracks**, for picture and for sound, up to 10 of each ([question 2](#7-questions-for-you)).
- **Each track's header** has:
  - its name;
  - for picture tracks, **Show or hide**;
  - for sound tracks, **Mute** and **Solo**;
  - for every track, **Lock** (its clips can't be selected or changed).
- **Pictures stack up:** a picture track higher in the list is drawn over the ones below it, as in other editors.
- **Dragging clips between tracks.** A clip lands on the track you drop it on.
  - A video's linked sound goes to the sound track with the same number: picture track 2 pairs with sound track 2. That track is added if it isn't there yet ([question 3](#7-questions-for-you)).
- **Making room still works as now.** Dropping onto a clip never covers it: the later clips move along, by the same amount on every track, so nothing drifts out of sync. Locked tracks move too, for the same reason; locking only stops you editing them.
- **The Mixer** gets a strip for every sound track, and each strip gets a **pan** control (left to right), using the −3 dB pan law already approved in the mixing plan.
- **Keyboard:**
  - Alt+Up and Alt+Down move the selected clips to the track above or below, as Alt+Left and Alt+Right already move them along (Ctrl+Up and Ctrl+Down stay as the clip level);
  - the track menu (Menu key or Shift+F10 on a header) adds, removes, renames and reorders;
  - on a focused track header, Alt+Up and Alt+Down move that track up or down.
- **The timeline scrolls up and down** when the tracks don't fit. The height bar from stop 1c2 still sets the track height.

### 2.2 Picture layers: position, size, crop, opacity and blend

Several picture tracks are only useful if a picture can sit on part of the frame, like picture-in-picture or a logo in a corner.

- **A Clip tab** next to Project media, Explorer and Mixer, showing the selected clip's settings.
- **Position and size:**
  - in the Clip tab, as numbers;
  - or by dragging the picture in the preview, with handles on its corners to resize it.
  - The picture snaps to the frame's edges and centre.
- **Crop:** each edge cut in by a number of pixels.
- **Opacity** (how see-through a clip is), for the whole clip, from 0 to 100%.
- **Each picture track** has an opacity and a **blend mode** (how it's laid over the tracks below): Normal, Add, Multiply or Screen. These are step D of the mixing plan.
- **Keyboard:** in the preview, the arrow keys move a selected picture 1 pixel (with Shift, 10). The Clip tab's fields take typed numbers.

### 2.3 Envelopes (step C of the mixing plan)

An envelope is a line across a clip with points you add and drag, so a value changes over time.

- **Sound:** volume and pan.
- **Picture:** opacity.
- **Editing:**
  - double-click the line to add a point;
  - drag a point to move it;
  - Delete removes the selected point.
- **Keyboard:**
  - Tab moves to the next point;
  - the arrow keys move it;
  - Insert adds a point at the playhead.
- Envelope points move, trim and split with their clips.
- The clip's level and fades from stop 1c2 still work, on top of the envelope.

### 2.4 Crossfades and transitions (the Boundary)

- **Overlapping two clips on a track makes a crossfade.**
  - Hold **Ctrl** while dropping or moving a clip onto the end of another, and it overlaps instead of pushing the later clips along.
  - Without Ctrl, dropping never covers anything, as now ([question 4](#7-questions-for-you)).
- **The overlap is the crossfade.** The later clip fades in over the earlier one, which fades out underneath it.
  - Dragging either edge of the overlap changes its length.
  - The linked sound crossfades too, over the same frames.
  - Sound crossfades keep the level steady through the middle (an equal-power fade) unless you choose another shape.
- **The Transitions tab** lists the transitions. Drag one onto the cut between two clips:
  - the later clips move back to make an overlap one second long (or as long as the clips allow);
  - dropping it onto an existing crossfade changes that crossfade's type.
- **The transitions:** Dissolve (the default), Dip to black, Dip to white, Wipe and Push. Wipe and Push go left, right, up or down, chosen in the clip menu ([question 5](#7-questions-for-you)).
- **Limits:**
  - at most two clips overlap at any frame on a track;
  - an overlap is never longer than either clip.
- **Keyboard:**
  - **Ctrl+T** adds a one-second dissolve at the cut nearest the playhead;
  - Tab reaches a crossfade, and Left and Right change its length by a frame (with Shift, 10).

### 2.5 Titles (Muse)

- **The Titles tab** lists title styles to drag onto a picture track:
  - Plain;
  - Heading (large, centred);
  - Lower third (a name and a line below it, near the bottom);
  - Credits (rolling up the screen).
- **A title is a clip with no media file.** It moves, trims, splits and fades like any other clip, and lasts 5 seconds at first.
  - Its text and look are set in the Clip tab.
  - You can drag it in the preview.
- **Its look:**
  - the text, over several lines;
  - the font and weight;
  - the size;
  - the colour;
  - an outline;
  - a box behind it, with its own colour and opacity;
  - left, centre or right alignment.
- **Fonts:** Inter and Inter Display, in all their weights ([question 6](#7-questions-for-you)).
  - Both come in the font package the app already ships, so nothing new is added.
  - Title colours and weights are your content, so the style rules don't apply to them, as the build prompt allows. Only the title palette file is exempt from the style guard.
- **Safe-area guides** in the preview, which can be turned on or off, show where text might be cut off on some screens.
- **Keyboard:** Ctrl+Shift+T adds a Plain title at the playhead, on the highest picture track. Typing goes straight into the Clip tab's text box.

### 2.6 Speed changes

- **A clip's speed,** from 25% to 400%, set in the Clip tab or by dragging the clip's end with **Ctrl+Alt** held, which stretches it ([question 7](#7-questions-for-you)).
- **The sound keeps its pitch** by default, so voices don't sound high or low. A box turns pitch-keeping off.
- **Each timeline frame** shows the source frame nearest to it.
- A video's sound changes speed with its picture, and they stay in sync.
- Reverse playback and smooth speed ramps aren't part of this plan.

### 2.7 Preview copies (Digital Ghosts)

4K footage plays, but scrubbing it is slower than 1080p (Phase 0 measured 96 ms a jump on average, against 29 ms). With several 4K layers, it would get worse.

- **What they are:** smaller copies of a video (half size, 1920 × 1080 for 4K), made in the background, used only for the preview.
  - They have a keyframe every 10 frames, so scrubbing is quick.
  - **The export always uses your original files.**
- **When they're made:** automatically for footage bigger than 1080p, which you can turn off in Settings. **Make preview copy** in Project media makes one for any file.
- **Where they go:** in the app's cache folder, counted in the cache limit. **Clear cache** deletes them, and they're made again when needed. A project never depends on them.
- **A Preview quality setting** under the preview: Full, Half or Quarter. Lower is smoother on slower PCs; it never changes the export.
- **Project media** shows a copy's progress, and "Preview copy ready".
- **Your footage is only read.** Copies are new files in the cache, never next to your footage.

### 2.8 More export formats

- **WebM with VP9 video and Opus sound:** plays in web browsers and is free of patent fees.
- **WebM with AV1 video and Opus sound:** smaller files than VP9 at the same quality, but slower to make.
- Both are made on the processor, because this PC's graphics card doesn't offer them through Electron (measured below).
- They use the same presets as MP4: the project's own size, 1080p30, 1080p60 and 4K30.
- The default stays MP4 (H.264 and AAC), which plays everywhere.

### 2.9 Left out of Phase 2 (each is a question)

- **ProRes** import and export: it needs FFmpeg ([question 8](#7-questions-for-you)).
- **A command line that renders a project** ([question 9](#7-questions-for-you)).
- **Sound effects** (EQ, compressor, noise reduction): step E of the mixing plan, which gets its own plan later.

---

## 3. Measured on this PC (2026-11-24)

Measured on the build PC (Ryzen 9 5900X, Radeon RX 7900 XTX), with Electron 44.7.2 (Chromium 152), in a scratch folder outside the repo. The test encoded simple drawn frames, so real footage will be slower: each stop re-measures with the test media.

| What | Result | What the app does |
|---|---|---|
| **Which encoders Electron offers** | H.264 and HEVC on the graphics card. VP9 and AV1 on the processor only. AAC and Opus sound. | WebM exports run on the processor. |
| **AV1 on the graphics card** (rechecked, as the roadmap asked) | **Still not offered** in Electron 44.7.2, although the RX 7900 XTX can do it. | AV1 is made on the processor. It's checked again whenever Electron is updated. |
| **VP9 speed** (processor) | 1080p: 99 frames a second. 4K: 32 frames a second. | 1080p30 is about 3× real time; 4K30 about real time. |
| **AV1 speed** (processor) | 1080p: 69 frames a second. 4K: 24 frames a second. | 1080p30 is about 2× real time; 4K30 a little slower than real time. |
| **H.264 on the graphics card**, same short test | 1080p: 64 frames a second. 4K: 21. | Lower than Phase 0's 86–140 because this run was only 60 frames, including start-up. Phase 0's figures stand. |
| **WebGL 2 and WebGPU** (faster ways of drawing) | Both available. | The fallback if drawing layers with the canvas is too slow (section 4.2). |
| **Writing WebM** | Mediabunny 1.66.2, which the app already ships, writes WebM and Matroska. | No new package. |

**Needs verification** (tested in the stop that needs it):
- whether 4 layers of 1080p30, or 2 of 4K30, play smoothly with the canvas, or need WebGL;
- how many videos the graphics card decodes at once before it slows down;
- keeping pitch when changing the speed of a long sound, without using too much memory;
- how fast preview copies are made.

---

## 4. How it works

### 4.1 The project file: format version 3

Version 3 adds the fields below. **Version 1 and 2 projects open unchanged**, with everything new at its default, and a test checks this. Projects saved by Phase 2 can't be opened by version 1.0, which already says plainly that the project was made by a newer version.

- **Tracks:** any number, in order, each with a name, plus:
  - lock;
  - for picture tracks: show or hide, opacity and blend mode;
  - for sound tracks: pan.
- **Clips:**
  - position, size and crop;
  - opacity;
  - speed and pitch-keeping;
  - envelopes for volume, pan and opacity, each a list of (frame, value) points;
  - for the later clip of an overlap, the transition's type and direction.
- **Title clips:** a clip with a title instead of a media file. The title holds its text, font, weight, size, colours, outline, box, alignment and style. Titles live in the project file, so nothing extra is saved anywhere.

Times stay in whole frames, as now, so nothing can drift.

### 4.2 Drawing the picture

Today the preview and the export draw one picture at a time with the same code (`src/renderer/src/media/draw.ts`). Phase 2 turns that into a **compositor**, still shared by both:

- For each frame, it finds every visible clip on every picture track, from the bottom up.
- It draws each one with its crop, position, size, opacity, track opacity and blend mode. During a transition, it draws both clips.
- Titles are drawn with the same text code in the preview and the export, so they match exactly.
- Each picture track decodes its own video, on the graphics card, and the next clip is opened before it's needed, as now.
- **The canvas does the blending on the graphics card:** opacity with `globalAlpha`; Add, Multiply and Screen with `globalCompositeOperation`. If 4 layers of 1080p or 2 of 4K aren't smooth that way, the compositor switches to WebGL 2. It's built into Chromium, so it needs no new package.
- With preview copies on, the preview reads the copy instead of the original. The export never does.

### 4.3 Sound

- Every sound track has its own fader, pan, mute and solo in the mixing graph that already exists (`mixGraph.ts`). The export uses the same graph, rendered offline.
- **Envelopes and crossfades** become scheduled ramps on the clip's level and pan, so they're smooth to the sample, as fades are now.
- **Keeping pitch at another speed** uses a standard method (WSOLA, which overlaps and adds short slices of the sound), written as plain, tested code in `src/shared`. The same code serves the preview and the export. It needs no new package.

### 4.4 The edit model

The rules in `src/shared/timeline.ts` change in two places, both tested at every limit:

- **Several tracks:** today's code assumes one track of each kind. It's changed to work with any number, and with clips moving between tracks.
- **Overlaps:** "nothing overlaps on a track" becomes "only a crossfade overlaps, and at most two clips at once". Every operation (move, trim, split, delete, close the gap, undo) keeps that true.

Linked clips stay in sync after every operation, as now.

### 4.5 No new packages

Everything above uses what's already shipped or built into Electron:
- canvas, WebGL 2 and WebCodecs;
- the Web Audio API;
- Mediabunny, for WebM;
- Inter Display, from the font package already shipped.

If a stop finds it needs something new, it stops and asks first, with the package's name, licence and size.

---

## 5. Stops

Each stop ends with the usual checks (build prompt, section 6), plus its own checks below. Versions go up by one minor number per stop, and the last stop is **2.0.0**.

| Stop | What | Version |
|---|---|---|
| **2a** | Several tracks | 1.1.0 |
| **2b** | Picture layers: position, size, crop, opacity and blend | 1.2.0 |
| **2b2** | Position and crop (added 2026-11-26, [Plan_PanCrop.md](Plan_PanCrop.md)); later stops move up one version | 1.3.0 |
| **2c** | Envelopes: volume, pan and opacity | 1.3.0 |
| **2d** | Crossfades and transitions (the Boundary) | 1.4.0 |
| **2e** | Titles (Muse) | 1.5.0 |
| **2f** | Speed changes | 1.6.0 |
| **2g** | Preview copies (Digital Ghosts) | 1.7.0 |
| **2h** | More export formats: WebM with VP9 or AV1 | 1.8.0 |
| **2i** | The 2.0 release | 2.0.0 |

**2a: several tracks.** The project file becomes version 3.
- Unit tests: every edit on several tracks; clips moving between tracks; linked clips stay in sync; locked tracks can't be edited.
- Version 1 and 2 projects open and play the same.
- Whole-app tests, by mouse and keyboard: add, rename, reorder and remove tracks; drag a clip between tracks; mute, solo and pan a second sound track.
- The export mixes every sound track, and matches the preview within 0.1 dB.

**2b: picture layers.**
- Each blend mode and opacity, checked pixel by pixel on generated colour fields, in the preview and in the export.
- A picture-in-picture lands in the right place to the pixel.
- Performance: 4 layers of 1080p30 play without dropped frames. 2 layers of 4K30 play smoothly at Half quality, or the stop reports what it gets.

**2c: envelopes.**
- An envelope's value is right on the exact frames, in the preview and the export (sound within 0.1 dB).
- Points move, trim, split and undo with their clips.

**2d: crossfades and transitions.**
- Each transition's frames are checked against what's expected at its start, middle and end.
- A sound crossfade keeps its level steady.
- Overlap rules hold after every edit. Without Ctrl, a drop still never covers anything.

**2e: titles.**
- A title's text appears at the same place and size in the preview and in the export.
- Text with Ω, accents and emoji draws correctly.
- Titles survive saving and reopening exactly.

**2f: speed changes.**
- At 50%, 200% and 33%, the frames shown match the expected source frames (counter fixture).
- Sound stays in sync within one frame.
- A 1 kHz tone at 50% with pitch-keeping is still 1 kHz.

**2g: preview copies.**
- A copy is made, used by the preview, and never by the export (the export's frames come from the original).
- Clearing the cache removes copies, and they're made again.
- Scrubbing 4K with a copy is at least as fast as 1080p is now.

**2h: more export formats.**
- WebM files are read back: the right codecs, duration, frame count and frame rate; frames match the timeline; sound in sync.
- Export times are measured for VP9 and AV1, and the time left is right.

**2i: the 2.0 release.**
- The full README.
- A manual test covering all of Phase 2.
- The installer, built and tested: the whole suite on the installed app, and install, trial mode and uninstall.
- THIRD-PARTY-NOTICES.md lists everything shipped.

---

## 6. Changes to the roadmap, after "go"

- Replace Phase 2's "expected contents" with the stops in section 5, and mark the items already built in Phase 1.
- Record the AV1 recheck: still not offered on the graphics card in Electron 44.7.2.
- Record the answers to the questions below.

---

## 7. Questions for you (answered: every recommendation accepted)

1. **The order of the stops.** Is section 5's order right: tracks, layers, envelopes, transitions, titles, speed, preview copies, then export formats?
   _I recommend this order. Each stop builds on the one before: transitions and titles need several tracks and the compositor. Preview copies could move earlier if 4K layers turn out slow in 2b; I'd tell you then._

2. **How many tracks?** Up to 10 picture tracks and 10 sound tracks?
   _I recommend 10 of each. It's plenty for this kind of editing, and it keeps the timeline and the test matrix manageable. The limit can be raised later without changing the file format._

3. **Where a video's sound goes.** When a video goes onto picture track 2, should its sound go onto sound track 2, which is added if needed?
   _I recommend yes. It's predictable, and it keeps each layer's sound apart in the mixer._

4. **Making a crossfade.** Should a crossfade be made by holding **Ctrl** while dropping or moving a clip onto another, and by dragging a transition onto a cut, while a plain drop still never covers anything?
   _I recommend yes. It keeps Phase 1's promise that a drop never covers anything, and Ctrl is easy to remember. VEGAS overlaps by default. I can make that a setting later if you prefer working that way._

5. **Which transitions?** Dissolve, Dip to black, Dip to white, Wipe and Push (each in four directions)?
   _I recommend these five. They cover nearly every real use. More shapes (iris, clock, zoom) can come later, with no change to the file format._

6. **Fonts for titles.** Only Inter and Inter Display, which ship with the app, or also the fonts installed on Windows?
   _I recommend Inter and Inter Display only in Phase 2. A project then looks the same on every PC, and it needs no permission prompt. Windows' fonts can follow in a later stop, which would warn when a project uses a font this PC doesn't have._

7. **Speed range and stretching.** Speeds from 25% to 400%, set in the Clip tab or by Ctrl+Alt-dragging a clip's end, with the sound's pitch kept by default?
   _I recommend yes. Reverse playback and speed ramps are less common, and can have their own plan later._

8. **ProRes.** Electron can't read or write ProRes, so it would need FFmpeg: about 90 MB more, an LGPL licence notice, and an open question about Apple's ProRes licensing (_needs verification_). Should ProRes wait?
   _I recommend it waits, with the clear "not supported yet" message staying as it is. Converting a ProRes file to H.264 in another program works today. If you need ProRes often, it gets its own plan._

9. **A command line that renders a project.** Should it be part of Phase 2?
   _I recommend moving it to Phase 4, alongside releases and the BC6 app kit. Electron needs a window for its video encoders, so a command line takes care to get right, and nothing in Phase 2 depends on it._

10. **Version numbers.** Stops 2a to 2h as 1.1.0 to 1.8.0, and the release stop as 2.0.0?
    _I recommend yes, matching how Phase 1 went from 0.1.0 to 1.0.0._

11. **The branch.** Phase 1 ended on branch `stop-1e`, which isn't merged into `main` yet. Should Phase 2 start on a new branch, `phase-2`, from where Phase 1 ended?
    _I recommend yes. `main` can be brought up to 1.0.0 whenever you want to push or publish it. I won't merge or push anything without your say-so._

