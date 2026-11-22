# Manual test: stop 1b, media and preview

About 35 minutes. Everything runs in **trial mode**, so your real settings are never touched. Steps 27–31 use a few of your own videos; they're only read, never changed, and never added to the repo.

Each step says what to do, then **what you should see**. If something doesn't match, note the step number and what you saw.

## Setup

Do these first, in a terminal in the `PixelPhant-Studio` folder.

A. Install the packages and make the test media (in `tests\fixtures\out`):
```bash
npm install
```
```bash
npm run fixtures
```
B. Start from clean trial data, then start trial mode:
```bash
npm run trial:reset
```
```bash
npm run trial
```
C. In File Explorer, make a folder for this test, for example `Documents\PixelPhant 1b`, with a subfolder `Footage`. Copy `a-1080p30.mp4`, `d-4k30.mp4`, `e-vfr.mp4`, `g-tone.wav` and `i-still.png` from `tests\fixtures\out` into `Footage`.

## The editing screen

1. Press **Ctrl+N** and create a **1080p, 30 frames a second** project. **The Project screen has the project's name and "Unsaved changes" at the top, two tabs on the left (Project media and Explorer), the preview on the right, and a strip at the bottom saying the timeline comes in the next version.**
2. Look at the Project media tab. **"Drag videos, sound and pictures here…", and an Import media button.**

## Importing

3. Press **Ctrl+I** and choose all five files in `Footage`. **"Added 5 files to the project." Each row has a thumbnail (a waveform for the sound file) and its details:**
   - **a-1080p30.mp4: 0:10 · 1920 × 1080 · 30 fps · H.264**
   - **d-4k30.mp4: 3840 × 2160**
   - **e-vfr.mp4: "30 fps (varies)"**
   - **g-tone.wav: 0:03 · WAV (PCM)**
   - **i-still.png: 1920 × 1080, no length**
4. Press Ctrl+I again and choose `a-1080p30.mp4`. **"1 file was not added." Details says it's already in the project.**
5. Press Ctrl+I and choose `x-truncated.mp4`, `y-not-video.mp4` and `z-empty.mp4` from `tests\fixtures\out`. **"3 files were not added." Details gives a plain reason for each (incomplete, not a video, empty). The app doesn't crash.**

## Dragging in from Windows

6. Remove `d-4k30.mp4` with its **×** button. **"Removed d-4k30.mp4 from the project. The file itself hasn't been touched." It's still in `Footage`.**
7. Drag `d-4k30.mp4` from File Explorer onto the Project media list. **The list is outlined while you drag; when you let go, it's added again with its thumbnail.**
8. Drag `d-4k30.mp4` onto the **Project media** tab itself. **"1 file was not added." Details says it's already in the project.**
9. Drag a `.pphant` project file onto the editor. **A message says projects can't be added as media.**

## The Explorer tab

10. Click the **Explorer** tab. **It opens your Videos folder (or the last folder you used). Folders come first, then media files with their sizes.**
11. Use **Go to…** to pick **Documents**, then double-click your way to `PixelPhant 1b\Footage`. **The path above the list shows where you are.** Click **↑**. **You're in `PixelPhant 1b`.** Go back into `Footage`.
12. **Media already in the project show "In project".** Tick **Show all files**. **Any other files appear greyed out.** Untick it.
13. Click `e-vfr.mp4`. **The preview shows it straight away, with no tag, because it's already in the project.** Now copy `b-1080p60.mp4` from `testsixtures\out` into `Footage`, click **↑** and go back into `Footage` to refresh, and click it. **The preview shows it with "Not in the project" and an Add to project button. The Project media count doesn't change.**
14. Click **Add to project** in the preview. **The tag goes, the file shows "In project", and the Project media count goes up by one.**
15. Click one file, Ctrl+click another, and drag them onto the **Project media** tab. **Both are added (or reported as already in the project).**
16. In File Explorer, check `Footage`. **Nothing was moved, renamed or changed.**

## The preview

17. On Project media, click `a-1080p30.mp4`. **Its first picture shows, with block patterns along the top and the number 0. The timecode says 00:00:00:00 / 00:00:10:00.**
18. Press **Right arrow** 5 times. **The number on the picture is 5, and the timecode ends :05.** Press **Left arrow**. **4.**
19. Press **End**. **299, 00:00:09:29.** Press **Home**. **0.**
20. Press **Space**. **It plays smoothly at normal speed, with a steady tone. It stops by itself at 299.** Play it again and press **Space** halfway. **It pauses.**
21. Press **L** twice. **It plays at 2× (a "2×" tag shows, no sound).** Press **K**. **It pauses.** Press **J**. **It plays backwards.** Press **K**.
22. Drag the position slider. **The picture follows your drag.** Click the picture, then use the arrow keys. **They step frames again (while the slider has focus, the arrows move the slider).**
23. Click `d-4k30.mp4` and press Space. **4K plays just as smoothly.**
24. Click `e-vfr.mp4` and step through with Right arrow. **The numbers go up by exactly one each time (4000, 4001, 4002…), even though its frames have different lengths.**
25. Click `g-tone.wav`. **A waveform with a playhead line.** Press Space. **You hear the tone and the line moves.**
26. Click `i-still.png`. **The picture shows (number 9999), and Play is greyed out.**

## Your own footage

Use copies, or originals: the app only reads them. Watch for anything that looks or sounds wrong.

27. Import a video from your **phone** (these often have a variable frame rate). **Its details show "(varies)" if so. It plays at the right speed with sound in step, and stepping frame by frame works.**
28. Import a **screen recording** (for example from Xbox Game Bar or OBS). **Same as above.**
29. Import a clip from a **camera** or VEGAS render, ideally 4K. **It plays smoothly.**
30. Import an **MP3** and an **iPhone HEVC .MOV** if you have them. **Both import and play.** If a format isn't supported, **the message names it (for example "This video's format (ProRes) isn't supported yet").**
31. Note any file that didn't import, play smoothly, or look right, with its details from the list.

## Missing and changed files

32. Press **Ctrl+S** and save the project as `PixelPhant 1b\Edit\Test 1b.pphant`. Press **Ctrl+W**.
33. In File Explorer, rename `Footage\a-1080p30.mp4` to `moved clip.mp4`. Reopen the project from Recent projects. **a-1080p30.mp4's row is outlined in the warning colour: "Offline: this file isn't at …". It can't be previewed.**
34. Click **Find file…** and choose `moved clip.mp4`. **"moved clip.mp4 is linked again." The row is back to normal.**
35. Press **Ctrl+S**, then **Ctrl+W**. In File Explorer, rename the whole `PixelPhant 1b` folder to `PixelPhant 1b moved`. Choose **Open a project…** and open `PixelPhant 1b moved\Edit\Test 1b.pphant`. **"Found … files in the project's folder, where they had moved with the project." Every file is ready, and the project shows "Unsaved changes", because it now holds the new paths.**

## Settings and About

36. Open **Settings**. **Under Autosave and cache: "The cache holds … thumbnails and waveforms".** Click **Clear cache**. **"The cache is empty."** Go back to **Project**. **The thumbnails and waveforms come back, and the project still says whatever it said before ("All changes saved" if you'd saved).**
37. Go back to Project. **The preview still shows the clip you left it on (switching screens doesn't reset it).**
38. Open **About**. **Under "This PC": Graphics card: AMD Radeon RX 7900 XTX; your Ryzen 9 5900X with 24 threads; Video decoding: on the graphics card; Video encoding: on the graphics card, including HEVC; and "AMD graphics card found…".**

## Finish

39. Close the app. Run `npm run trial:reset` if you want to delete the trial data. Delete your test folder if you like.
