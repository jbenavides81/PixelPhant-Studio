# Changes

What each version of PixelPhantΩ Studio added, newest first.

What the three numbers mean:
- **The last number** (3.4.**1**) changes for fixes only.
- **The middle number** (3.**4**.0) changes for new features. Every project made by an older version still opens.
- **The first number** (**4**.0.0) changes when something made by an older version can't be opened any more, or a feature is removed.

## 3.4.0 (2026-12-04)

- **Releases:** each one comes with a checksum file, so you can check a download is the one published. It also lists checksums for the app's own files, which come out the same every time the app is built, so anyone can rebuild it from the source and compare. **About** has a button that opens the releases page in your web browser; the app still never checks for a new version itself.
- **A Captions menu,** between Edit and Help: **Add a caption**, **Import captions…**, **Make captions from speech…** (from the selected sound clip, or all the sound) and **Export captions…**. Import and Export captions moved there from File; their shortcuts are the same.
- **Preview copies can be stopped:** a **Stop** button next to a copy being made or waiting its turn. Removing a file from the project stops its copy too, and deletes the part made so far.
- **Small windows and screens:** in a window narrower than 1180 or shorter than 760 pixels, as on a 1366 × 768 laptop, the editor fits at every text size. The menu shows only its icons, the header stays on one line, and the panels keep room above the timeline. Bigger windows are as before.
- A drop the timeline turns down, on a locked track or a caption track, now says why. A file still being checked says so in Project media.
- Video falls back to the processor on a PC whose graphics card can't decode it, instead of showing a blank preview. With a graphics card, nothing changes.
- **Recovering work is safer.** A new project's first recovery copy is written as soon as a file is added, and again just before captions are made from speech, instead of up to a minute later. If the window ever starts over while the app keeps running, its work is offered under **Recover**, and closing the app no longer deletes it.
- **For contributors:** issue forms, a pull request checklist, `CONTRIBUTING.md`, `SECURITY.md` and a code of conduct, and checks on GitHub for every pull request.

## 3.3.0 (2026-11-30)

- The parts BC6's apps share (the network block, window placement, safe file writing, the settings store, the style rules, BC6's themes and trial mode) now come from the BC6 app kit. Nothing the app does changes.

## 3.2.0 (2026-11-30)

- **Rendering from the command line:** `pixelphant --render "My film.pphant" --out "My film.mp4"` exports a project without showing the window, with the same choices as the Export dialog, plain progress and messages, and exit codes for scripts. The same rules as the window: no network, files only read.

## 3.1.0 (2026-11-30)

- **Backups** to a folder you choose (OneDrive's suggested): each save with changes keeps a copy of the project file, the newest 20 by default. Only the project file, never your footage. Off until you choose a folder.
- A missing or unusable backup folder never stops a save; the message says why the backup couldn't be made.
- **File > Open a backup…** lists a project's backups, newest first, and opens one as a copy.

## 3.0.0 (2026-11-30)

- Version 3.0: colour, LUTs, scopes and captions. The README and the full manual test cover all of Phase 3.

## 2.6.0 (2026-11-30)

- **Make captions from speech:** listens to the timeline's mix or one sound clip and writes captions onto a new caption track, in the language heard (found by itself, or chosen). Captions end at pauses and sentence ends, and start and stop where the speech does.
- It all happens on this PC, with a speech model the installer carries. You keep working meanwhile, and Cancel stops it at once.

## 2.5.0 (2026-11-29)

- **Captions in the export:** burned into the picture, as an `.srt` file next to the video, or both.
- **File > Export captions** (Ctrl+Shift+E) writes a caption track as SRT or WebVTT, without making a video.

## 2.4.0 (2026-11-29)

- **Caption tracks** below the sound tracks, up to 4, one for each language, each with its own style.
- **Import captions** from SRT and WebVTT files, including awkward ones (other encodings, missing blank lines, overlapping times). A damaged file names the line that's wrong.
- **Type captions** by keyboard: Ctrl+Shift+K adds one at the playhead.
- Reading speed marks for captions on screen too briefly, with lines too long, or with too many lines.

## 2.3.0 (2026-11-29)

- **A Scopes tab:** waveform, vectorscope and histogram of the picture at the playhead, following colour changes straight away and updating while playing.

## 2.2.0 (2026-11-28)

- **LUTs:** import `.cube` files and put one on a clip or a whole video track, with a strength. Damaged or too-big files get a plain message, and a moved LUT shows as offline with **Find file**.

## 2.1.0 (2026-11-28)

- **Colour** in the Clip tab: exposure, contrast, saturation, temperature and tint; shadows, midtones and highlights with colour wheels; five ready-made looks.
- Copy and paste colour between clips, colour for a whole video track, and before and after in the preview.

## 2.0.0 (2026-11-28)

- Version 2.0: tracks, layers, envelopes, transitions, titles, speed, preview copies and WebM. The README and the full manual test cover all of Phase 2.

## 1.9.0 (2026-11-28)

- **WebM exports:** VP9 or AV1 with Opus sound, as well as MP4.

## 1.8.0 (2026-11-27)

- **Preview copies:** smaller copies of footage bigger than 1080p, made in the background, so scrubbing 4K is quick. Only the preview uses them; the export always uses your files.
- **Preview quality:** Full, Half or Quarter, never changing the export.

## 1.7.0 (2026-11-27)

- **Speed changes:** a clip from 25% to 400%, with its sound in sync and keeping its pitch (or not, if you choose).

## 1.6.0 (2026-11-27)

- **Titles:** Plain, Heading, Lower third and Credits, with their text, font, size, colour, outline and box. They move, trim, fade and crossfade like any clip.

## 1.5.0 (2026-11-27)

- **Crossfades and transitions:** hold Ctrl to overlap two clips. Dissolve, Dip to black, Dip to white, Wipe and Push, from the Transitions tab.

## 1.4.0 (2026-11-26)

- **Envelopes:** volume, pan and opacity that change over a clip's length, with points you add and move, and a shape for each section between them.

## 1.3.0 (2026-11-26)

- **Position and crop:** a view in the preview to move, resize and crop a picture, with snapping and guides. Numbers in the Clip tab slide when you drag them.

## 1.2.0 (2026-11-26)

- **Picture layers:** each picture clip's position, size, crop and opacity, by number or by dragging in the preview. Blend modes for each video track.

## 1.1.0 (2026-11-26)

- **Several tracks:** up to 10 video and 10 sound tracks, to add, rename, reorder, lock, hide, mute and solo. Pan for each sound track.

## 1.0.0 (2026-11-24)

- Version 1.0: the installer, and a README covering installing, uninstalling, where things are kept, and what to do if something goes wrong.

## 0.7.0 (2026-11-24)

- **Export** (Ctrl+E): an MP4 that matches the preview, at the project's size, 1080p, 4K or 4K HEVC (where the graphics card can make it), with progress, time left and Cancel. An existing file is replaced only after asking.

## 0.6.0 (2026-11-24)

- **Separate picture and sound edits:** fades on a clip's picture or its sound alone, and J-cuts and L-cuts with Alt.

## 0.5.0 (2026-11-23)

- **Autosave and recovery:** unsaved changes are kept in a recovery copy, never over your project, and the app offers to recover them after a crash.

## 0.4.0 (2026-11-22)

- **Levels and fades** on each clip, a Mixer tab with meters, a clearer ruler, and a bar to make the timeline taller.

## 0.3.0 (2026-11-22)

- **The timeline:** drag clips onto it, then move, trim, split and delete them, with undo for every edit. The preview plays the timeline with the sound in step.

## 0.2.0 (2026-11-22)

- **Media and preview:** import footage, sound and pictures, browse them in the Explorer tab, and preview any file. Missing files show as offline and can be found again.

## 0.1.0 (2026-11-22)

- The app: projects, themes and text sizes, trial mode, and the installer.
