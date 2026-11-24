# PixelPhantΩ Studio

An open-source, offline video editor for Windows. A BC6 app.

- **Offline.** It never connects to the internet. Tests check that it makes no network requests at all.
- **Your footage is never changed.** A project only points at your video, sound and picture files, and every export is a new file.
- **Plain words.** Menus and messages say what they mean.

**Status:** version 0.7.0, stop 1e of Phase 1. You can:

- create, save and open projects, and choose their size and frame rate;
- import video, sound and pictures by Import media (Ctrl+I), by dragging them in from Windows' File Explorer, or from the built-in **Explorer** tab, which shows your folders and previews a file before you add it;
- see each file's thumbnail or waveform, length, size, frame rate and format in **Project media**, with missing files shown as offline and **Find file** to link them again;
- cut on the **timeline**: one video track and one sound track. Drag clips onto it from Project media, the Explorer tab or File Explorer; move them, trim either end, split, delete, and delete while closing the gap. A video's own sound comes with it, linked, and can be unlinked. Dropping a clip onto another never covers it: the later clips move along to make room. Snapping, zoom, and undo and redo for every edit. The ruler shows short times (`0:05`, `1:30`, and frames like `15f` when zoomed in). Drag the bar above the timeline to make it taller: the tracks grow with it, and the height is remembered;
- set levels and fades: the **Mixer** tab has a fader, a meter, mute and solo for the sound track, and a master fader. Each sound clip has a level line you drag up or down, each clip has fade handles on its top corners (pictures fade from and to black), and the clip menu (right-click) chooses a fade's shape (smooth, linear, fast or slow) and can **Normalize** a clip so its loudest point is at −1 dB. The export will use the same mix;
- edit a video's picture and its sound apart: a fade handle changes only the clip you grab (hold **Alt** to change both), and **Match fades** in the clip menu copies them across. Hold **Alt** while dragging a clip's edge to trim just that clip, so the sound starts before its picture (a J-cut) or carries on after it (an L-cut); where another clip touches the edge, Alt-dragging moves the cut between them. Alt+[ and Alt+] do the same by keyboard. The picture and its sound stay linked and in sync, and a small mark shows where one runs past the other;
- preview the timeline or any one file: play and pause (Space), J/K/L to shuttle backwards, pause and forwards, the arrow keys to step one frame, Home and End, and a timecode. The timeline plays from clip to clip with no gap. A volume slider and a mute button change only what you hear while editing, never the project or the export, and are remembered;
- **export** the timeline as an MP4 video (File > Export, Ctrl+E, or the Export button): H.264 video and AAC sound, the same size and frame rate as the project or 1080p at 30 or 60 frames a second, or 4K at 30. Where the graphics card can make HEVC, a smaller 4K HEVC file is offered too. The file looks and sounds like the preview: the same frames, fades and mix. A progress bar shows the time left, and Cancel stops it. The file is written as `<name>.mp4.partial` until it's finished, so a cancelled or failed export leaves nothing behind, and a file that's already there is replaced only after asking. On the build PC, 10 minutes of 1080p30 exports in about 2 minutes, and 4K at about 1.5 times real time;
- count on **autosave**: while a project has changes you haven't saved, a recovery copy is written about every minute (Settings, Autosave and cache) and straight away after a big edit, such as adding media. It goes in the app's data folder, never over or next to your project. Saving removes it, and so does choosing not to keep the changes. If the app crashes or is forced to close, the next launch offers to **Recover** your work, showing when the copy was saved. **Decide later** keeps the copies on the Start screen until you recover or discard them. Closing the window, closing the project or opening another one with unsaved changes asks first.

Everything you can do by dragging, you can also do with the keyboard. **Help > Keyboard shortcuts** (F1) lists every shortcut. What comes next is in [docs/Roadmap.md](docs/Roadmap.md).

**AMD:** video is decoded and encoded on the graphics card where it can be; on the build PC (Ryzen 9 5900X, Radeon RX 7900 XTX) that's H.264, HEVC, VP9 and AV1 decoding and H.264 and HEVC encoding. About shows what your PC uses. Other graphics cards, and PCs without one, work too.

## How it works

PixelPhantΩ Studio is an Electron app (React and TypeScript). Video is decoded and encoded by WebCodecs, which is built into Electron and uses your graphics card where it can. [Mediabunny](https://github.com/Vanilagy/mediabunny) reads and writes the video files. There is no separate FFmpeg program; the reasons and the measurements are in [docs/Phase0_Plan.md](docs/Phase0_Plan.md).

Projects are `.pphant` files: readable JSON, with times on the timeline counted in whole frames so they can't drift. Each media file's path is also saved relative to the project, so moving a project folder together with its footage still works.

The timeline's edits are plain functions in `src/shared/timeline.ts`, and levels and fades are in `src/shared/mix.ts`, each tested on its own along with its undo. The sound is mixed by Chromium's built-in sound engine (the Web Audio API): each clip's level and fades, then its track's fader, then the master. The export uses the same mixing code, rendered offline, and draws each picture with the same code as the preview, so the file looks and sounds like it. WebCodecs encodes the video on the graphics card where it can (or on the processor), and Mediabunny writes the MP4 in pieces that the main process saves to disk. Project files are format version 2; version 1 projects still open. Undo keeps up to 200 steps. Each frame of the timeline shows the source frame closest to it, so 29.97, 30 and 60 fps clips mix in one project.

Media files are only ever read. The app's main process opens them read-only and hands the window the pieces it asks for, so a 20 GB file is never loaded whole. Thumbnails and waveforms are kept in a cache (`%APPDATA%\PixelPhant Studio\Cache`, 5 GB by default) that can be cleared in Settings.

## Running it from source

You need Node.js 24 or later, on Windows.

```bash
npm install
```

Trial mode runs the app with its own data folder (`%APPDATA%\PixelPhant Studio Trial`), so trying things never touches your real settings:

```bash
npm run trial
```

To delete the trial data and start fresh:

```bash
npm run trial:reset
```

## Checks

| Command | What it does |
|---|---|
| `npm run typecheck` | TypeScript, with no errors allowed |
| `npm test` | Unit tests, including the style rules and every theme's contrast |
| `npm run fixtures` | Makes the test media in `tests/fixtures/out` (generated, never real footage), then reads back every frame to check it |
| `npm run e2e` | Builds the app and runs the whole-app tests |
| `npm run e2e:packaged` | Builds the installed version and runs every whole-app test on it |
| `npm run icons` | Draws the app icon (`build/`) and its contact sheet (`docs/icon-sheet.png`) |
| `npm run notices` | Rewrites `THIRD-PARTY-NOTICES.md` from the installed packages |
| `npm run dist` | Builds the installer in `release/` |

Test windows open on the left-most monitor and never take keyboard focus, so you can keep working while they run.

## Installing

`npm run dist` makes `release/PixelPhant-Studio-Setup-<version>.exe`. The installer isn't signed yet, so Windows may show "Windows protected your PC". Choose **More info**, then **Run anyway**, if you trust where the file came from.

Settings, the cache and recovery copies (in its `Recovery` folder) live in `%APPDATA%\PixelPhant Studio`. Uninstalling the app never deletes your projects.

## How it's built

The BC6 way: a plan first, then small stops, each tested and reviewed before it's committed. Start with [docs/PixelPhant_Claude_Code_Prompt.md](docs/PixelPhant_Claude_Code_Prompt.md), [docs/PixelPhant_Video_Master_Outline.md](docs/PixelPhant_Video_Master_Outline.md) and [docs/Roadmap.md](docs/Roadmap.md). Manual test scripts are in [docs/manual-tests](docs/manual-tests).

## Licence

Apache License 2.0. See [LICENSE](LICENSE) and [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
