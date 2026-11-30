# Plan: Phase 3, colour and captions

_2026-11-28, after version 2.0.0. **Approved by the owner with "go" on 2026-11-28**, with every recommended answer in section 10._

Phase 2 made a layered editor: tracks, picture layers, envelopes, transitions, titles, speed, preview copies and WebM. Phase 3 adds **colour** (adjusting a clip's colour, and `.cube` LUTs) and **captions** (importing SRT files, editing them, burning them in, and making them from speech, offline).

This plan covers what the roadmap expects of Phase 3, how each part works, what was measured on this PC, the order of the stops, and the questions for you. The same rules apply throughout: offline, your footage is never changed, plain words, every drag has a keyboard way, and every change can be undone.

---

## 1. What the roadmap expects

From [the roadmap](Roadmap.md), Phase 3:
- colour adjustments and `.cube` LUTs (the Wilds);
- SRT caption import and burn-in;
- offline speech-to-text for captions, decided in this plan.

Nothing in Phase 3 was built early. Titles (stop 2e) already draw text the same way in the preview and the export, and captions reuse that code.

---

## 2. Colour (the Wilds)

### 2.1 Colour adjustments

- **A Colour part in the Clip tab**, for video, picture and title clips. Each number slides, types and double-clicks back to its default, like the Clip tab's other numbers:
  - **Exposure:** brighter or darker, in stops (−4 to +4);
  - **Contrast;**
  - **Saturation:** from black and white (0%) up to 200%;
  - **Temperature:** warmer (more orange) or cooler (more blue);
  - **Tint:** more green or more magenta;
  - **Shadows, Midtones and Highlights:** each with a level, and a colour wheel that pushes that part of the picture towards a colour ([question 2](#10-questions-for-you-answered-every-recommendation-accepted)).
- **Ready-made looks** at the top of the Colour part: **Black and white**, **Warm**, **Cool**, **Faded** and **Punchy**. Each one just sets the numbers above, so you can change it afterwards. They're made by the app, so nothing is copied from anyone.
- **Put back** resets a clip's colour.
- **Copy colour** and **Paste colour** in the clip menu (and Ctrl+Alt+C, Ctrl+Alt+V) copy every colour setting, LUT included, to other clips.
- **Before and after:** a button under the preview shows the picture without colour changes on the left half and with them on the right, with a line you can drag. It's never in the export.
- **Each video track can have colour settings too** ([question 3](#10-questions-for-you-answered-every-recommendation-accepted)), applied after its clips' own, like the track's opacity and blend mode. That's how one look goes over a whole track.

### 2.2 LUTs

A LUT (look-up table) is a file that maps every colour to another one. Cameras and colourists share them to give footage a particular look, or to turn a camera's flat "log" picture into normal colours.

- **Import a LUT** with Ctrl+I or by dragging a `.cube` file in, like media. LUTs go in **Project media** under their own heading, **LUTs**.
- **Apply one** by dragging it onto a clip or a video track, or choosing it in the Colour part.
- **Strength**, from 0 to 100%, mixes the LUT's look with the picture.
- **The LUT goes after the clip's own colour settings** by default. A switch puts it first, for camera LUTs that expect the untouched log picture ([question 4](#10-questions-for-you-answered-every-recommendation-accepted)).
- **Both kinds of `.cube` file** are read: 3D LUTs up to 65 × 65 × 65, and 1D LUTs up to 65,536 entries. Files that are damaged, too big or not a LUT get a plain message, and the app keeps working.
- **The project points at the LUT file,** as it does with media, rather than copying it in ([question 5](#10-questions-for-you-answered-every-recommendation-accepted)). A LUT file that's moved shows as offline, with **Find file**, and the clip is drawn without it until it's found. Exporting waits until every LUT is found, as it does for media.

### 2.3 Scopes

Scopes show the picture's brightness and colour as a graph, so you can judge colour by more than eye.

- **A Scopes tab** next to Mixer, showing the frame at the playhead ([question 6](#10-questions-for-you-answered-every-recommendation-accepted)):
  - **Waveform:** brightness from left to right across the frame;
  - **Vectorscope:** how strong each colour is, with marks for skin tones and the safe limits;
  - **Histogram:** how much of the picture is at each brightness, for red, green and blue.
- They update as you change the colour, and while the preview plays, as often as the PC allows without making playback stutter.
- The scope's lines are drawn in the video's own colours, so the style rules don't apply to them, as for the video frame itself.

### 2.4 How colour is drawn

- **A colour step, written in WebGL 2,** goes between decoding a frame and laying it on the frame (`src/renderer/src/media/colour.ts`). It runs on the graphics card.
- It works in floating point, so stacking adjustments doesn't band. The LUT is a 3D texture, mixed smoothly between its points.
- **The preview and the export use the same colour step,** as they use the same drawing code now, so they match. A test compares the two frame by frame.
- **Clips with no colour settings skip it,** so projects without colour play exactly as they do now.
- **Pictures are treated as ordinary Rec. 709 video** (what nearly all footage, phones and LUTs expect). HDR footage and colour management are left out of Phase 3 ([section 7](#7-left-out-of-phase-3)).

---

## 3. Captions

### 3.1 Caption tracks

- **Caption tracks** sit below the sound tracks, with their own **Add track** entry, up to 4 of them, one for each language ([question 7](#10-questions-for-you-answered-every-recommendation-accepted)). Each has a name (such as "English"), Lock and Hide.
- **A caption is a clip with text.** It moves, trims and splits like any other clip, and snaps to the cuts. Dropping one onto another never covers it, as for every clip.
- **Its text** is typed in the Clip tab, over one or two lines. **Ctrl+Shift+K** adds a caption at the playhead, ready to type, and **Enter in the text box, then Tab** goes on to the next one, so you can type captions while the video plays and pauses.
- **Reading speed marks:** a caption that's on screen too briefly for its words (more than 20 letters a second), or has a line over 42 letters, gets a small mark and a note saying why. Nothing is changed for you.

### 3.2 Importing

- **Import captions** (in File, or by dragging the file onto the timeline) reads **SRT** files, and **WebVTT** (`.vtt`) files too ([question 8](#10-questions-for-you-answered-every-recommendation-accepted)). They go onto a new caption track, starting at the start of the timeline, or at the playhead if you choose.
- **Text encodings:** UTF-8 and UTF-16 are read as they are. Older files in Windows' Western European encoding are read as that, with a note saying so.
- **Bold and italic** (`<b>`, `<i>`) are kept. Other markup (colours, positions) is removed, with a note.
- **Times are rounded to the nearest frame,** like everything on the timeline.
- A file that's damaged or isn't captions gets a plain message saying which line is wrong.

### 3.3 How captions look

- **Each caption track has one style,** set in the Clip tab when the track is selected: Inter or Inter Display, weight, size, colour, an outline, and a box behind the text. It's drawn by the same code as titles, so the preview and the export match.
- **They sit at the bottom centre, inside the safe area for text,** by default. **Top** is a choice for when there's something at the bottom. Two lines at most.

### 3.4 Exporting captions

The Export dialog gets a **Captions** choice:
- **None** (the default when there are no captions);
- **Burned in:** the chosen caption track is drawn into the picture, so it shows everywhere and can't be turned off;
- **As a separate file:** an `.srt` file is written next to the video, with the same name (`My film.srt`). Video players that find it show it, and websites accept it ([question 9](#10-questions-for-you-answered-every-recommendation-accepted)).

Burned in and the separate file can both be chosen at once. The separate file follows the same safety as the video: written as `.partial` and renamed at the end, and it asks before replacing a file that's there.

Captions **inside** the video file (a track viewers turn on and off) are possible: Mediabunny 1.66.2, already shipped, can write WebVTT caption tracks into MP4 and WebM. But which players show them is _needs verification_, so they wait for a later stop ([section 7](#7-left-out-of-phase-3)).

**Exporting captions only:** File > **Export captions** writes a caption track as `.srt` or `.vtt`, without making a video.

---

## 4. Captions from speech (offline)

### 4.1 What it does

- **Make captions from speech** (in the caption track's menu, or the clip menu of a sound clip) listens to the sound and writes captions onto a new caption track.
- It listens to **the timeline's mix** (what you hear), or **one clip**, chosen when it starts.
- **Language:** found by itself, or chosen from a list.
- Words are grouped into captions of up to two lines of 42 letters, and at most 7 seconds, breaking at pauses and sentence ends.
- **A progress bar and Cancel.** It runs while you keep working, and never stops the preview.
- **Everything runs on this PC.** Nothing is sent anywhere, and the test for zero network requests runs on it too.
- The captions are a starting point: speech-to-text makes mistakes, especially with names, so you check them. The reading speed marks help.

### 4.2 Which engine

Speech-to-text needs a model (a large file of learned weights) and the code to run it. Every option below is offline, open source and free of GPL. The standard model family is OpenAI's **Whisper**, whose code and weights are MIT-licensed.

| Option | How it runs | Licence | Fits the app's rules? |
|---|---|---|---|
| **A. Transformers.js and ONNX Runtime Web** | In the renderer, on the graphics card through WebGPU (on the processor if there's no WebGPU) | Apache-2.0 and MIT | Yes: it runs in the sandboxed renderer, like the video code, with no separate program |
| **B. whisper.cpp** | A separate program the app starts, on the graphics card through Vulkan | MIT | Partly: it's a separate native program. The official Windows downloads don't include the Vulkan build (_needs verification_), so it would be built from source (needing the Vulkan SDK) or taken from someone else's build |
| **C. Windows' own speech recognition** | Built into Windows | Windows' licence | No: its offline quality is much lower, and it's tied to Windows' language packs |

**I recommend option A** ([question 10](#10-questions-for-you-answered-every-recommendation-accepted)). It keeps everything in the sandboxed renderer, adds no separate program, and uses the graphics card. WebGPU is available in Electron 44.7.2 on this PC (section 5).

**The model:**
- **Whisper base** (multilingual, about 80 MB once compressed for the browser, _needs verification_) ships with the installer ([question 11](#10-questions-for-you-answered-every-recommendation-accepted)). It's fast and good on clear speech.
- **Whisper small** (about 250 MB, _needs verification_) is noticeably more accurate. The app could use it if you put it in its models folder yourself; the README would say where to get it. The app never downloads anything.
- The installer grows from about 98 MB to about 200 MB.

**Before the speech stop starts**, it measures option A on this PC with the test media: how long 10 minutes of speech takes, on the graphics card and on the processor, and the memory used. Then it asks your permission for the packages, with their exact names, versions, licences and sizes, as the build prompt requires. If option A turns out too slow, the stop stops and reports, with option B as the fallback.

### 4.3 Testing it

Test media is generated, never recorded. To test speech, the fixtures script makes **spoken test sentences with Windows' own text-to-speech** (built into Windows, so nothing new is added), saved as WAV files in `tests/fixtures/out`. The tests check that the words come back (allowing for small mistakes) at the right times, within a few frames.

---

## 5. Measured on this PC (2026-11-28)

Measured on the build PC (Ryzen 9 5900X, Radeon RX 7900 XTX), with Electron 44.7.2, in a scratch folder outside the repo. Each frame was uploaded to WebGL 2, given exposure, contrast, saturation and temperature plus a 33 × 33 × 33 LUT, and drawn back onto a 2D canvas, as the app would do it.

| What | Result | What the app does |
|---|---|---|
| **Colour and a LUT, 1080p** | 1.0 ms a frame (about 960 frames a second) | A 30 fps preview has 33 ms for each frame, so colour costs about 3% of it |
| **Colour and a LUT, 4K** | 1.9 ms a frame (about 540 frames a second) | Two 4K layers with colour still fit easily |
| **WebGL 2 3D textures in floating point** | Work | LUTs are 16-bit floating-point textures |
| **WebGPU** (for speech-to-text) | Available, including 16-bit floating point | Option A can run on the graphics card |
| **Caption tracks inside MP4 and WebM** | Mediabunny 1.66.2 writes WebVTT tracks into both | Possible later; which players show them is _needs verification_ |

**Needs verification** (tested in the stop that needs it):
- whether 10-bit HEVC footage keeps its extra precision when it reaches WebGL, or arrives as 8-bit;
- how often the scopes can update while 4K plays.

**Speech to text, measured at the start of stop 3f (2026-11-29),** in Electron 44.7.2 on the build PC, in a scratch folder outside the repo: 10 minutes of speech (141 sentences from Windows' text-to-speech, two voices), Transformers.js 4.3.2, Whisper base with word times (`onnx-community/whisper-base_timestamped`). No network request was made.

| Setup | 10 minutes of speech took | Memory, all of the app's processes | Words wrong |
|---|---|---|---|
| Graphics card (WebGPU), 16-bit model | 2 min 12 s | 1.7 GB | 1.6% |
| Graphics card, 4-bit decoder | 2 min 11 s | 1.5 GB | 1.7% |
| Processor, 24 threads, 8-bit model | 2 min 10 s | 1.3 GB | 1.5% |
| **Processor, 8 threads, 8-bit model** (chosen) | **1 min 54 s** | **1.2 GB** | **1.5%** |
| Processor, 4 threads | 2 min 8 s | 1.2 GB | 1.5% |
| Processor, 1 thread | 4 min 1 s | 1.2 GB | 1.5% |

- **The graphics card is no faster here:** the time goes on writing the text a word or two at a time (about 30 ms each), not on the heavy maths. So the stop uses the processor, which also leaves the graphics card to the preview and the export, and works on PCs without WebGPU. Using several threads needs the window to be cross-origin isolated, which stop 3f added.
- **Words wrong** doesn't count spelling differences: numbers written as digits and American spellings.
- **Times:** the model's own times start about 0.1 seconds late and often end 1 to 2 seconds late (the last word stretches into the pause). Moving each caption's start and end to where the sound itself starts and stops put every start and 131 of 140 ends within 3 frames.
- **The model's size:** 77 MB for the 8-bit model (the processor's), 146 MB for the 16-bit one. With ONNX Runtime's 14 MB program, the installer grows by about 52 MB once compressed.

---

## 6. How it works

### 6.1 The project file: format version 9

Version 9 adds the fields below. **Older projects open unchanged**, with everything new at its default, and a test checks this. A project saved by Phase 3 opened in 2.0 says plainly that it was made by a newer version, as now.

- **Clips and video tracks:** an optional `colour` with the adjustments in section 2.1, and an optional LUT (which LUT, its strength, and whether it goes first).
- **Media:** a LUT is a media item of a new kind, `lut`, with its path saved as a media file's is, including the path relative to the project.
- **Tracks:** a new kind, `caption`, with a name, a language, lock, hide and a style.
- **Caption clips:** a clip with `caption` text instead of media, like a title clip.

Times stay in whole frames. Nothing new is saved outside the project file, except LUTs and the files you export.

### 6.2 Drawing

- The colour step (section 2.4) is added to the compositor in `draw.ts`, used by the preview and the export: decode, then colour, then position, size, crop, opacity and blend, as now.
- Captions are drawn after every video track, on top, when they're shown in the preview or burned into the export.
- The scopes read the composed frame the preview already makes. They read a smaller copy of it, on the graphics card, so they cost little.

### 6.3 Reading files safely

- **`.cube`, `.srt` and `.vtt` files are text, but untrusted.** Each is read through the same bridge as media, with a size limit (100 MB for a LUT, 10 MB for captions), and parsed in the renderer by plain, tested code in `src/shared`. Bad files get a plain message. The tests include damaged and hostile files: missing numbers, huge sizes, wrong encodings, and endless lines.
- **Media files are still only read.** A LUT file is only read, never changed.

### 6.4 New packages

- **Colour, LUTs, scopes and captions need no new package.** They use WebGL 2, Mediabunny and the code already shipped.
- **Speech-to-text needs new packages** (section 4.2). Its stop asks for them first, with names, versions, licences and sizes, and adds them to THIRD-PARTY-NOTICES.md. The Whisper model's licence (MIT) goes there too.

---

## 7. Left out of Phase 3

Each could have its own plan later:

- **Colour that changes over time** (keyframes or envelopes for colour). Colour is the same for the whole clip in Phase 3.
- **Curves** (dragging a line to shape brightness and colour) and colour masks (changing only one colour or one area).
- **HDR footage and colour management** (for example HLG, PQ, Rec. 2020 and wide-gamut screens). HDR files open as they do now, but aren't treated as HDR.
- **Exporting LUTs**, or making a LUT from your colour settings.
- **Caption tracks inside the video file** (section 3.4), until it's checked which players show them.
- **Translating captions** into another language. Whisper can translate into English, but it's a separate feature to check.
- **Styled caption formats** such as ASS/SSA, and positions inside SRT files.

---

## 8. Stops

Each stop ends with the usual checks (build prompt, section 6), plus its own checks below. Versions go up by one minor number per stop, and the last stop is **3.0.0** ([question 12](#10-questions-for-you-answered-every-recommendation-accepted)).

| Stop | What | Version |
|---|---|---|
| **3a** | Colour adjustments, looks, before and after, copy and paste | 2.1.0 |
| **3b** | LUTs | 2.2.0 |
| **3c** | Scopes | 2.3.0 |
| **3d** | Caption tracks, importing and editing | 2.4.0 |
| **3e** | Exporting captions: burned in and as files | 2.5.0 |
| **3f** | Captions from speech | 2.6.0 |
| **3g** | The 3.0 release | 3.0.0 |

**Each stop's own checks:**

**3a: colour adjustments.**
- Each adjustment is checked on generated frames against the expected colour numbers, to within one step in 255.
- The preview and the export match frame by frame, with colour on several layers and through a transition.
- A clip with no colour settings draws exactly as in 2.0.
- 4 layers of 1080p30 and 2 of 4K30, each with colour, still play with no dropped frames.
- Version 8 projects open unchanged.

**3b: LUTs.**
- Generated `.cube` files (an identity LUT, a known colour shift, a 1D LUT) give the expected colours, to within one step in 255.
- Damaged, huge and wrongly-encoded `.cube` files give plain messages, and the app keeps working.
- A moved LUT shows as offline, Find file links it again, and exporting waits for it.
- The LUT file's checksum is unchanged after import, editing and export.

**3c: scopes.**
- On generated frames (colour bars, a grey ramp), each scope shows the expected shape and positions.
- Playing 4K with the scopes open drops no frames.

**3d: caption tracks.**
- SRT and WebVTT files, including generated awkward ones (UTF-16, the Western European encoding, missing blank lines, overlapping times, emoji and Ω), import with the right text and times, to the frame.
- Damaged files give a plain message naming the line.
- Every edit (move, trim, split, delete, typing) can be undone, and captions stay in their track's rules.
- Captions are edited entirely by keyboard.

**3e: exporting captions.**
- Burned-in captions are read back from the exported frames: in the right place, at the right frames, matching the preview.
- The `.srt` file written by the export, read back, has the same text and times as the timeline, to the frame.
- Exporting captions only, as `.srt` and `.vtt`, gives files other programs read (checked against the SRT and WebVTT rules).

**3f: captions from speech.**
- Measured first: the speed and memory of option A on this PC, reported before any package is added.
- Spoken test sentences (made with Windows' text-to-speech) come back with their words, allowing for small mistakes, at the right times, within a few frames.
- Cancel stops it straight away and leaves the timeline as it was.
- Zero network requests while it runs, on the development build and the packaged app.

**3g: the 3.0 release.**
- The full README.
- A manual test covering all of Phase 3.
- The installer, built and tested: the whole suite on the installed app, and install, trial mode and uninstall.
- THIRD-PARTY-NOTICES.md lists everything shipped, the speech model included.

---

## 9. Changes to the roadmap, after "go"

- Replace Phase 3's "expected contents" with the stops in section 8.
- Add each stop's checks as it starts, as in Phase 2.

---

## 10. Questions for you (answered: every recommendation accepted)

1. **The order of the stops.** Is section 8's order right: colour, LUTs, scopes, captions, caption export, then speech?
   _I recommend this order. LUTs build on the colour step, and speech builds on caption tracks. If captions matter more to you right now, 3d to 3f can come first; colour doesn't depend on them._

2. **Shadows, Midtones and Highlights wheels.** Should 3a have the three colour wheels, as well as the plain adjustments?
   _I recommend yes. They're how most colour correction is done (they match "lift, gamma and gain" in other editors), and each is a keyboard-friendly pair of numbers as well as a wheel._

3. **Colour on whole tracks.** Should video tracks have their own colour settings and LUT, as well as clips?
   _I recommend yes. It's the simplest way to put one look over a whole film (put everything on one track, or give each track the same look), and it uses the same colour step._

4. **Where the LUT goes.** After the clip's colour settings by default, with a switch to put it first?
   _I recommend yes. "After" suits creative looks, which are most LUTs. "First" suits camera LUTs, which expect the untouched log picture._

5. **Pointing at LUT files.** Should a project point at a LUT file, like media, rather than copying it into the project?
   _I recommend pointing at it. A 65-point LUT is about 8 MB of text, which would make every save and recovery copy slow. Pointing works like media already does, with offline and Find file._

6. **Scopes.** Waveform, vectorscope and histogram, in a Scopes tab, as their own stop?
   _I recommend yes. Colour is hard to judge on one screen by eye. If you'd rather not have them, 3c goes, and the later stops move up._

7. **How many caption tracks?** Up to 4, one for each language?
   _I recommend 4. Most videos need one; a few need two or three languages. The limit can be raised later without changing the file format._

8. **WebVTT as well as SRT.** Should importing read `.vtt` files too?
   _I recommend yes. It's the web's caption format and nearly the same as SRT, so it costs little._

9. **Captions in the export.** Burned in and as a separate `.srt` file in Phase 3, with captions inside the video file waiting?
   _I recommend yes. Burned in works everywhere, and a separate `.srt` is what YouTube and most players take. Captions inside the file wait until it's checked which players show them._

10. **The speech engine.** Option A: Transformers.js and ONNX Runtime Web, in the renderer, on the graphics card?
    _I recommend option A. It stays inside the sandbox with no separate program, and uses this PC's graphics card through WebGPU. Its stop measures it before asking for the packages, with option B (whisper.cpp) as the fallback._

11. **Shipping the speech model.** Should Whisper base ship with the installer (about 100 MB more), with Whisper small as one you can add yourself?
    _I recommend yes. Captions from speech then work straight after installing, with nothing to download. If you'd rather keep the installer small, the model could be a separate file you add, which the README would explain._

12. **Version numbers and branch.** Stops 3a to 3f as 2.1.0 to 2.6.0, the release as 3.0.0, on a new branch `phase-3` from where Phase 2 ended?
    _I recommend yes, as in Phase 2. `main` stays at 1.0.0 until you want to bring it up to date. I won't merge or push anything without your say-so._
