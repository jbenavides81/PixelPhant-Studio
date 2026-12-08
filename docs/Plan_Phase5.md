# Plan: Phase 5, effects and finishing touches

_2026-12-04, after version 3.4.0. **Waiting for your answers in section 10, and your "go".** No code until then._

Phase 4 ended with PixelPhantΩ Studio 3.4.0, ready to publish. Phase 5 is the first phase past the original roadmap. It's built from the ideas in your manual tests, from what earlier plans set aside, and from what you asked for on 2026-12-04: "organizational items and extra features and effects".

**The short version:**
- **No new packages.** Everything here uses what the app already has: the canvas titles are drawn on, the graphics card program colour already uses, and the sound mix built into Chromium. The preview and the export keep drawing and mixing the same way, so what you see and hear is what you export.
- **Your testers come first.** Anything they find gets fixed as 3.4.1, 3.4.2 and so on, before or between Phase 5's stops (question 1).
- **Things that change over time** reuse the points you already draw for volume, pan and opacity, with the same five shapes (straight, smooth, fast, slow, hold).
- **Older projects keep opening.** Every new setting is optional in the project file. A project saved by Phase 5 needs Phase 5's version to open, as with every phase.
- **Seven stops,** in the order of question 2: title shadows (5a), organizing (5b), movement over time (5c), video effects (5d), sound effects (5e), changing titles and colour over time (5f), and the production's details (5g).
- **Organizing needs your input most** (question 6): I've suggested four things, but you may have others in mind.

---

## 1. Where the ideas come from

From [the roadmap's "Ideas for later"](Roadmap.md#ideas-for-later), all from stop 3c's manual test:
- **a shadow behind title text;**
- **keyframes for titles and other settings, such as colour;**
- **the production's details:** the director, writer and other credits.

Set aside by earlier plans:
- **sound effects such as EQ** ([the mixing plan](Plan_Mixing.md), step E);
- **position, size and crop changing over time** ([the Position and crop plan](Plan_PanCrop.md), question 3);
- **colour changing over time** ([Phase 3's plan](Plan_Phase3.md), section 7).

New in this plan, for "extra features and effects" and "organizational items": video effects (section 6) and organizing (section 4).

**Not in this plan:** ProRes export, signing the installer, and FFmpeg. Each still waits for its own plan (section 9).

---

## 2. What I checked (2026-12-04)

| # | Question | Result | What Phase 5 does |
|---|---|---|---|
| C1 | How are titles drawn? | With the browser's 2D canvas, the same code for the preview and the export. The canvas can draw a soft shadow behind text by itself. | 5a uses it. No new drawing code for the export. |
| C2 | How do volume, pan and opacity change over time? | Points on the clip (up to 1,000), each section with one of five shapes. Splitting, trimming and stretching a clip keep them right. | 5c and 5f use the same points for more settings, so the same tools and the same tests apply. |
| C3 | How is colour drawn? | A small program on the graphics card (WebGL2), the same for the preview and the export. | 5d's video effects are added to the same program, so they cost little speed. 5f feeds it values that change over time. |
| C4 | How is the sound mixed? | Chromium's own sound mixing, the same set-up for the preview and the export. It has an equalizer and a compressor built in. | 5e uses them: no new packages, and the export sounds like the preview. |
| C5 | Can a clip be turned or mirrored now? | No. | 5d adds rotate and flip. |
| C6 | The project file | Version 11, with every older version opened and brought up to date. | Version 12 at 5a, then one more for each stop that adds settings. Older projects keep opening. |
| C7 | The style rules ("no shadows") | They cover the app's own look. Your titles are your content: the title palette is already the one place the rules leave alone. | The title shadow is allowed. The app's own screens still have none. |

**Needs checking, at the stop it belongs to:**
- Whether MP4 and WebM files can carry the production's details (title, director, year and so on) through the export library the app uses (5g). If not, the details still go on screen in credits.
- How much speed a blur costs on 4K footage (5d). If it's too slow to preview, it gets a lighter preview while editing, with the full blur in the export.

---

## 3. Title shadows (stop 5a, 3.5.0)

The Titles tab gains **Shadow**, next to Outline and Box:
- **On or off,** off at first.
- **Colour** (black at first) and **how solid** it is (0 to 100%).
- **Softness:** 0 for a hard shadow, up to a wide blur.
- **Distance and direction:** how far the shadow falls, and which way (down and to the right at first).

It works with every title style, with an outline and with a box. It's drawn the same way in the preview and the export.

### Required checks
- A unit test for the shadow's settings, their limits, and older projects (no shadow).
- A pixel test: a title with a shadow, in the preview and in an exported frame, has the shadow's colour where it should fall, and both match.
- Screenshots of the Titles tab in every theme.

---

## 4. Organizing (stop 5b, 3.6.0)

Question 6 asks which of these you'd like. My suggestions, each small and offline:
- **Folders in Project media:** put clips into folders (such as "Interviews", "B-roll", "Music"), and open or close them. Dragging and importing work as now. Folders exist only in the project: your files never move.
- **Colour labels:** give a clip or a media file one of six label colours, seen on the timeline and in Project media. "Select every clip with this label" helps with long projects.
- **Markers:** press M to put a marker on the timeline at the playhead, with a name and a note. Jump between markers. Markers can be exported as a list of times (for YouTube chapters, for example).
- **Searching Project media:** a box that filters by name.

### Required checks
Decided with question 6. At least: undo and redo for every change, projects saved and opened with folders, labels and markers kept, and older projects opening unchanged.

---

## 5. Movement over time (stop 5c, 3.7.0)

**Position, size and crop can change over a clip,** with points, as volume and opacity do today. A picture can glide across the frame, zoom in slowly (a "Ken Burns" move), or be revealed by its crop.

- In the Clip tab, each of position, size and crop gets **"Change over time"**. Turned on, the clip shows its points, and moving the picture in the preview at a point changes that point.
- The five shapes apply to each section, so a move can ease in and out.
- Splitting, trimming, stretching and changing speed keep the points in the right place, as they already do for volume.

### Required checks
- Unit tests for the value at any frame, and for splitting, trimming and speed.
- A pixel test: the picture is at the right place at the first, middle and last frame, in the preview and the export.
- A whole-app test that adds points, moves the picture, undoes and redoes.

---

## 6. Video effects (stop 5d, 3.8.0)

A new **Effects** section in the Clip tab. Question 7 asks which to include. My suggestion:
- **Rotate** (any angle) and **flip** (left to right, or top to bottom).
- **Blur,** and **sharpen.**
- **Vignette:** darker edges, with size and strength.
- **Film grain,** with strength. The grain is the same every time the project is exported.
- **Black and white** already exists (saturation at 0), so it isn't repeated.

Each effect can be turned off without losing its settings, and the scopes show the result. Effects are drawn by the same graphics card program as colour (C3), in the preview and the export.

### Required checks
- Unit tests for each effect's settings and limits.
- A pixel test for each effect: preview and exported frame match, and turning the effect off gives the untouched picture.
- Playback speed on 4K with every effect on, measured on your PC (and skipped on GitHub's machines, which have no graphics card).

---

## 7. Sound effects (stop 5e, 3.9.0)

The mixing plan's step E. For each sound clip, and for each sound track:
- **Equalizer:** low, middle and high, plus a **low cut** for rumble and wind, and a **high cut**.
- **Compressor:** evens out loud and quiet speech, with one "Amount" setting, and the full settings under "More".
- **Presets:** "Clearer voice", "Less rumble", "Phone call", "Radio".

Track effects apply after clip effects, before the track's volume and pan. The meters and the mixer show the result.

### Required checks
- Unit tests for the settings, and for older projects (no effects).
- A sound test: a test tone through each effect has the expected level at the expected pitch, in the preview's mix and in the exported file, and both match.
- Turning effects off gives the untouched sound.

---

## 8. Titles and colour changing over time (stop 5f, 3.10.0), and the production's details (stop 5g, 3.11.0)

### 5f: titles and colour over time
- **A title's** size, colour, position and how solid its box is can change over the title, with points (as in 5c).
- **A clip's colour:** exposure, contrast, saturation, temperature and tint can change over the clip. The wheels and LUTs stay the same for the whole clip (question 8).

Required checks: as 5c's, for titles and colour, with the scopes following the change while playing.

### 5g: the production's details
- **Project > Production details:** the title, the director, writers, producers, cast, crew (as many name-and-role lines as you like), the company, the year, and a copyright line.
- **"Make credits from the details"** adds a Credits title filled in from them, which you can then edit like any title.
- **The export** writes the title, director, year and copyright into the video file, if the file type allows (see "Needs checking").
- Kept in the project file only. Nothing is sent anywhere.

Required checks: unit tests for the details and the credits made from them; a whole-app test that fills them in, makes credits and exports; a test that reads the details back from an exported file, where the file type allows.

---

## 9. Stops, and what's left out

| Stop | What | Version |
|---|---|---|
| **3.4.x** | Fixes from your testers, as needed | 3.4.1 and on |
| **5a** | Title shadows | 3.5.0 |
| **5b** | Organizing | 3.6.0 |
| **5c** | Movement over time | 3.7.0 |
| **5d** | Video effects | 3.8.0 |
| **5e** | Sound effects | 3.9.0 |
| **5f** | Titles and colour changing over time | 3.10.0 |
| **5g** | The production's details | 3.11.0 |

Every stop ends as before: the build prompt's section 6 checks, screenshots in every theme for anything you can see, a manual test, the README, the changelog, and a release made with `npm run release`, published only when you say so.

**Left out of Phase 5:**
- **ProRes export, and FFmpeg:** each still needs its own plan.
- **Signing the installer:** a possible plan after testers have used 3.4.0.
- **Noise reduction** (the mixing plan's step E lists it): Chromium has nothing built in for it, so it would need a new package or a lot of new code. It could be its own plan.
- **Effects from outside the app** (plug-ins), and green screen (chroma key). Green screen could be its own plan later.
- **Anything online:** no stock media, no cloud effects, no update checks.

**Changes to the roadmap, after "go":** add Phase 5 with the stops above, each stop's checks as it starts, and take the three ideas out of "Ideas for later".

---

## 10. Questions for you

1. **Testers first.** Fix what your testers find as 3.4.1 and on, before or between Phase 5's stops, whichever stop is in progress?
   _I recommend yes: a tester's problem usually matters more than a new feature._
2. **The order.** Title shadows, organizing, movement over time, video effects, sound effects, titles and colour over time, the production's details (5a to 5g)?
   _I recommend this order: small and visible first, then the larger stops, each building on the one before._
3. **The branch.** Start Phase 5 on a new branch `phase-5`, from main after the Phase 4 pull request is merged?
   _I recommend yes. Writing this plan doesn't need to wait, but code does, so Phase 4 and Phase 5 stay apart._
4. **Versions.** A new middle number for each stop (3.5.0 to 3.11.0), and 4.0.0 kept for when something old can't be opened any more?
   _I recommend yes, as [docs/Releasing.md](Releasing.md) describes._
5. **The title shadow's settings.** On or off, colour, how solid, softness, distance and direction?
   _I recommend these. Fewer would be simpler; more (such as a second shadow) can come later._
6. **Organizing.** Which of these: folders in Project media, colour labels, markers, searching Project media? And did you have other things in mind?
   _I recommend all four. Tell me anything else you meant by "organizational items", and I'll add it here before "go"._
7. **Video effects.** Rotate and flip, blur, sharpen, vignette, film grain?
   _I recommend these six. Others you'd like can be added now or later._
8. **Colour over time.** Only the five numbers (exposure, contrast, saturation, temperature, tint), with the wheels and LUTs fixed for the whole clip?
   _I recommend yes. Wheels and LUTs changing over time are much harder to show and to judge on the scopes._
9. **The production's details.** The fields in section 8, kept in the project, with "Make credits from the details", and written into the exported file where possible?
   _I recommend yes._

Answer by number, or say "go" to accept every recommendation.
