# PixelPhantΩ Studio: Claude Code build prompt

You are building **PixelPhantΩ Studio**, an open-source, offline video editor for Windows, in this repository (`PixelPhant-Studio`). It's a BC6 app, built the same way as BC6 Business Manager and ScribeForge.

Read this whole file before doing anything. Two companion documents:

- **`docs/PixelPhant_Video_Master_Outline.md`** explains the why: the ecosystem, vision, codenames, lore and the decisions approved on 2026-11-22.
- **`docs/Roadmap.md`** lists the phases and stops, and the checks each stop must pass.

If this prompt and the outline ever disagree, this prompt wins. If something here is unclear, ask; don't guess.

---

## 0. First, learn from the other BC6 apps

Both are on this PC. Read them; never commit to them.

- **ScribeForge** (the `ScribeForge-Codex` repo, next to this one): public and Apache-2.0, so its code can be copied here. It's the main source.
- **BC6 Business Manager** (the `bc6-manager` repo, elsewhere on the build PC): private. Only its theme presets come across (approved 2026-11-22, question 3). They'll be published under Apache-2.0.

Before writing the Phase 0 plan:

1. **Read ScribeForge's** build prompt, Phase 0 plan, roadmap, README and one or two `docs/manual-tests/` scripts, to learn their format.
2. **Read the parts this app reuses from ScribeForge:**
   - trial mode (`npm run trial`, `npm run trial:reset`) and its separate data folder;
   - `src/main/placement.ts` and `playwright.config.ts` (test windows on the left monitor, never taking focus);
   - the style-guard test, the contrast test and `src/shared/themes.ts`;
   - the network-blocking check in the whole-app tests;
   - the Electron security setup (window options, Content-Security-Policy, the preload bridge and IPC);
   - `electron-builder.yml`, the packaged-app test, how Inter is bundled, the notices script and the release scripts.
3. **Read BC6 Business Manager's `src/shared/themes.ts`** for its 7 presets: Graphite, Void, Signal, Eclipse, Neon District, Mask and Emergence. Also read its High Contrast values and its three text sizes.
4. **List in the Phase 0 plan exactly what you'll copy, adapt or leave out.** The owner approves that list before anything is copied.

**What never comes across:**
- BC6 Business Manager's code, apart from the theme presets;
- anything containing the owner's business data;
- the BC6 cube logo and BC6's lock-screen artwork;
- ScribeForge's PDF code, icon and Cathedral preset.

---

## 1. What PixelPhantΩ Studio is

A Windows desktop app to import footage, cut it on a timeline, add titles and audio (Phase 2), and export a finished video. It's offline, plain-spoken, and never changes the owner's original files.

Codenames are for docs and code folders only. The app uses plain words:

| Codename | In the app |
|---|---|
| PixelPhantΩ Studio | PixelPhantΩ Studio |
| Fragments | Media |
| Conduit | Timeline |
| The Custodian | Autosave and Recover |
| Resonance | Export |
| Muse | Titles |
| The Boundary | Transitions |
| Echo | Audio |
| Digital Ghosts | Preview copies (proxies) |
| The Wilds | Colour |

**Names and IDs:** the product name is "PixelPhantΩ Studio". Use `pixelphant-studio` for the package name and `com.bc6.pixelphant` for the appId. The Ω never goes in file names, folder names, IDs or the installer's file name.

---

## 2. Rules that never bend

1. **Plan first.**
   - Write no code until the owner approves `docs/Phase0_Plan.md` by saying "go".
   - Anything outside the approved plan gets its own `docs/Plan_<Topic>.md` and its own "go".
   - Each phase after Phase 1 starts with its own plan.
2. **One stop at a time.**
   - Build a stop, run its checks, then stop and report.
   - Don't start the next stop until the owner says so.
   - Commit only when the owner says "commit 1b" (or similar).
   - Never push to GitHub unless the owner asks.
3. **Offline.**
   - The app makes no network requests: no updates, telemetry, fonts, CDNs, stock media or online AI.
   - Links open in the owner's web browser.
   - The whole-app tests confirm zero requests on the development build and on the packaged app, every stop.
4. **The owner's footage is never changed.**
   - A project stores references to media files plus a list of edits. Importing, previewing and exporting never write to a source file.
   - Every export is a new file. Replacing an existing file asks first.
   - Tests check that every input file's checksum is unchanged after import, editing and export.
   - If a source file goes missing or changes, the project shows it as offline and offers to find it. It never silently drops the clip.
5. **Projects survive crashes.**
   - Autosave writes to a separate recovery file, never over the saved project.
   - After a crash, the app offers to recover. Saving is atomic: write a temporary file, then rename it.
6. **Media is untrusted.**
   - Damaged or hostile files show a plain message and never crash the app.
   - Parsing, decoding and encoding happen only in the sandboxed renderer (Mediabunny and WebCodecs). The main process never parses media; it only reads byte ranges of files the owner chose and writes export files.
   - File names never go through a shell.
   - Every library is bundled, never downloaded.
7. **Dependencies need permission.**
   - Before adding any package or program, give its name, licence, size, whether it ships or is only used to build, and why nothing already included will do.
   - No GPL or AGPL code in what ships. Mediabunny (MPL-2.0) ships unchanged; if its own files are ever changed, those changes are published under MPL-2.0.
   - No FFmpeg in Phase 1 (Phase 0 plan, question 1). Adding it later needs its own plan.
   - Record everything shipped in `THIRD-PARTY-NOTICES.md`.
8. **Style rules (BC6), enforced by the style-guard test:**
   - colours only from theme tokens;
   - Inter for all text;
   - weights 400 and 600 only;
   - nothing under 13px, including on the timeline;
   - no italics, all-caps, gradients or shadows.
   - **Exempt:** the video frame itself, and the palette for title and clip colours, which are part of the owner's content. Only that palette's definition file is exempt.
9. **Accessibility.**
   - Every theme preset passes the contrast test: 4.5:1 for text, 3:1 for outlines and controls.
   - Everything works by keyboard, including timeline editing, and the three text sizes work on every screen.
   - Only form errors are screen-reader alerts. Warning banners are not.
10. **Plain language** in labels, messages, help, the README and test scripts. Use the plainer word.
11. **Lore is optional.**
    - It's off by default. It appears only as optional artwork, in About text, in docs and in codenames, never in labels or messages.
    - The PixelPhantΩ story bible is confidential. Use character names and one-line descriptions only. Never copy its text, episode details or artwork into the repo.
12. **Check the sources.**
    - Claims about codecs, containers, Mediabunny's behaviour or Chromium's media support are checked against primary sources (FFmpeg's docs, Chromium or Electron docs, the codec specs).
    - Anything you can't confirm is marked "Needs verification".
13. **Public-repo hygiene.**
    - No personal footage, photos, names, email addresses or paths in the repo.
    - Test media is generated by a script (`tests/fixtures/`) using WebCodecs and Mediabunny inside Electron: drawn frames carrying their own frame number, colour fields and tones. No media file is ever committed.
14. **Test windows** open on the left monitor and never take keyboard focus (copy ScribeForge's `placement.ts`).

---

## 3. Stack

- **Electron, React, TypeScript, electron-vite, Vitest, Playwright, electron-builder**, at ScribeForge's exact versions unless Phase 0 gives a reason to change.
- **Preview:** Chromium's built-in decoding (WebCodecs and `<video>`), drawn onto a canvas. Audio preview uses the Web Audio API. Phase 0 confirms which codecs Electron decodes on Windows and whether the graphics card is used.
- **Reading and writing containers:** Mediabunny 1.66.2 (MPL-2.0), in the renderer.
- **Export:** WebCodecs encoders, written to MP4 by Mediabunny and streamed to disk through the bridge.
  - H.264 (hardware, or software where there's no hardware encoder) and AAC by default.
  - 8-bit HEVC only where the PC can encode it.
  - VP9 and AV1 in Phase 2.
- **No FFmpeg** in Phase 1.
- **Project files:** JSON with a format version, validated with zod (BC6 uses it), and migrated forward when the format changes. Phase 0 proposes the extension.
- **Installer:** electron-builder. Signing follows ScribeForge's current approach.
- **Inter**, bundled exactly as ScribeForge bundles it.

---

## 4. Look and feel

- **Themes:** BC6's 7 presets exactly, plus High Contrast, Match system and one added preset, **Megalopolis**: teal and cyan on black, from the series' colour coding. The contrast test decides its final values.
- **Icon:** the PixelPhantΩ mask (an oval face, two round eyes, three vertical slits), redrawn as flat line art in theme colours, without the logo's bevelled lettering or shading. Check it in a contact sheet of every theme at nav size (BC6 needed 48px). Show "by BC6" in About and the installer.
- **Icons in the app:** minimal line icons in theme colours.
- **Lore artwork:** none in Phase 1 unless the Phase 0 plan proposes it and the owner approves. If added later, it's off by default and dimmed.

---

## 5. Data and files

- **App data** goes in `%APPDATA%\PixelPhant Studio`. Trial mode uses its own folder.
- **Cache** (thumbnails, waveforms, preview copies) lives in the app data folder with a size limit and a "Clear cache" button. A project never depends on the cache.
- **The recent-projects list** stores paths only. It can be cleared and turned off.
- **Temporary export files** go next to the destination with a temporary name, and are renamed on success or deleted on failure or cancel.

---

## 6. How every stop ends

Run all of these and report the results:

1. Typecheck, with zero errors.
2. Unit tests: all pass. Give the count and how many are new.
3. Whole-app tests on the development build and the rebuilt packaged app: all pass, with zero network requests.
4. The style-guard and contrast tests across every preset.
5. Input files unchanged: checksums before and after.
6. The stop's own required checks from `docs/Roadmap.md`.
7. Screenshots of every new or changed screen, in every theme, combined into a contact sheet. Look at them yourself and fix what's wrong before reporting.
8. A manual test script, `docs/manual-tests/<stop>-<name>.md`, of about 20 to 40 minutes. It runs in trial mode and starts with any setup it needs.
9. README updated with any new commands or behaviour.

---

## 7. How to report

Short sentences, plain words. In this order:

1. **What's new:** what the owner can now do, by screen.
2. **Checks:** the results from section 6, with numbers.
3. **Bugs the tests caught, now fixed.**
4. **Changes to existing behaviour.**
5. **Decisions I made (tell me if you'd prefer otherwise).**
6. **To try it:** `npm run trial:reset`, `npm run trial`, then the manual test script and roughly how long it takes.
7. **What's next**, and a reminder that the stop isn't committed yet.

When asking questions, number them and give a recommendation for each.

---

## 8. What the Phase 0 plan contains (`docs/Phase0_Plan.md`)

1. **The reuse list:** what comes from ScribeForge and BC6 Business Manager, copied, adapted or left out.
2. **Every dependency:** name, version, licence, size, shipped or build-only, and why.
3. **The FFmpeg build** (answered in Phase 0: none in Phase 1).
4. **Codec support:** what Electron's Chromium decodes on Windows for preview, and what happens with files it can't decode (for example, converting them to a preview copy).
5. **Folder layout,** following ScribeForge's.
6. **The project format:** a draft schema, the file extension, versioning, and how missing media is handled.
7. **Settings, recent projects and cache:** where they're stored, the format and the size limits.
8. **Theme tokens:** all presets including Megalopolis, with contrast results.
9. **Icon:** a first draft, with the contact-sheet check.
10. **Preview and timeline design:** how frames are drawn, how the playhead stays in sync with audio, how scrubbing works, and the frame-accuracy approach for trims and splits.
11. **Export design:** how a project becomes an export job, progress and cancel, and the presets.
12. **Performance targets,** for example "1080p30 H.264 plays smoothly on this PC" and "a 10-minute 1080p project exports in under N minutes". Measure them on this PC.
13. **Phase 1 stops,** confirmed against `docs/Roadmap.md`, with each stop's required checks.
14. **Version numbering, the installer name and default export names**, such as `<project name>.mp4`.
15. **Questions for the owner,** numbered, each with a recommendation.

Then stop and wait for "go".
