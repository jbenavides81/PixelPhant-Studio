# PixelPhantΩ Studio roadmap

_2026-11-22. The Phase 0 plan may adjust it, with the owner's approval._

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

**Media:**
- Import by File > Import or by dragging files in.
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

### Stop 1c: the timeline (Conduit)

**Timeline:**
- One video track and one audio track. A clip's own audio comes along, linked, and can be unlinked.
- Drag clips from Media onto the timeline.
- Move clips, trim either edge, split at the playhead, delete, and ripple delete.
- Snapping to clip edges and the playhead, which can be turned off.
- Zoom in and out, and scroll.
- Undo and redo for every edit.
- Everything works by keyboard, with the shortcuts listed in Help.

**Preview:** plays the timeline, not just one clip, with no gaps or jumps between clips.

**Required checks:**
- Unit tests on the edit model cover every operation and its undo, including trims at the first and last frame.
- The preview frame at chosen timeline positions matches the expected source frame (counter fixture).
- Linked audio stays in sync after every operation.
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

Its own plan first. Expected contents:
- several video and audio tracks, and still images;
- titles (Muse);
- crossfades and dissolves (the Boundary);
- volume, fades and waveforms on the timeline (Echo);
- speed changes;
- preview copies for 4K (Digital Ghosts);
- WebM/AV1 and ProRes export;
- possibly a command line that renders a project.

## Phase 3: colour and captions

Its own plan first. Expected contents:
- colour adjustments and `.cube` LUTs (the Wilds);
- SRT caption import and burn-in;
- offline speech-to-text for captions, decided in that plan.

## Phase 4: the ecosystem

Its own plan first. Expected contents:
- a shared BC6 app kit used by this app and ScribeForge;
- project backups to a synced folder;
- the contribution guide;
- signed releases, following ScribeForge's process.
