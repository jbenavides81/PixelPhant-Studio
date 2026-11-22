# PixelPhantΩ Studio: Phase 0 plan

_2026-11-22. **Approved 2026-11-22:** "go", with every recommendation in section 15 accepted. FFmpeg is dropped from Phase 1; the outline, build prompt and roadmap are updated to match._

This plan follows section 8 of the build prompt. It's written on this PC, which also holds ScribeForge and BC6 Business Manager, so everything here was checked against the real repos rather than marked "to match BC6".

**The short version:**
- I tested the open questions on this PC instead of guessing.
- **The big one:** Electron already plays and exports video by itself, using the graphics card. It made frame-numbered test videos, cut two together frame-exactly, and exported MP4 with sound, all **without FFmpeg**.
- So I recommend **dropping FFmpeg from Phase 1** ([question 1](#15-questions-for-you)). That's a change to the approved outline: the app would be smaller and have no LGPL notice to ship, and the H.264 and AAC encoders it relies on come with Windows and the graphics card. FFmpeg would come back only if Phase 2 needs formats Electron can't read, such as ProRes.
- One new package is needed: **Mediabunny** (MPL-2.0), which reads and writes MP4 and other containers.
- The **Megalopolis** theme passes every contrast check, and the **mask icon** reads at 24px and up. It needs a simpler version at 16px.

---

## 1. What I tested (2026-11-22)

**This PC:**
- AMD Ryzen 9 5900X (12 cores), 128 GB RAM, AMD Radeon RX 7900 XTX.
- Node 24.19.0, and Electron 44.7.2 (Chromium 152) from ScribeForge's install.
- No FFmpeg installed. VEGAS is installed, but nothing used it.

The experiments ran in a scratch folder outside the repo, with Mediabunny 1.66.2. Test videos were drawn by the script itself: each frame shows its own number as 12 black-and-white blocks, so the test can read back exactly which frame it got.

| # | Question | Result | What the app does about it |
|---|---|---|---|
| E1 | What can Electron **play**? | H.264, HEVC (including 10-bit), VP9 and AV1, all up to 4K, all on the graphics card. MP3, AAC, Opus and WAV audio. **Not ProRes.** MOV and MKV files are read by Mediabunny, not the `<video>` element. | Every common camera, phone and screen-recording format imports in Phase 1. ProRes and other unsupported codecs show "This video's format isn't supported yet", naming the codec. |
| E2 | What can Electron **export**? | **H.264 and 8-bit HEVC on the graphics card, AAC and Opus audio.** In software only (a PC without a hardware encoder): H.264, VP9 and AV1, but not HEVC. | MP4 (H.264 + AAC) works on any PC. HEVC is offered only when the PC can do it. |
| E3 | Is every frame read back correctly? | **Yes.** 300 of 300 frames correct in 1080p30 and in 4K30. | This is the frame-accuracy check in stops 1b and 1e. |
| E4 | Do random jumps land on the exact frame? | **Yes, 30 of 30.** 1080p: 29 ms on average, 63 ms at worst. 4K: 96 ms on average, 191 ms at worst. | Scrubbing feels instant in 1080p and acceptable in 4K. Preview copies (Phase 2) make 4K faster. |
| E5 | Can it cut and join clips? | **Yes.** Frames 30–89 of clip A, then frames 0–59 of clip B, exported in 1.75 s. All 120 frames were correct, including cuts between keyframes. Sound was 4.011 s against 4.000 s of video, under a frame apart. | This is the core of the export design (section 11). |
| E6 | How fast is it? | **Encoding:** 1080p at 86–140 frames a second, and 4K at 39 (about 1.3× real time). **Decoding with checks:** 1080p at 130 frames a second, 4K at 36. The checks read pixels back from the graphics card, which is slow, so real playback will be faster. | These set the targets in section 12. |
| E7 | Were the inputs changed? | **No.** All three source files had the same checksums before and after reading, seeking and editing. | The same check runs in every stop. |

**Not tested yet** (each is marked "Needs verification"):
- **Variable frame rate footage** from phones and screen recorders. It's common and needs care on the timeline.
- **Real camera files** with long gaps between keyframes. My test files were short and simple.
- **Multi-gigabyte files** read through the app's own file bridge (section 10).
- **A PC without a graphics card encoder.** I checked that software encoding is offered, but didn't time it.

---

## 2. Reuse list (for your approval)

**From ScribeForge** (public, Apache-2.0):

| What | Plan | Note |
|---|---|---|
| Electron window security, Content-Security-Policy, the `app://` address, preload and IPC pattern | **Copy** | The CSP keeps `'wasm-unsafe-eval'` out unless something needs it |
| Network block and the record the tests read (`src/main/network.ts`) | **Copy** | |
| Test-window placement (`placement.ts`, Playwright setting) | **Copy** | |
| Trial mode (`scripts/trial.mjs`, separate data folder) | **Adapt** | `%APPDATA%\PixelPhant Studio Trial` |
| Style-guard test and contrast test | **Copy** | Exempt only the content colour palette file |
| Safe file writing (`fileWrite.ts`: temporary file, then rename) | **Copy** | Used for projects, settings and autosave |
| Settings store | **Adapt** | Different settings |
| `electron-builder.yml`, packaged-app test, Electron fuses | **Adapt** | Name, icon, appId; no CLI launcher yet |
| How Inter is bundled; notices, icon and release scripts | **Copy** | |
| README, manual-test and report formats | **Copy the format** | |
| PDF code, the vault, signing, the Cathedral preset, the quill-and-anvil icon | **Never** | |

**From BC6 Business Manager** (private; approved to publish under Apache-2.0):

| What | Plan |
|---|---|
| The 7 presets' colour tokens (Graphite, Void, Signal, Eclipse, Neon District, Mask, Emergence), High Contrast, and the token names (`bg`, `surface`, `text`, `muted`, `accent`, `onAccent`, `link`, `focus`, `secondary`, `border`, `borderStrong`, `warning`, `danger`) | **Copy exactly** |
| The three text sizes | **Copy exactly** |
| Everything else | **Never** |

ScribeForge never got BC6's presets (it has Cathedral, Light, Dark and High Contrast). This app is the first public one to carry them.

---

## 3. Dependencies

**Shipped in the app** (bundled into the app's code, so no `node_modules` ship):

| Package | Version | Licence | Size | Why |
|---|---|---|---|---|
| mediabunny | 1.66.2 | MPL-2.0 | 0.76 MB minified | Reads MP4, MOV, WebM, MKV, WAV, MP3 and others into packets for WebCodecs, and writes MP4. No dependencies of its own. Nothing built into Electron does this. Its MIT predecessors (mp4-muxer, webm-muxer) are deprecated in its favour. |
| react, react-dom | 19.3.1 | MIT | as ScribeForge | Screens |
| zod | 4.6.5 (BC6's version) | MIT | ~60 KB | Checks project files and settings when they're read |

**About MPL-2.0:** it's a "file-level" licence. Shipping Mediabunny unchanged inside an Apache-2.0 app is allowed, with its licence in THIRD-PARTY-NOTICES.md and a link to its source. If we ever change Mediabunny's own files, those changes must be published under MPL-2.0. It isn't GPL or AGPL, so it meets rule 7.

**Build-only:** electron 44.7.2, electron-vite 6.0.0, vite 8.3.4, typescript 7.0.2, vitest 5.0.5, @playwright/test 1.64.1, electron-builder 26.15.3, @types/*, and inter-ui 4.1.1. All are ScribeForge's exact versions.

**Not needed in Phase 1:** FFmpeg ([question 1](#15-questions-for-you)), any icon package (our own line icons), and any audio library (the Web Audio API is built in).

---

## 4. The FFmpeg question (replaces "the FFmpeg build")

The approved outline planned an LGPL FFmpeg program for export. The tests show Phase 1 doesn't need it:

| | Electron + Mediabunny | LGPL FFmpeg program |
|---|---|---|
| Plays and exports H.264, HEVC, VP9, AV1 | Yes (E1, E2) | Yes |
| ProRes, DNxHD, old camera formats | **No** | Yes |
| Uses the graphics card | Yes, automatically | Only with the right build and flags |
| Size added to the installer | about 0.8 MB | about 80–100 MB |
| Licence work | One MPL notice | An LGPL notice, a source offer, and proof the build has no GPL parts |
| Patents for H.264 and AAC | The encoders belong to Windows, the graphics driver and Chromium | Shipping our own encoders raises the question again |
| A separate process to sandbox and kill if it hangs | Not needed: decoding runs inside Chromium's sandbox | Needed |

**Recommendation:** no FFmpeg in Phase 1. Phase 2's plan decides whether it's worth adding, as an optional extra, for ProRes import and export.

---

## 5. Folder layout

As in ScribeForge:

```
src/main/        app process: files and the file bridge, projects, autosave, settings, IPC, placement, network block
src/preload/     the bridge the screens are allowed to call
src/renderer/    screens (React + TypeScript), the media engine (Mediabunny + WebCodecs), preview, timeline, export
src/shared/      project format and its checks, themes, settings, types
content/         help pages, optional lore text
docs/            outline, build prompt, roadmap, plans, phase0/, manual-tests/
tests/           unit/ (*.test.ts), e2e/ (*.spec.ts), fixtures/ (made by a script, never committed media)
scripts/         trial, fixtures, icons, notices, release
```

**Where the video work happens:** decoding, drawing and encoding all happen in the sandboxed screen process, as the tests did. The main process only opens files you chose, hands their bytes over in pieces, and writes the export file. It never parses video itself.

---

## 6. The project file

- **Extension:** `.pphant`. It's a JSON text file, so it's readable and easy to compare in git.
- **Checked on open** with zod. A file that fails the check shows a plain message and is never changed.
- **Saved safely:** to a temporary file, then renamed.
- **Format version 1.** Each later version gets a migration step and a test that opens every older version.

Draft of version 1:

```json
{
  "format": "pixelphant-project",
  "version": 1,
  "settings": { "width": 1920, "height": 1080, "frameRate": { "num": 30, "den": 1 }, "sampleRate": 48000 },
  "media": [
    { "id": "m1", "kind": "video", "duration": 10.0, "path": "D:\\Footage\\clip.mp4", "relativePath": "..\\Footage\\clip.mp4",
      "size": 123456789, "modified": "2026-11-20T18:04:00Z", "fingerprint": "sha256 of first and last 1 MB",
      "video": { "codec": "avc1.640028", "width": 1920, "height": 1080, "frameRate": { "num": 30000, "den": 1001 } },
      "audio": { "codec": "mp4a.40.2", "channels": 2, "sampleRate": 48000 } }
  ],
  "tracks": [
    { "id": "v1", "kind": "video", "clips": [ { "id": "c1", "media": "m1", "in": 30, "out": 90, "at": 0, "linkedTo": "c2" } ] },
    { "id": "a1", "kind": "audio", "clips": [ { "id": "c2", "media": "m1", "in": 30, "out": 90, "at": 0, "linkedTo": "c1" } ] }
  ]
}
```

**How the numbers work:**
- `in`, `out` and `at` count **frames at the project's frame rate**, never seconds. Whole numbers can't drift.
- Frame rates are fractions, so 29.97 is stored exactly as 30000/1001.

**Missing media:**
- When a file isn't at `path`, the app tries `relativePath` (relative to the project file), so a moved project folder still works.
- If both fail, the clip shows as offline, and **Find file** checks the fingerprint before relinking.
- A changed file (different size, date or fingerprint) gets a warning. It's never silently used.

---

## 7. Settings, recent projects and cache

- **Settings:** `%APPDATA%\PixelPhant Studio\settings.json`, written safely. A damaged file is set aside and defaults are used, with a message.
- **What settings hold:** theme, text size, the "remember recent projects" switch, the recent projects (last 10, paths only), the autosave interval (default 1 minute), the cache limit, and the default export folder.
- **Cache:** `%APPDATA%\PixelPhant Studio\Cache`, holding thumbnails and waveforms (preview copies come in Phase 2).
  - Default limit: 5 GB. The oldest items are removed first.
  - **Clear cache** is in Settings.
  - Each item is keyed by the media's fingerprint, so a changed file never reuses stale thumbnails.
- **Autosave:** `%APPDATA%\PixelPhant Studio\Recovery\<project id>.pphant`, never next to the real project.

---

## 8. Theme tokens

**BC6's 7 presets and High Contrast:** copied exactly from BC6 Business Manager's `src/shared/themes.ts`, with its token names.

**Megalopolis** (draft, checked 2026-11-22, using BC6's contrast formula):

| Token | Colour | On background (#05090B) | On surface (#0D181C) | Needs |
|---|---|---|---|---|
| bg | #05090B | — | — | — |
| surface | #0D181C | — | — | — |
| text | #D6F3F5 | 17.14 | 15.46 | 4.5 |
| muted | #86A9AE | 7.90 | 7.13 | 4.5 |
| accent (fill) | #1FC8D8 | 9.82 | — | — |
| onAccent | #001316 | 9.33 on the accent | — | 4.5 |
| link, focus | #5FE3EE | 13.05 | 11.77 | 4.5 |
| secondary (charts, and later the "Boundary" amber) | #F2B45A | 10.90 | 9.83 | 4.5 |
| border | #16282D | — | — | — |
| borderStrong (input outlines) | #4A848C | 4.73 | 4.27 | 3 |
| warning | #F2C46D | 12.27 | 11.07 | 4.5 |
| danger | #FF8A80 | 8.76 | 7.90 | 4.5 |

All pass. The contrast test in stop 1a makes the final call.

**Clip and title colours:** a fixed content palette (8 clip colours, used for labels on the timeline) in one exempt file, as ScribeForge does with annotation colours. Each one is checked for 3:1 against every preset's surface, because clips sit on the timeline.

---

## 9. Icon

The first draft is [docs/phase0/icon-draft.svg](phase0/icon-draft.svg): the PixelPhantΩ mask as flat line art. It has an oval outline, two solid eyes and three slits, all in the theme's colour. The contact sheet is [icon-draft-sheet.png](phase0/icon-draft-sheet.png), at 16, 24, 32, 48 and 128px on all 9 presets, plus 48px in each accent colour.

- **What works:** it reads clearly as the mask at 24px and up, on every preset, light and dark.
- **What doesn't:** at 16px the three slits blur together. Stop 1a adds a simplified small version with one slit and thicker lines.
- **Different from the logo:** the original logo has a filled grey face with black eyes. Line art can't keep that and still follow theme colours, so the eyes become the solid shapes. The full-colour logo isn't used in the app.

---

## 10. Preview and timeline design

**Reading files:**
- The main process opens only files you chose, then serves byte ranges on request through the preload bridge.
- In the screen, a Mediabunny "custom source" asks for the ranges it needs, so a 20 GB file is never loaded whole. _Needs verification:_ speed on a multi-gigabyte file (stop 1b).

**Drawing frames:**
- Mediabunny decodes with WebCodecs on the graphics card. Each frame is drawn to one canvas, scaled to the preview size.
- Frames are never read back to the processor during playback. That was the slow part of the test.

**Keeping sound in sync:**
- Audio plays through the Web Audio API, and **the audio clock leads**. Video shows whichever frame belongs at the audio clock's time, dropping frames if it falls behind rather than letting sound drift.

**Scrubbing:**
- Dragging the playhead asks for the frame at that time, cancelling any older request still waiting.
- 1080p jumps took 29 ms on average (E4).

**Frame accuracy:**
- Every edit works on whole frames at the project's frame rate.
- A source clip's frame `n` is the frame whose time is closest to `n ÷ source rate`. This handles 29.97 and 30 mixed in one project.
- _Needs verification:_ variable frame rate footage. The draft rule is to use each frame's real timestamp and show the frame on screen at each project frame time. Stop 1b tests this with a generated variable-rate file.

**The edit model:**
- A plain data structure in `src/shared`, with every operation a pure function, so every edit and its undo is unit-tested without a screen.
- Undo keeps whole snapshots, which is simple and safe at this size, up to 200 steps.

---

## 11. Export design

**Steps:**
1. The project is turned into a list of "show frame `n` of media `m`" for every output frame, plus an audio mix list.
2. Each output frame is decoded, drawn to a canvas at the export size, and encoded with WebCodecs. Audio is mixed with an `OfflineAudioContext` and encoded to AAC.
3. Mediabunny writes the MP4 as a stream, in pieces, through the bridge. It goes to `<name>.mp4.partial` next to the destination, which is renamed on success and deleted on failure or Cancel.

**Progress and Cancel:**
- Progress shows frames done out of total, with time left estimated from the speed so far.
- Cancel stops within one frame.

**Presets:**

| Preset | Video | Audio |
|---|---|---|
| Match project (default) | H.264, project size and frame rate | AAC 192 kbit/s |
| 1080p30 / 1080p60 | H.264 High, about 16 / 24 Mbit/s | AAC 192 kbit/s |
| 4K30 | H.264 High 5.1, about 45 Mbit/s | AAC 192 kbit/s |
| 4K30 HEVC (only when the PC supports it) | HEVC Main, about 30 Mbit/s | AAC 192 kbit/s |

**Default name:** `<project name>.mp4` in the default export folder. If that file exists, the app asks; it never replaces silently.

**Later (Phase 2):** copying untouched stretches without re-encoding them ("smart rendering"). Phase 1 always re-encodes, which is simpler and always frame-exact.

---

## 12. Performance targets

These are based on E4–E6, measured on this PC in stops 1b–1e:

- 1080p30 H.264 plays without dropped frames; 4K30 drops fewer than 1 frame in 100.
- A jump to any frame shows within 100 ms in 1080p and 250 ms in 4K.
- A 10-minute 1080p30 project exports in under 3 minutes (the test ran faster than 2× real time).
- A 10-minute 4K30 project exports in under 10 minutes.
- Importing a clip shows it in Media within 1 second, with thumbnails filling in after.

---

## 13. Phase 1 stops

These match `docs/Roadmap.md`. Changes from this plan are in bold.

| Stop | Content | Added required checks |
|---|---|---|
| 1a | App, settings, themes (BC6's 7 + Megalopolis + High Contrast + Match system), icon (with the small version), projects (empty), trial mode, installer skeleton, **test media made by our own WebCodecs script** | **No FFmpeg check (question 1). Fixtures include a variable-frame-rate file, a truncated file and a renamed non-video file.** |
| 1b | Media and preview | **A multi-gigabyte generated file opens and seeks through the bridge within target. Variable-rate footage plays at the right speed.** |
| 1c | Timeline | **Projects at 29.97 using 30 and 25 sources land on the expected frames.** |
| 1d | Autosave and recovery | as in the roadmap |
| 1e | Export | **The software-only encoder path is tested by forcing `prefer-software`. HEVC is offered only when supported.** |
| 1f | 1.0 release | as in the roadmap |

---

## 14. Versions and names

- **Version:** 0.1.0 at stop 1a, up by 0.1 each stop, then 1.0.0 at stop 1f.
- **App:** product name "PixelPhantΩ Studio", package `pixelphant-studio`, appId `com.bc6.pixelphant`.
- **Installer:** `PixelPhant-Studio-Setup-<version>.exe`, with no spaces and no Ω, following ScribeForge's GitHub lesson.
- **App data:** `%APPDATA%\PixelPhant Studio`, and `%APPDATA%\PixelPhant Studio Trial` in trial mode.
- **Project files:** `<name>.pphant`. **Exports:** `<project name>.mp4`.
- **Repo:** git is started at stop 1a, with the Apache-2.0 `LICENSE` copied from ScribeForge.

---

## 15. Questions for you

Each question has a recommendation.

1. **FFmpeg.** Should Phase 1 drop FFmpeg and use Electron's own video support plus Mediabunny (section 4)? That changes the approved outline and build prompt, and I'd update both.
   _I recommend yes. It's tested, frame-exact, uses the graphics card, adds under 1 MB instead of about 90 MB, and has simpler licensing. Phase 2's plan decides on FFmpeg for ProRes._
2. **Mediabunny.** Should Mediabunny 1.66.2 (MPL-2.0) ship in the app, unchanged, with its licence in the notices?
   _I recommend yes._
3. **Unsupported formats.** Should ProRes and other codecs Electron can't play show a clear "not supported yet" message in Phase 1?
   _I recommend yes._
4. **Project file.** Should projects be JSON in `.pphant` files, with times counted in frames and a relative path kept for moved folders?
   _I recommend yes._
5. **HEVC export.** Should HEVC be offered only on PCs whose graphics card can encode it?
   _I recommend yes. H.264 MP4 stays the default everywhere._
6. **Cache.** Should the cache be limited to 5 GB in the app's data folder, with Clear cache in Settings?
   _I recommend yes._
7. **Autosave.** Should autosave run every minute to a separate recovery folder, with undo kept to 200 steps?
   _I recommend yes._
8. **Megalopolis.** Should the theme use the draft values in section 8?
   _I recommend yes. The stop 1a contrast test confirms them._
9. **Icon.** Should the icon be the line-art mask in [icon-draft.svg](phase0/icon-draft.svg), with a simpler 16px version made in stop 1a?
   _I recommend yes._
10. **Performance targets.** Should Phase 1 use the targets in section 12?
    _I recommend yes._
11. **Your own footage for manual tests.** Should the manual test scripts ask you to try a few real files (phone video, a camera clip, a screen recording)? They'd never be added to the repo.
    _I recommend yes. Real variable-rate phone footage is the case the generated fixtures can only imitate._
12. **Lore artwork.** None in Phase 1?
    _I recommend none._

~~Answer by number, or say "go" to accept every recommendation, and I'll start stop 1a.~~ Approved 2026-11-22.
