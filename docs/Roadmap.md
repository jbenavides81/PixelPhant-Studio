# PixelPhantΩ Studio roadmap

_2026-11-22. The Phase 0 plan may adjust it, with the owner's approval._

_**Changed 2026-11-22 (owner's request, before stop 1b):** a drag-and-drop way of working throughout, a tabbed panel with the project's media and a built-in file explorer, and making the app work well on AMD processors and graphics cards. See [Working with drag and drop](#working-with-drag-and-drop) and [Working well on AMD](#working-well-on-amd), and the additions marked **(added)** in stops 1b, 1c and Phase 2._

Every stop also passes the checks in section 6 of `docs/PixelPhant_Claude_Code_Prompt.md`: typecheck, unit and whole-app tests, zero network, style and contrast, unchanged input files, screenshots, a manual test script and the README. The **required checks** listed under each stop come on top of those.

| Phase | What it delivers | Starts with |
|---|---|---|
| 0 | The plan. No code. | This roadmap and the build prompt |
| 1 | PixelPhantΩ Studio 1.0: the cut editor | Approval of the Phase 0 plan |
| 2 | Layers: tracks, titles, transitions, audio, speed, preview copies, more formats | `docs/Plan_Phase2.md` |
| 3 | Colour, LUTs and captions | `docs/Plan_Phase3.md` |
| 4 | The ecosystem: shared BC6 app kit, backups, contributing, releases | `docs/Plan_Phase4.md` |

---

## Phase 0: plan

Write `docs/Phase0_Plan.md` with the 15 sections listed in the build prompt, then stop for "go".

It includes:
- the reuse list from ScribeForge and BC6 Business Manager;
- every dependency;
- the FFmpeg question (answered: none in Phase 1);
- the project format;
- measured performance targets.

These items stay marked "Needs verification" until they're tested:
- which codecs Electron's Chromium decodes on Windows;
- speed of software-only export on a PC without a hardware encoder;
- frame-accurate seeking with WebCodecs on long-GOP H.264.

---

## Phase 1: PixelPhantΩ Studio 1.0

### Stop 1a: the app

**The app:**
- The main window and navigation.
- Settings: BC6's 7 presets, Megalopolis, High Contrast, Match system and the three text sizes.
- About, with "by BC6", the licence and third-party notices (Mediabunny's MPL-2.0 notice included).
- Trial mode.
- The icon.
- The installer skeleton and the packaged-app test.

**Projects (empty for now):**
- New, Open, Save and Save as, and the recent-projects list (which can be cleared or turned off).
- The project file format, version 1.

**Test media:** a script generates fixture videos inside Electron with WebCodecs and Mediabunny. Each frame carries its own frame number. They include:
- short 1080p30 and 1080p60 H.264 clips;
- a 4K clip;
- a WAV tone and an AAC (.m4a) tone (WebCodecs cannot write MP3);
- a PNG;
- a damaged file and a zero-byte file;
- a file with a misleading extension.

**Required checks:**
- No FFmpeg ships: the packaged app contains no ffmpeg executable or library.
- Fixtures also include a variable-frame-rate file, a truncated file and a renamed non-video file.
- Saving a project and reopening it gives an identical project.
- Saving is atomic: a save killed halfway leaves the previous file intact.
- Zero network requests on both builds.

### Stop 1b: media and preview (Fragments)

**The editing screen (added):** the Project screen becomes the editor: a tabbed panel on the left, the preview on the right, and room for the timeline below (stop 1c). The panel has two tabs:
- **Project media:** everything imported into this project.
- **Explorer:** a built-in file explorer. It shows your Videos, Pictures, Music, Desktop, Downloads and Documents folders and your drives, lists folders and media files with their size and date, and lets you preview a file before adding it. Files are only ever read, never changed, moved or deleted from here. The last folder is remembered (and forgotten with the recent projects).

**Media:**
- Import by File > Import, by dragging files in from Windows' File Explorer, or by dragging them from the Explorer tab onto the Project media tab **(added)**.
- A media list with thumbnails, duration, resolution and frame rate.
- Files that can't be read show a plain message.
- Missing files are shown as offline, with Find file.

**Preview:**
- A player for one clip at a time.
- Play, pause, J/K/L shuttle, frame step, and jump to start and end.
- A timecode display.
- Audio plays in sync.

**Required checks:**
- Every fixture imports, or shows the right message. The damaged and zero-byte files never crash the app.
- Frame stepping lands on the exact frame, checked against the counter fixture's frame numbers.
- Thumbnails and waveforms go to the cache. Clearing the cache rebuilds them, and the project is unaffected.
- Input checksums are unchanged.
- Playback meets the Phase 0 smoothness target.
- **(added)** A file of more than 2 GB opens and seeks correctly through the app's file bridge.
- **(added)** The Explorer tab lists a folder's media, previews a file without adding it, and adding it puts it in Project media. Nothing in the folder changes.
- **(added)** On this PC (Ryzen 9 5900X, Radeon RX 7900 XTX), video decoding runs on the graphics card, and About says so.

### Stop 1c: the timeline (Conduit)

**Timeline:**
- One video track and one audio track. A clip's own audio comes along, linked, and can be unlinked.
- Drag clips from Media onto the timeline.
- Move clips, trim either edge, split at the playhead, delete, and ripple delete.
- **(added)** Drop files straight from Windows' File Explorer or the Explorer tab onto the timeline: they're added to Project media and placed where they're dropped, in one step.
- **(added)** While dragging, a faint outline shows where the clip will land, and a line shows what it will snap to.
- **(added)** Dragging a clip's edge shows the exact frame being cut at in the preview.
- **(added)** Drag the playhead, or along the ruler, to scrub.
- **(added)** Select several clips with a drag box or Ctrl+click, and move them together.
- **(added)** Dropping a clip onto another one pushes the later clips along to make room. Nothing is ever covered or overwritten by a drop.
- Snapping to clip edges and the playhead, which can be turned off.
- Zoom in and out, and scroll.
- Undo and redo for every edit.
- Everything works by keyboard, with the shortcuts listed in Help.

**Preview:** plays the timeline, not just one clip, with no gaps or jumps between clips. **(added)** A preview volume and mute, which change only what you hear while editing, never the export.

**Required checks:**
- Unit tests on the edit model cover every operation and its undo, including trims at the first and last frame.
- The preview frame at chosen timeline positions matches the expected source frame (counter fixture).
- Linked audio stays in sync after every operation.
- Input checksums are unchanged.
- **(added)** Every drag operation has a whole-app test that drags with the mouse, and a keyboard way to do the same thing.

### Stop 1c2: levels and fades (Echo) (added)

Added 2026-11-22, from [docs/Plan_Mixing.md](Plan_Mixing.md), step B, approved by the owner.

**Mixer:**
- A Mixer tab next to Project media and Explorer, with a strip for the sound track and a master strip.
- Each strip has a level fader in dB (silent to +12 dB, 0 dB by default; double-click resets it), mute and solo, and a peak meter with a short peak hold that turns to the warning colour above −1 dB.

**Clips:**
- A level for each sound clip, set by dragging its level line up or down.
- Fade in and fade out handles on each clip's top corners, for sound and picture (picture fades from and to black). Shapes: smooth (the default), linear, fast and slow.
- Normalize: sets a sound clip's level so its loudest point is at −1 dB.
- Every drag has a keyboard way, and every change can be undone in one step.

**The project file:** format version 2. Version 1 projects open unchanged, with everything at its default.

**Timeline layout** (from [docs/Plan_TimelineLayout.md](Plan_TimelineLayout.md), approved by the owner):
- The ruler has its labels on a row of their own, above the tick marks, with short times (`0:05`, `1:30`, `15f`) that never touch.
- A bar above the timeline is dragged (or moved with the arrow keys) to make the timeline taller. The tracks grow with it, up to twice their size, and the height is remembered.

**Required checks:**
- The mix is made by one piece of code, shared by playback and (in 1e) export. Rendered offline, levels match what was set within 0.1 dB, and a fade starts silent and reaches full level on the exact frames it should.
- Picture fades show the right darkness on the exact frames.
- Fades and levels move, trim, split and undo with their clips; linked clips keep the same fades unless you change one on its own (stop 1d2).
- Version 1 projects still open.
- **(added)** Ruler labels never overlap and show the right time at every zoom. The timeline's height changes by mouse and keyboard and is remembered, and editing works with tall tracks.
- Input checksums are unchanged.

### Stop 1d: autosave and recovery (the Custodian)

**Autosave:**
- Writes to a recovery file about every minute and after big edits.
- Never overwrites the saved project.

**Recovery:**
- After a crash or forced close, the next launch offers to recover, showing when the recovery file was saved.
- Choosing not to recover keeps the recovery file until the owner discards it.

**Unsaved changes:** closing or opening another project asks first.

**Required checks:**
- A test kills the app mid-edit. On relaunch it recovers the edit, and the saved project is unchanged.
- A damaged recovery file shows a plain message and doesn't block opening the app.

### Stop 1d2: separate picture and sound edits (added)

Added 2026-11-24, from [docs/Plan_SplitEdits.md](Plan_SplitEdits.md), approved by the owner.

**Fades:**
- A fade handle changes only the clip you grabbed, the picture or the sound. Holding Alt changes both.
- Shift+[ and Shift+] fade the selected clip only; Alt+Shift+[ and Alt+Shift+] fade both.
- The clip menu's **Match fades** copies a clip's fades onto its partner. Fade shapes change only the clip the menu is on.
- Linking two clips keeps each one's fades.

**J-cuts and L-cuts:**
- Holding Alt while dragging a clip's edge trims only that clip, so the sound can start before its picture or carry on after it. Where another clip touches that edge, the cut between them moves instead (a roll).
- Alt+[ and Alt+] trim only the selected clip to the playhead.
- Linked clips stay linked and in sync; plain trims and moves keep the offset. A small mark shows where a clip runs past its partner.

**Required checks:**
- Unit tests: Alt-trims and rolls at every limit; linked clips stay in sync after every operation; fades change only where asked; Match fades and linking keep each clip's own fades.
- Whole-app tests, by mouse and keyboard: a fade on the sound only; an L-cut; a J-cut by rolling; Match fades.
- Playing across an L-cut, the sound comes from the right clip on the exact frames.
- Version 1 and 2 projects still open and play the same. Input checksums are unchanged.

### Stop 1e: export (Resonance)

**Export:**
- MP4 (H.264 and AAC), with presets of 1080p30, 1080p60 and 4K30, and "Match project".
- Progress, time left, and Cancel.
- Export always writes a new file. An existing file name asks before replacing.
- A temporary file is used until the export succeeds.

**Required checks:**
- Exported files are read back with Mediabunny: the right duration, frame count, resolution, frame rate and codecs.
- Frames at chosen positions match the timeline (counter fixture).
- Audio and video stay in sync to within one frame.
- Cancelling leaves no partial file behind.
- File names with spaces, Unicode (including Ω) and shell characters export correctly.
- Input checksums are unchanged.
- The export time meets the Phase 0 target.
- From the Phase 0 plan: the processor-only encoder is tested by forcing it, and HEVC is offered only where the PC can make it.

### Stop 1f: 1.0 release

**Release:**
- The full README.
- A manual test script covering all of Phase 1.
- The installer, built and tested.
- Version 1.0.0.

**Required checks:**
- The whole suite passes on the packaged app.
- A fresh install, trial mode and an uninstall all work, and the uninstall leaves the owner's projects alone.
- THIRD-PARTY-NOTICES.md lists everything shipped, Mediabunny included.

---

## Phase 2: layers

From [docs/Plan_Phase2.md](Plan_Phase2.md), approved by the owner on 2026-11-24 with every recommendation. The details of each part are in the plan.

**Already built in Phase 1:** still images (1c); fade handles on each clip's top corners (1c2, separate for picture and sound in 1d2); volume, fades and waveforms on the timeline, and the mixer (1c2).

**Decisions (plan, section 7):**
- Up to 10 picture tracks and 10 sound tracks. A video on picture track 2 puts its sound on sound track 2.
- A crossfade is made by holding Ctrl while dropping or moving a clip onto another, or by dragging a transition onto a cut. A plain drop still never covers anything.
- Transitions: Dissolve, Dip to black, Dip to white, Wipe and Push.
- Titles use Inter and Inter Display only.
- Speeds from 25% to 400%, with the sound's pitch kept by default.
- ProRes waits (it would need FFmpeg). The command line moves to Phase 4.
- AV1 encoding on the graphics card was checked again on 2026-11-24: still not offered in Electron 44.7.2, so WebM exports run on the processor.

| Stop | What | Version |
|---|---|---|
| 2a | Several tracks | 1.1.0 |
| 2b | Picture layers: position, size, crop, opacity and blend | 1.2.0 |
| 2b2 | Position and crop: slide-to-change numbers, and a view like VEGAS's Event Pan/Crop (added) | 1.3.0 |
| 2c | Envelopes: volume, pan and opacity | 1.4.0 |
| 2d | Crossfades and transitions (the Boundary) | 1.5.0 |
| 2e | Titles (Muse) | 1.6.0 |
| 2f | Speed changes | 1.7.0 |
| 2g | Preview copies (Digital Ghosts) | 1.8.0 |
| 2h | More export formats: WebM with VP9 or AV1 | 1.9.0 |
| 2i | The 2.0 release | 2.0.0 |

### Stop 2a: several tracks

**Tracks:**
- Add, remove, rename and reorder picture and sound tracks, up to 10 of each.
- Each header has its name and Lock; picture tracks have Show or hide; sound tracks have Mute and Solo.
- Pictures higher in the list are drawn over the ones below.
- Clips drag between tracks. A video's linked sound goes to the sound track with the same number, added if needed.
- Dropping still never covers anything: later clips move along on every track, locked ones included.
- The Mixer has a strip for every sound track, each with pan (−3 dB pan law).
- Keyboard: Alt+Up and Alt+Down move clips between tracks; the track menu adds, removes, renames and reorders.

**The project file:** format version 3. Version 1 and 2 projects open unchanged.

**Required checks:**
- Unit tests: every edit on several tracks; clips moving between tracks; linked clips stay in sync; locked tracks can't be edited.
- Version 1 and 2 projects open and play the same.
- Whole-app tests, by mouse and keyboard: add, rename, reorder and remove tracks; drag a clip between tracks; mute, solo and pan a second sound track.
- The export mixes every sound track, and matches the preview within 0.1 dB.

### Stop 2b: picture layers

**The Clip tab:** the selected video or picture clip's position (its middle, in project pixels), size (100% fills the frame), crop (in the picture's own pixels) and opacity. Every field takes typed numbers.

**In the preview:** the selected picture's outline. Drag it to move the picture, or a corner to resize it keeping its shape; it snaps to the frame's edges and middle. The arrow keys move it a pixel (Shift: 10).

**Each video track:** an opacity and a blend mode (Normal, Add, Multiply, Screen), from its menu.

**The project file:** format version 4. Older projects open unchanged.

**Required checks:**
- Each blend mode and opacity, checked pixel by pixel against its formula in the preview, and the export matching the preview.
- A picture-in-picture lands in the right place to the pixel.
- Performance: 4 layers of 1080p30 play without dropped frames. 2 layers of 4K30 play smoothly, or the stop reports what it gets (Half quality comes with preview copies, stop 2g).

### Stop 2b2: Position and crop (added)

Added 2026-11-26, from [docs/Plan_PanCrop.md](Plan_PanCrop.md), approved by the owner.

**The Clip tab:** every number can be slid by pressing on it and dragging (Shift: faster, Alt: finer; the pointer is held in place while sliding), and double-clicked back to its default. Sliders for size, opacity and the track's opacity.

**The Position and crop view,** a third view in the preview (next to Timeline and File), opened from a button on each picture clip, the clip menu, the Clip tab or Ctrl+Shift+C:
- **Position:** the frame with the picture, the area around it dimmed; move, resize (keeping its shape) and crop from the edges; snapping, a rule-of-thirds grid and the safe area; zoom; Fill, Fit, Centre and Put back.
- **Crop:** the whole source picture with a crop rectangle, optionally keeping the frame's shape; Use the whole picture, and Zoom to the crop.

**Required checks:**
- Unit tests: slide amounts and limits; defaults; Fill, Fit, Centre and Zoom to the crop for pictures of every shape; the frame's shape kept at every crop handle.
- Whole-app tests, by mouse and keyboard: sliding a number (one undo step); a slider; opening the view all four ways; moving, resizing and cropping in it; Zoom to the crop.
- The picture lands to the pixel where the numbers say, in the preview and the export.

### Stop 2c: envelopes (step C of the mixing plan)

**Envelopes:** lines across a clip with points, so a value changes over time:
- sound clips: **volume** (in dB, on top of the clip's level and fades) and **pan**;
- picture clips: **opacity** (on top of the clip's opacity and fades).

**On the timeline:** an **Envelopes** choice above it (Off, Volume, Pan, Opacity; the E key goes through them) shows that envelope on every clip it applies to.
- Double-click the line to add a point; drag a point to move it; Delete removes the selected point.
- Keyboard: Tab goes from point to point; Up and Down change its value, Left and Right move it a frame (Shift: 10); Insert adds a point at the playhead on the selected clip.
- The clip menu removes a clip's envelope.

**Curves and finding envelopes** ([docs/Plan_EnvelopeCurves.md](Plan_EnvelopeCurves.md), added at the owner's request):
- each section between two points has a shape: Straight, Smooth, Fast, Slow or Hold. Right-click the line or a point, or press C on a point;
- the clip menu's **Show the … envelope**, a small mark on clips with an envelope that isn't showing, **Opacity over time** in the Clip tab, **Volume** and **Pan over time** in the Mixer, and a first-time note on adding points.

**Points stay with their clips:** they move with the clip; trimming or splitting keeps the line's shape, adding a point where it's cut. Every change is one undo step.

**The project file:** format version 5. Older projects open unchanged.

**Required checks:**
- An envelope's value is right on the exact frames, in the preview and the export (sound within 0.1 dB).
- Points move, trim, split and undo with their clips.
- Whole-app tests, by mouse and keyboard: adding, dragging and deleting points on each kind of envelope.
- A curved volume section and a Hold opacity section in the export, measured against the curve and the exact frame.

### Stop 2d: crossfades and transitions (the Boundary)

**Crossfades:** two clips overlapping on a track. Holding **Ctrl** while dropping or moving a clip (or project media) onto another overlaps them; without Ctrl, a drop still never covers anything. A video's sound crossfades over the same frames.
- **The Transitions tab:** Dissolve, Dip to black, Dip to white, Wipe and Push (Wipe and Push left, right, up or down). Drag one onto a cut: the later clips move back to make a one-second overlap, or as long as the clips allow. Onto a crossfade, it changes its type. **Add at playhead** in the tab, and **Ctrl+T** (a Dissolve), do the same at the cut nearest the playhead.
- **On the timeline:** a box with a cross over the overlap. Drag either end to change its length; Tab to it, then Left and Right change it a frame (Shift: 10) and Delete removes it; its menu (right-click, Menu key or Shift+F10) sets the transition, the direction, the sound crossfade's shape (equal power or straight) and the length.
- **Limits:** at most two clips overlap at once, never one inside another; nothing is split inside a crossfade.
- **Added at the owner's request (2026-11-27):** while a clip is dragged over another without Ctrl, a note says to hold Ctrl to overlap them; and on a tall window the timeline starts with room for two video and two sound tracks (on the first window size, as before).

**The project file:** format version 6. Older projects open unchanged.

**Required checks:**
- Each transition's frames are checked against what's expected at its start, middle and end, in the preview and the export.
- A sound crossfade keeps its level steady.
- Overlap rules hold after every edit. Without Ctrl, a drop still never covers anything.
- Whole-app tests, by mouse and keyboard: Ctrl-dragging, a crossfade's length and menu, Ctrl+T, the Transitions tab, undo.

### Stop 2e: titles (Muse)

**The Titles tab:** Plain, Heading, Lower third and Credits (rolling up the screen), to drag onto a video track or add at the playhead. **Ctrl+Shift+T** adds a Plain title at the playhead, over everything (on a new video track above, if the highest one is busy there).
- A title is a clip with no media file, 5 seconds long at first. It moves, trims, splits, fades and crossfades like any clip.
- **The Clip tab:** its text (several lines), style, font (Inter or Inter Display), weight (all nine), size, colour, an outline, a box behind it (colour and how solid), alignment and where it sits. A new title opens here, ready to type.
- **In the preview:** drag it to move it, a corner to resize its letters, the arrow keys to nudge it. A safe-areas button shows the action-safe and title-safe guides.

**The project file:** format version 7. Older projects open unchanged.

**Required checks:**
- A title's text appears at the same place and size in the preview and in the export.
- Text with Ω, accents and emoji draws correctly.
- Titles survive saving and reopening exactly.
- Whole-app tests, by mouse and keyboard: the Titles tab, Ctrl+Shift+T, typing, the look, dragging in the preview, undo.

### Stop 2f: speed changes

**A clip's speed,** 25% to 400%, in the Clip tab (for a video or a sound clip) or by Ctrl+Alt-dragging its end. Slower makes it longer and the clips after it move along; faster makes it shorter.
- Each timeline frame shows the source frame nearest to it. A video's sound changes speed with its picture, and they stay in sync.
- **The sound keeps its pitch** by default (WSOLA, plain tested code in `src/shared/stretch.ts`, the same for the preview and the export); a box turns it off.
- Fades and envelope points stretch with the clip; a mark on the clip shows its speed.

**The project file:** format version 8. Older projects open unchanged.

**Required checks:**
- At 50%, 200% and 33%, the frames shown match the expected source frames (counter fixture).
- Sound stays in sync within one frame.
- A 1 kHz tone at 50% with pitch-keeping is still 1 kHz.
- Whole-app tests, by mouse and keyboard: the Clip tab's speed, Ctrl+Alt stretching, the pitch box, undo.

### Stop 2g: preview copies (Digital Ghosts)

**Preview copies:** smaller copies of a video (at most 1920 × 1080, a keyframe every 10 frames), made in the background with Mediabunny's converter (already shipped), used only by the preview.
- Made by themselves for footage bigger than 1080p (a Settings switch turns that off); **Make preview copy** in Project media makes one for any video. Project media shows the progress, then **Preview copy ready**.
- Kept in the cache folder, written in pieces, counted in the cache limit. **Clear cache** deletes them (closing any the preview has open first), and they're made again.
- **The export always uses the original files.** The footage is only read.
- **Preview quality** under the preview: Full, Half or Quarter, kept in Settings. It never changes the export.

**Required checks:**
- A copy is made, used by the preview, and never by the export (the export's frames come from the original).
- Clearing the cache removes copies, and they're made again.
- Scrubbing 4K with a copy is at least as fast as 1080p is now.

### Stop 2h: more export formats

**The Export dialog's Kind of file:** MP4 with H.264 and AAC (the default, it plays everywhere), WebM with VP9 and Opus, or WebM with AV1 and Opus.
- The same sizes as MP4: the project's own, 1080p30, 1080p60 and 4K30 (HEVC stays MP4-only). Bitrates for the same quality: VP9 at 70% of H.264's, AV1 at 50%; Opus at 160 kbit/s.
- On the graphics card where the PC offers it; on the processor otherwise (the build PC: VP9 and AV1 on the processor). Mediabunny, already shipped, writes the WebM.
- The file's name follows the kind (`.mp4` or `.webm`), in the dialog and Windows' Save dialog.

**Required checks:**
- WebM files are read back: the right codecs, duration, frame count and frame rate; frames match the timeline; sound in sync.
- Export times are measured for VP9 and AV1, and the time left is right.

### Stop 2i: 2.0 release

**Release:**
- The full README.
- A manual test covering all of Phase 2 (`docs/manual-tests/v2-full.md`), on the installed app.
- The installer, built and tested.
- Version 2.0.0.

**Required checks:**
- The whole suite passes on the installed app's files (the packaged app).
- A fresh install, trial mode and an uninstall all work, and the uninstall leaves the owner's projects alone.
- THIRD-PARTY-NOTICES.md lists everything shipped.

**Not in Phase 2:** ProRes (it waits for its own plan), a command line (Phase 4), and sound effects such as EQ (step E of the mixing plan, its own plan later).

## Phase 3: colour and captions

From [docs/Plan_Phase3.md](Plan_Phase3.md), approved by the owner on 2026-11-28 with every recommendation. The details of each part are in the plan.

**Decisions (plan, section 10):**
- Colour: exposure, contrast, saturation, temperature, tint, and Shadows, Midtones and Highlights wheels, on clips and on whole video tracks.
- LUTs: `.cube` files, after the clip's colour by default (a switch puts them first). A project points at a LUT file, like media.
- Scopes: waveform, vectorscope and histogram, in a Scopes tab.
- Up to 4 caption tracks. SRT and WebVTT import.
- Exported captions are burned in, or written as an `.srt` file next to the video. Captions inside the video file wait.
- Speech-to-text: Transformers.js and ONNX Runtime Web, in the renderer, on the graphics card, measured before the packages are added (whisper.cpp is the fallback). Whisper base ships with the installer; Whisper small can be added by hand.
- Built on branch `phase-3`.

| Stop | What | Version |
|---|---|---|
| 3a | Colour adjustments, looks, before and after, copy and paste | 2.1.0 |
| 3b | LUTs | 2.2.0 |
| 3c | Scopes | 2.3.0 |
| 3d | Caption tracks, importing and editing | 2.4.0 |
| 3e | Exporting captions: burned in and as files | 2.5.0 |
| 3f | Captions from speech | 2.6.0 |
| 3g | The 3.0 release | 3.0.0 |

Each stop's checks are in [docs/Plan_Phase3.md](Plan_Phase3.md), section 8, and are copied here as each stop starts.

### Stop 3a: colour adjustments

From the plan, section 2.1:
- The Clip tab's Colour part: exposure, contrast, saturation, temperature and tint; Shadows, Midtones and Highlights, each with a level and a colour wheel.
- Looks: Black and white, Warm, Cool, Faded and Punchy, which just set the numbers.
- Colour on whole video tracks, after each clip's own.
- Copy colour and Paste colour (Ctrl+Alt+C, Ctrl+Alt+V).
- Before and after in the preview, never in the export.
- Worked out on the graphics card with WebGL 2, by the same code in the preview and the export. Project format version 9.

**Required checks:**
- Each adjustment is checked on generated frames against the expected colour numbers, to within one step in 255.
- The preview and the export match frame by frame, with colour on several layers and through a transition.
- A clip with no colour settings draws exactly as in 2.0.
- 4 layers of 1080p30 and 2 of 4K30, each with colour, still play with no dropped frames.
- Version 8 projects open unchanged.

### Stop 3b: LUTs

From the plan, section 2.2:
- `.cube` LUTs imported like media, listed under their own heading, LUTs.
- On a clip or a whole video track: dragged onto it, or chosen in the Colour part.
- Strength from 0 to 100%; after the other colour settings, or before them for camera LUTs.
- 3D LUTs up to 65 points each way, and 1D LUTs up to 65,536 points.
- The project points at the LUT file: offline and Find file as for media, and exporting waits for it. Project format version 10.

**Required checks:**
- Generated `.cube` files (an identity LUT, a known colour shift, a 1D LUT) give the expected colours, to within one step in 255.
- Damaged, huge and wrongly-encoded `.cube` files give plain messages, and the app keeps working.
- A moved LUT shows as offline, Find file links it again, and exporting waits for it.
- The LUT file's checksum is unchanged after import, editing and export.

### Stop 3c: scopes

From the plan, section 2.3:
- A Scopes tab next to Mixer, showing the timeline's frame at the playhead.
- Waveform: brightness from left to right across the frame.
- Vectorscope: how strong each colour is, with marks for colour bars, the strongest colour video can hold, and skin tones.
- Histogram: how much of the picture is at each level, for red, green and blue.
- They update as the colour changes, and while the preview plays, as often as the PC allows without making playback stutter. They read a small copy of the frame, made on the graphics card.

**Required checks:**
- On generated frames (colour bars, a grey ramp), each scope shows the expected shape and positions.
- Playing 4K with the scopes open drops no frames.

### Stop 3d: caption tracks

From the plan, sections 3.1 to 3.3:
- Caption tracks below the sound tracks, up to 4 (one for each language), each with a name, a language, lock, hide and a style.
- A caption is a clip with text: it moves, trims and splits like any other clip; captions on a track never overlap.
- Ctrl+Shift+K adds a caption at the playhead, ready to type; Enter in the text box, then Tab, goes on to the next one.
- Reading speed marks: more than 20 letters a second, or a line over 42 letters, gets a mark and a note. Nothing is changed for you.
- Import captions (File, or dropped on the timeline): SRT and WebVTT, onto a new caption track, from the start of the timeline or the playhead. UTF-8, UTF-16 and Windows' Western European encoding; bold and slanted kept, other markup removed with a note; times rounded to the nearest frame.
- Each caption track's style (Inter or Inter Display, weight, size, colour, outline, box, bottom or top), drawn in the preview by the same code the export will use. Project format version 11.

**Required checks:**
- SRT and WebVTT files, including generated awkward ones (UTF-16, the Western European encoding, missing blank lines, overlapping times, emoji and Ω), import with the right text and times, to the frame.
- Damaged files give a plain message naming the line.
- Every edit (move, trim, split, delete, typing) can be undone, and captions stay in their track's rules.
- Captions are edited entirely by keyboard.

### Stop 3e: exporting captions

From the plan, section 3.4:
- The Export dialog's **Captions** part: one caption track, burned into the picture, written as an `.srt` file next to the video (`My film.srt`), or both.
- The separate file has the video's safety: written as `.partial` and renamed at the end, and asked about before replacing a file that's there.
- **File > Export captions** writes a caption track as `.srt` or `.vtt`, without making a video.

**Required checks:**
- Burned-in captions are read back from the exported frames: in the right place, at the right frames, matching the preview.
- The `.srt` file written by the export, read back, has the same text and times as the timeline, to the frame.
- Exporting captions only, as `.srt` and `.vtt`, gives files other programs read (checked against the SRT and WebVTT rules).

### Stop 3f: captions from speech

From the plan, section 4:
- **Make captions from speech** (in a track's menu, or a sound clip's menu) listens to the timeline's mix, or one clip, and writes captions onto a new caption track.
- The language is found by itself, or chosen. Words are grouped into captions of up to two lines of 42 letters and at most 7 seconds, breaking at pauses and sentence ends.
- A progress bar and Cancel; it runs while you keep working. Everything runs on this PC.
- Option A, measured first: Transformers.js and ONNX Runtime Web, with Whisper base shipped with the installer.

**Required checks:**
- Measured first: the speed and memory of option A on this PC, reported before any package is added.
- Spoken test sentences (made with Windows' text-to-speech) come back with their words, allowing for small mistakes, at the right times, within a few frames.
- Cancel stops it straight away and leaves the timeline as it was.
- Zero network requests while it runs, on the development build and the packaged app.

### Stop 3g: 3.0 release

**Release:**
- The full README.
- A manual test covering all of Phase 3 (`docs/manual-tests/v3-full.md`), on the installed app.
- The installer, built and tested.
- Version 3.0.0.

**Required checks:**
- The whole suite passes on the installed app's files (the packaged app).
- A fresh install, trial mode and an uninstall all work, and the uninstall leaves the owner's projects alone.
- THIRD-PARTY-NOTICES.md lists everything shipped, the speech model included.

**Not in Phase 3:** colour over time, curves and masks, HDR and colour management, exporting LUTs, captions inside the video file, translation, and ASS/SSA captions (plan, section 7).

## Phase 4: the ecosystem

Planned in [docs/Plan_Phase4.md](Plan_Phase4.md), approved with "go" on 2026-11-30, on the branch `phase-4`.

| Stop | What | Version |
|---|---|---|
| 4a | Backups to a synced folder | 3.1.0 |
| 4b | Rendering from the command line | 3.2.0 |
| 4c | The BC6 app kit | 3.3.0 |
| 4d | Contributing, and checks on GitHub | no new version |
| 4e | Releases | 3.4.0 |

Stops 4d and 4e wait until the repo is on GitHub (plan, question 9). Each stop's checks are added here as it starts.

### Stop 4a: backups

From the plan, section 3:
- **Settings, Backups:** a folder you choose (OneDrive's suggested), off at first; a copy of the project file each time it's saved with changes; the newest 20 kept (5 to 100).
- **File > Open a backup…** opens one as a copy, never replacing the project file.
- Only the project file is copied, never media.

**Required checks:**
- A save makes one copy, and a second save with nothing changed makes none.
- The copy opens with exactly the same project.
- 20 kept: the 21st save removes the oldest copy, and nothing else in the folder.
- A missing or unusable folder: the project still saves at once, and the message says why the backup failed.
- No half-written copy is ever left under a real name.
- Media files and LUTs are only read: checksums unchanged.

### Stop 4b: rendering from the command line

From the plan, section 4:
- `pixelphant --render "My film.pphant" --out "My film.mp4"` renders a project without showing the window, with the same export code as File > Export.
- Choices as the Export dialog: `--preset`, `--kind`, `--captions`, `--caption-file`, `--replace`; `--help` lists them.
- Plain progress and messages, and exit codes for scripts; the same rules as the window (no network, files only read, `.partial` until finished).

**Required checks:**
- A command-line render and a window export of the same project give the same frames and sound.
- A missing project, a damaged one, missing media, and a file already there each give a plain message and a non-zero exit code, and leave no `.partial` file.
- Zero network requests, on the development build and the packaged app.

### Stop 4c: the BC6 app kit

From the plan, section 5:
- A new repo, `bc6-app-kit`, next to this one, with the parts both apps share and their own tests: the network block, window placement, safe file writing, the settings store, the style guard and contrast check, BC6's theme presets, and trial mode.
- This app carries an exact copy in `src/kit/`, with `kit.json` naming the kit's version and each file's checksum; `npm run kit:update` copies a newer version in.
- Unchanged in what the app does. ScribeForge isn't touched: it takes up the kit in its own plan.

**Required checks:**
- Every existing test passes, on the development build and the packaged app.
- The kit's own tests pass in its repo.
- A copy changed by hand in `src/kit/` makes a test fail, naming the file.

### Stop 4d: contributing

From the plan, section 6:
- Issue forms (Report a problem, Suggest an idea), blank issues off, and security problems sent to GitHub's private reporting.
- A pull request checklist, `CONTRIBUTING.md`, `SECURITY.md` and a short code of conduct.
- GitHub checks on Windows for every pull request and push to main: install from the lock file, the speech model, typecheck, unit tests, and the whole-app tests on the development build (zero-network check included). The packaged-app tests run on request, before a release.
- Settings only the owner can change on GitHub are listed in the stop's report.
- Found by the first run on GitHub: the app decoded video only on the graphics card, so on a PC without one (as GitHub's machines are) previews and thumbnails stayed blank. Video now falls back to the processor; the two tests that check the graphics card is used check the processor is used instead there.
- Found by the second run ([docs/Plan_SmallScreens.md](Plan_SmallScreens.md), approved with "go" on 2026-11-30): in a small window (GitHub's screen is 1024 × 768) the editor didn't fit, and its lists shrank to nothing under notes and tabs. Small windows now get an icons-only menu, a one-line header, a wider side panel, a timeline that leaves about 300 pixels above it, and a panel that scrolls when it must. In the app's first window size, or bigger, nothing changes. On GitHub, the 8 tests that check playback and export speed check everything except the speed figures, with a note saying so, because its machines have no graphics card.
- Found by the owner's testing ([docs/Plan_PreviewCopyFixes.md](Plan_PreviewCopyFixes.md), approved with "go" on 2026-12-03): a preview copy kept being made after its file was removed, and couldn't be stopped. Removing a file now stops its copy, and a **Stop** button stops one. A drop the timeline turns down (a locked track, a caption track) now says why, and a file still being checked says so. A new **Captions** menu has every way to add captions. The owner once saw a drop do nothing while a copy was made; a test drops a file 10 times during a copy, on a new 40-second 4K test file, and it hasn't happened again.

**Required checks:**
- On GitHub, after the owner pushes: the checks run and pass on a pull request.
- The issue forms and the pull request checklist show on GitHub.
- Every command in `CONTRIBUTING.md` exists, and every link in it leads somewhere (a test).
- Every whole-app test passes in a 1024 × 728 window as well as the usual one, and a test checks the small layout at every text size.
- Stop, and removing a file, stop its preview copy and leave nothing in the cache; the Captions menu's items each work (tests).

### Stop 4e: releases (3.4.0)

From the plan, section 7:
- `CHANGELOG.md`, with a section for every version back to 0.1.0, from each stop's commit message, in plain words.
- `npm run release`: refuses uncommitted changes, a branch other than main, a version already released, a missing changelog section, out-of-date notices or a speech model that isn't the measured one; runs every test; builds the installer and the app a second time; writes the checksum file and the notes. It never publishes. `npm run release -- --practice` tries the build steps without the checks. How it's done: [docs/Releasing.md](Releasing.md).
- About gains **New versions**, with a button that opens the releases page in the web browser. The app still never checks for a new version itself.
- The README says where releases are, why Windows warns about the unsigned installer, and how to check a download with `Get-FileHash`.
- Publishing (a `v3.4.0` tag and a GitHub release) only when the owner says so, after pull request #1 is merged into main.

**Required checks:**
- The release script refuses each of the cases above (tests).
- The checksums in the checksum file match the files.
- Two builds give the same `app.asar` and `PixelPhant Studio.exe`.
- Only the release files: the installer, the checksum file and the notes, with no update files.
- The notes and the checksum file contain no personal names or paths.
- About's button opens only the releases page, in the web browser, and the app makes no network requests (tests).

**Not in Phase 4:** backing up footage, live syncing between PCs, the app going online in any way, signing the installer, changing ScribeForge, and the ideas for later below (plan, section 10).

---

## Working with drag and drop

Added 2026-11-22 at the owner's request. Dragging is the main way to work:

- Files come in by dragging, from Windows' File Explorer or the built-in Explorer tab, onto Project media or straight onto the timeline.
- Clips are moved, trimmed, and (in Phase 2) faded and crossfaded by dragging.
- Every drag shows where it will land before you let go.
- Dropping never covers anything: later clips move along to make room.

Every drag has a keyboard way to do the same thing (build prompt, rule 9). The app keeps its own look, built on BC6's themes.

## Mixing and envelopes

Added 2026-11-22 at the owner's request, after stop 1c (the preview sounded louder than expected). The details and questions are in [docs/Plan_Mixing.md](Plan_Mixing.md), which needs its own "go".

- **A mixer:** a level for each track and a master level, with meters showing how loud the sound is, in decibels, so it's clear when it's too loud (clipping).
- **Envelopes:** lines drawn on a clip or track, with points you drag up and down, for:
  - sound: volume and pan (left and right);
  - picture: opacity (how see-through it is, the "composite" level);
  - fades in and out, for sound and picture, by dragging the handles on a clip's top corners.
- **Compositing:** with several video tracks (Phase 2), how a track's picture is laid over the ones below: opacity, and blend modes such as add, multiply and screen.
- **Other mixing:** mute and solo for each track, normalizing a clip's sound, and sound effects later (EQ, compressor), decided in the plan.
- **The same in the export:** whatever the mixer and envelopes do in the preview, the export does exactly.
- **Every drag has a keyboard way**, and every change can be undone.

## Working well on AMD

Added 2026-11-22 at the owner's request. The build PC has a Ryzen 9 5900X (12 cores) and a Radeon RX 7900 XTX, and every stop's performance targets are measured on it.

- **Graphics card first.** Decoding and encoding ask for the graphics card (`prefer-hardware`) and fall back to software only when it can't do a format. On this PC, Phase 0 measured H.264, HEVC, VP9 and AV1 decoding and H.264 and HEVC encoding on the Radeon.
- **No copies back to the processor.** Frames go from the decoder to the screen without being read back, which was the slow part in Phase 0's tests.
- **All the cores.** Background work (thumbnails, waveforms, and later preview copies) runs in parallel, sized to the processor's cores, without slowing playback.
- **Shown in About:** the graphics card in use, and whether decoding and encoding run on it.
- **Still works elsewhere.** Nothing is AMD-only: other graphics cards, and PCs without one, use their own hardware or software.
- **Not available yet:** AV1 encoding on the Radeon. The RX 7900 XTX can do it, but Electron 44's WebCodecs doesn't offer it on Windows (Phase 0 plan, E2). Checked again in Phase 2's plan.


## Ideas for later

Ideas from the owner's manual tests that aren't in any plan yet. Each would get its own plan and a "go" before it's built.

- **A shadow behind title text** (from stop 3c's manual test). Titles have an outline and a box today (stop 2e), but no shadow.
- **Keyframes for titles and other settings, such as colour** (from stop 3c's manual test). Today only volume, pan and opacity change over time (stop 2c). Phase 3's plan left colour over time out (section 7), and the Position and crop plan left position, size and crop over time for their own plan (question 3).
- **The production's details** (from stop 3c's manual test): a place to record the director, writer and other credits the production needs. Nothing like it exists yet; the Credits title style (stop 2e) is only rolling text you type yourself.
