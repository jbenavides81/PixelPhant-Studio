# PixelPhantΩ video editor: Master Outline (BC6 edition)

_Drafted 2026-11-21. **Approved 2026-11-22,** with every recommendation in [section 10](#10-questions-for-you) accepted. The build prompt (`docs/PixelPhant_Claude_Code_Prompt.md`) and roadmap (`docs/Roadmap.md`) come from it._

_**Changed 2026-11-22 (Phase 0 plan, question 1):** Phase 1 uses no FFmpeg. Electron's own video support (WebCodecs, on the graphics card) plus Mediabunny (MPL-2.0) does preview and export, as tested in `docs/Phase0_Plan.md` section 1. Mentions of FFmpeg below are kept as the original plan; Phase 2's plan decides whether FFmpeg comes back for ProRes._

This outline is for a new BC6 app: an offline video editor for Windows, themed on PixelPhantΩ. It follows the same plan-first process as BC6 Business Manager and ScribeForge.

Sources:

- **ScribeForge** (the `ScribeForge-Codex` repo): its master outline, build prompt and roadmap. They're the model for this document, and its code is the nearest working example of a public BC6 app.
- **BC6 Business Manager** (the `bc6-manager` repo): the original BC6 app. Its repo is now on this PC, so this app can use BC6's real theme presets from the start. ScribeForge never had them and still carries "to match BC6" marks.
- **The PixelPhantΩ Master Story & Production Bible** (July 2026): characters, world and colour coding. It's marked confidential, so this outline uses only names and short summaries, never its text.
- **The PixelPhantΩ logo** (the mask mark, Jan 2025).

The ecosystem conversation you remembered wasn't found on this PC, in past Code sessions, or in either Google Drive. Anything here that disagrees with it is a draft to change.

---

## 1. The ecosystem

All BC6 apps share one universe and one way of building apps. **BC6** is the maker. **PixelPhantΩ** is the story world. **Niko** (Nikolai, whose designation is Pixel PhantΩ) is its main character.

| App | What it does | Lore it draws on | Status |
|---|---|---|---|
| BC6 Business Manager | Runs BC6 Entertainment: clients, invoices, books | none (private business app) | Private; stop 2a |
| ScribeForge | Offline PDF toolkit | Niko's Archive, the Beloved, the Watchdog | Public, Apache-2.0; v1.10.0 |
| **The video editor (this outline)** | Offline video editor | PixelPhantΩ: Niko, Muse, Echo, the Custodian, the Digital Ghosts | Planning |
| Future apps | To be decided | — | — |

What every BC6 app shares:

- the same process: plan, then stops, and your "commit" before anything is saved to git;
- the same stack: Electron, React and TypeScript, with Vitest and Playwright tests and an electron-builder installer;
- the same look: BC6's theme presets, Inter, and the style-guard and contrast tests;
- the same promises: offline, your files are never changed, plain language, and lore is optional.

Each app is still copied separately. [Question 9](#10-questions-for-you) asks whether to turn the shared parts into one "BC6 app kit" later.

---

## 2. Vision and identity

The video editor helps you cut, arrange, title and export videos on your own PC, offline, without ever touching your original footage.

PixelPhantΩ is the voice behind it. In the bible, **Muse** was built to foster human creativity, and the Beloved turned her into a comfort machine. A creative tool that hands that work back to people fits her story. Inside the app, though, everything uses plain words: Timeline, Media, Titles, Export. Someone who never reads the lore should never notice it's missing.

**Working name:** "PixelPhantΩ Studio" for now ([question 1](#10-questions-for-you)). The Ω never goes in file names or IDs, which use `pixelphant`.

---

## 3. How it gets built (the BC6 process)

This works exactly as ScribeForge does:

1. **Master outline** (this document), approved by you.
2. **Build prompt** (`docs/PixelPhant_Claude_Code_Prompt.md`) and **roadmap** (`docs/Roadmap.md`).
3. **Phase 0 plan, with no code.** It covers the stack, every dependency and its licence, the video engine, theme and icon checks, and the folder layout. It ends with numbered questions, and nothing is built until you say "go".
4. **Phases split into stops** (1a, 1b, …). Each stop ends with:
   - typecheck, unit tests, and whole-app tests on the development build and the installed app;
   - a check for zero network requests;
   - checksums proving every input file is unchanged;
   - screenshots of every new screen in every theme;
   - a manual test script and README updates.
5. **Your review, then commit.** You try it with `npm run trial`, then say "commit 1b". Nothing is pushed unless you ask.
6. **New scope gets its own plan** and its own "go".
7. **Dependencies need a reason:** each one's name, licence, size and why it's needed.

---

## 4. Product rules

From BC6 and ScribeForge, adjusted for video:

- **Offline.** No network requests: no updates, telemetry, stock media, fonts or "AI in the cloud". Tests check this on every stop.
- **Your footage is never changed.** A project is a list of edits that points at your files. Importing, previewing and exporting never write to an original. Every export is a new file, and replacing an existing file asks first.
- **Projects survive crashes.** Autosave runs every minute or so, and after a crash the app offers to recover the project (codename: the Custodian).
- **Media files are untrusted.** Damaged or hostile files show a plain message and never crash the app. Decoding happens in the sandboxed renderer or in a separate FFmpeg process with time limits.
- **The cache stays under control.** Thumbnails, waveforms and preview copies live in the app's data folder, with a size limit and a "Clear cache" button. Deleting the cache never affects a project.
- **Plain language** in labels, messages, help and test scripts.
- **Public-repo hygiene.** No personal footage, names or paths. Test videos are made by a script (generated colour bars and tones), never copied from your files.

---

## 5. Look and feel

### Themes

- **BC6's 7 presets, copied exactly:** Graphite, Void, Signal, Eclipse, Neon District, Mask and Emergence. Plus High Contrast and Match system, three text sizes, and live previews.
- **One added preset, "Megalopolis",** from the bible's colour coding: teal and cyan on black, hard light and high contrast. The contrast test decides the final values: 4.5:1 for text, and 3:1 for outlines and controls.
- **Possibly a second one, "Wilds"** (warm amber and deep green), if you want it ([question 4](#10-questions-for-you)).

### Style rules (BC6, enforced by the style-guard test)

- Theme tokens only, never hard-coded colours.
- Inter, bundled, in weights 400 and 600.
- Nothing smaller than 13px, including on the timeline.
- No italics, all-caps, gradients or shadows.
- **Exempt:** the video itself, and colours you pick for titles. Like ScribeForge's annotation palette, they belong to your content, not the theme. Only their definition file is exempt from the style guard.

### Icon

The PixelPhantΩ mask (the oval face with two round eyes and three slits), redrawn as flat line art in theme colours. The current logo's bevelled lettering and grey shading don't meet the style rules. It gets the same check as BC6's logo: a contact sheet of every theme at nav size (BC6 needed 48px). About and the installer say "by BC6".

### Lore in the interface

It's off by default. Optional dimmed artwork on the start screen, plus About text and codenames, as in BC6 and ScribeForge. It never appears in labels or messages.

---

## 6. Codenames

Codenames are used in the repo and docs. The app shows the plain name.

| Codename | In the app | Why the name fits | Phase |
|---|---|---|---|
| PixelPhantΩ Studio | the app | The series' title and mark | 1 |
| Fragments | Media (the imported clips) | Niko's memory fragments, pieces to be put back together | 1 |
| Conduit | Timeline | The Megalopolis' energy conduits: precise lines that everything flows along | 1 |
| The Custodian | Autosave and recovery | The Custodian stabilises Niko's fragmented memory | 1 |
| Resonance | Export | The pull that leads Niko forward; the finished film going out into the world | 1 |
| Muse | Titles and text | The guide-bot built to foster creativity | 2 |
| The Boundary | Transitions | The zone where one world bleeds into the next | 2 |
| Echo | Audio: levels, fades, waveforms | Echo, the voice of the network | 2 |
| Digital Ghosts | Proxies: light stand-in copies for smooth 4K editing | Copies that stand in for something real | 2 |
| The Wilds | Colour: adjustments and LUTs | Colour that hasn't been optimised away | 3 |

These are suggestions. Rename any of them.

---

## 7. Stack (draft; Phase 0 checks every line)

- **Same as ScribeForge:** Electron 44, React 19, TypeScript 7, electron-vite 6, Vitest 5, Playwright, electron-builder and Inter, all at ScribeForge's exact versions.
- **Preview:** Chromium's built-in video decoding (through WebCodecs and the `<video>` element), drawn onto a canvas. It needs no extra package. _Needs verification:_ which codecs Electron's Chromium can decode on Windows (H.264, HEVC, AV1, VP9), and whether it uses the graphics card.
- **Audio preview:** the Web Audio API, which is built in.
- **Export:** FFmpeg, run as a separate program the app calls, in an **LGPL-only build**. No GPL parts, so no x264 or x265. The plan:
  - H.264 and HEVC through Windows' own encoder (Media Foundation), or the graphics card's encoder;
  - AV1 through SVT-AV1 (BSD) and VP9 through libvpx (BSD), as fully open options;
  - audio as AAC (FFmpeg's own encoder) or Opus.
  - _Needs verification:_ which Windows FFmpeg build to ship and what it includes, how the LGPL notice and source offer are handled, and the patent position for H.264 and AAC. The Media Foundation route uses codecs Windows already licenses.
- **Project files:** JSON with a version number, checked with zod as BC6 does. The extension is to be decided in Phase 0 (for example `.pphant`).
- **Ruled out:**
  - ffmpeg.wasm: much slower than native, and its usual build includes GPL parts.
  - MLT: LGPL, but a large C++ framework that would have to be bundled.
  - Remotion: its licence isn't open source for all users.
  - Cloud rendering: breaks the offline rule.

---

## 8. Phases

**Phase 0: plan.** Stack and licences, the FFmpeg build choice, the copy list from ScribeForge and BC6, theme and icon checks, folder layout, performance targets (for example, smooth 1080p playback on this PC), and answers to section 10. No code.

**Phase 1: the cut editor.**
- Import video, audio and images, with a media list of thumbnails (Fragments).
- A preview player with keyboard controls: J, K, L and the frame-step keys.
- A timeline with one video track and one audio track (Conduit).
- Trim, split, delete, move and ripple delete, plus snapping and undo/redo.
- Save and open projects; autosave and crash recovery (the Custodian).
- Export to MP4 (H.264 and AAC) with a few presets, such as 1080p30, 1080p60 and 4K30 (Resonance).
- Themes, settings, the installer, trial mode, the README and manual test scripts.
- The roadmap splits this into stops, like ScribeForge's 1a to 1f.

**Phase 2: layers.**
- Several video and audio tracks, and still images.
- Titles and text (Muse).
- Crossfades and dissolves (the Boundary).
- Volume, fades and waveforms (Echo).
- Speed changes.
- Proxies for 4K (Digital Ghosts).
- More export formats: WebM/AV1 and ProRes.
- Possibly a command line that renders a project file.

**Phase 3: colour and captions.**
- Colour adjustments and `.cube` LUTs (the Wilds).
- Import captions (SRT) and burn them into the video.
- On-device speech-to-text for captions, decided in this phase's own plan. Any model must run fully offline (for example whisper.cpp, MIT).

**Phase 4: the ecosystem.**
- A shared BC6 app kit, if you approve it ([question 9](#10-questions-for-you)).
- Project backups to a synced folder, as ScribeForge does.
- Contribution guide and releases, following ScribeForge's Guild and release process.

Each phase after Phase 1 starts with its own plan and your "go".

---

## 9. Repository

Proposed: a `PixelPhant-Studio` repo next to ScribeForge on the build PC, laid out like ScribeForge:

```
src/main/        app process: files and the file bridge, projects, autosave, cache, IPC, window placement
src/preload/     the bridge the screens are allowed to call
src/renderer/    screens (React + TypeScript), preview, timeline, themes
src/shared/      project format, themes, types used by both sides
content/         help pages and optional lore text
docs/            outline, build prompt, roadmap, plans, manual-tests/
tests/           unit tests (*.test.ts), whole-app tests (*.spec.ts), fixture scripts
```

---

## 10. Questions for you

Each question has a recommendation. **Answered 2026-11-22: every recommendation accepted.** Where a question names a recommended option, that option is the decision. For question 1, the name is "PixelPhantΩ Studio".

1. **Name.** Should the app be called "PixelPhantΩ Studio", with `pixelphant-studio` and `com.bc6.pixelphant` in file names and IDs?
   _I recommend yes. A plainer alternative is a separate product name with PixelPhantΩ kept as the brand, like "by BC6"._
2. **Public or private.** Should the repo be public and Apache-2.0 like ScribeForge, or private like BC6 Business Manager?
   _I recommend public Apache-2.0. Shipping LGPL FFmpeg is simpler in an open-source app, and it matches ScribeForge. The story bible's text and artwork never go in the repo either way._
3. **Where to copy from.** Should the app take ScribeForge's working code (trial mode, test-window placement, style guard, network check, release scripts) and BC6 Business Manager's 7 theme presets?
   _I recommend yes. BC6's presets would then be published under Apache-2.0, which is fine only if you're happy for them to be public._
4. **Themes.** BC6's 7 presets, High Contrast and Match system, plus a "Megalopolis" preset. Should a "Wilds" preset be added too?
   _I recommend Megalopolis only for now. Wilds can come later._
5. **Icon.** Should the icon be the PixelPhantΩ mask redrawn as flat line art?
   _I recommend yes._
6. **Lore.** Off by default, and limited to names, codenames and short About text. Never the bible's text or story details?
   _I recommend yes, because the bible is marked confidential._
7. **Export.** LGPL FFmpeg as a separate program, with H.264 through Windows' own encoder, and nothing GPL shipped?
   _I recommend yes. Phase 0 confirms the exact build._
8. **Phase 1 scope.** Is section 8's Phase 1 list right? In particular: one video track and one audio track, and MP4 export only?
   _I recommend this list. Multiple tracks and titles are the first thing in Phase 2._
9. **A shared BC6 app kit.** Should each app keep copying the shared parts for now, with a shared package planned in Phase 4?
   _I recommend copying for now. A shared package is worth it once three apps use the same parts, and this is the third, but it needs its own plan._
10. **Where it's built.** Should it be built on this PC, next to ScribeForge?
    _I recommend yes._

---

## Next steps

1. ~~You review this outline and answer section 10.~~ Done 2026-11-22.
2. ~~I write the build prompt and roadmap.~~ Done 2026-11-22.
3. I write `docs/Phase0_Plan.md` for your "go".
4. After "go", stop 1a.
