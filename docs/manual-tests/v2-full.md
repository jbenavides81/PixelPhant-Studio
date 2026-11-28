# Manual test: PixelPhantΩ Studio 2.0, the installed app

About an hour and a half. This walks through everything Phase 2 added, on the **installed** app, from installing to uninstalling: tracks, picture layers, position and crop, envelopes, crossfades and transitions, titles, speed, preview copies and WebM exports. Version 1.0's own features are in [v1-full.md](v1-full.md), and each stop's own manual test goes into more detail.

The test media is generated: coloured frames that show their own frame number, tones and beeps. Use headphones or speakers for the sound steps, and the **Media Player** app that comes with Windows to watch exported files.

Each step says what to do, then **what you should see**. If something doesn't match, note the step number and what you saw.

## What you agreed to for this stop

From [the Phase 2 plan](../Plan_Phase2.md) (section 5, stop 2i), approved with "go" on 2026-11-24:

- **The full README** (section 5).
- **A manual test covering all of Phase 2:** this one (section 5).
- **The installer, built and tested:** the whole suite on the installed app's files, and install, trial mode and uninstall (section 5).
- **THIRD-PARTY-NOTICES.md lists everything shipped** (section 5).
- **Version 2.0.0** (question 10).
- **Nothing is merged into `main` or pushed** without your say-so (question 11).
- **This test runs on the installed app, not in trial mode,** like 1.0's, except the trial mode check in part 11 (my decision).

## Checklist

Tick these off as you go; the step numbers are below.

- [ ] The installer says 2.0.0, and installs with no administrator prompt (steps 1 to 3)
- [ ] About says Version 2.0.0, and the notices list everything (step 4)
- [ ] Ten tracks: adding, naming, moving clips between them, Hide, Lock, Mute, Solo and Pan (steps 7 to 11)
- [ ] Picture layers: size, position, crop, opacity and blend mode, in the Clip tab and the preview (steps 12 to 14)
- [ ] Position and crop: moving, resizing, Crop, Zoom to the crop (steps 15 and 16)
- [ ] Envelopes: volume, pan and opacity, with a curve (steps 17 to 20)
- [ ] Crossfades: Ctrl-drag, Ctrl+T, the Transitions tab and the crossfade menu (steps 21 to 24)
- [ ] Titles: typing, the look, the Titles tab and safe areas (steps 25 to 28)
- [ ] Speed: slower, faster, keeping the pitch, the beeps in sync (steps 29 to 31)
- [ ] Preview copies for 4K, and the preview quality (steps 32 to 34)
- [ ] Saving and reopening keeps everything (step 35)
- [ ] MP4, VP9 and AV1 exports look and sound like the preview (steps 36 to 39)
- [ ] Trial mode keeps its own data (step 40)
- [ ] Uninstalling leaves your projects, footage and settings alone (steps 41 to 44)

## Setup

Do these first, in a terminal in the `PixelPhant-Studio` folder.

A. If an older PixelPhantΩ Studio is installed (from the 1.0 test, for example), uninstall it first from Windows **Settings > Apps > Installed apps**.
B. Make the test media and the installer:
```bash
npm run fixtures
```
```bash
npm run dist
```
C. In File Explorer, make a folder for this test, for example `Documents\PixelPhant 2.0 test`, with a subfolder `Footage`. Copy every file from `tests\fixtures\out` into `Footage`, except `manifest.json`.
D. In `Footage`, note the date modified of `a-1080p30.mp4`, `d-4k30.mp4` and `g-tone.wav`. You'll check they haven't changed at the end.

## 1. Installing (about 5 minutes)

1. Open the `release` folder and run `PixelPhant-Studio-Setup-2.0.0.exe`. **The file has the PixelPhantΩ mask icon.** Windows may say "Windows protected your PC": click **More info**, then **Run anyway**.
2. **The line at the bottom of each installer page says "PixelPhantΩ Studio 2.0.0, by BC6".** Keep **Only for me**, keep the suggested folder, and install. **No administrator prompt appears.**
3. Let it start the app when it finishes, or open the Start menu and find **PixelPhantΩ Studio**. **It has the mask icon in the Start menu, on the desktop and on the taskbar. The title bar says "PixelPhantΩ Studio", without "(trial)".**

## 2. First look (about 3 minutes)

4. Click **About**. **"Version 2.0.0", "by BC6", and under This PC, your graphics card and what it decodes and encodes.** Open **Third-party notices**. **It lists Electron, React, zod, Mediabunny (MPL-2.0) and the Inter font, with their licences.**
5. Press **F1**. **Keyboard shortcuts, including Ctrl+T (add a crossfade), Ctrl+Shift+T (add a title), Ctrl+Shift+C (Position and crop) and E (the envelope choice).** Close it.
6. Press **Ctrl+N** and choose **1080p, 30 frames a second**. Press **Ctrl+I** and choose every file in your `Footage` folder except `x-truncated.mp4`, `y-not-video.mp4` and `z-empty.mp4`. **They appear in Project media. Under `d-4k30.mp4`, "Making a preview copy…", then "Preview copy ready".** Press **Ctrl+S** and save the project in your test folder as **Phase 2 Ω test**.

## 3. Tracks (about 8 minutes)

7. Drag `a-1080p30.mp4` onto **Video 1**, at the start. **Its sound comes too, on Sound 1.** Click **Add track** and choose **Add a video track**. **Video 2 appears above Video 1.** Double-click **Video 2**, type **Overlay**, and press **Enter**.
8. Drag `i-still.png` onto **Overlay**, at the start. Click the timeline at about 0:01. **The preview shows the still picture, covering `a`.** Click the eye on **Overlay**'s name. **The preview shows `a`.** Click it again.
9. Click `a`'s picture and press **Alt+Down arrow**. **A message says it can't move down a track** (Video 1 is the lowest).
10. Click the padlock on **Video 1** and try to drag `a`. **"Video 1 is locked. Unlock it to change its clips."** Unlock it.
11. Add a sound track. Drag `g-tone.wav` onto **Sound 2** at the start. Open the **Mixer** tab. **A strip for each sound track and the Master.** Drag **Sound 2**'s **Pan** all the way left and play. **The tone is only on the left.** Double-click the pan. **"Centre".** Click **Solo** on Sound 1 and play. **Only `a`'s sound.** Click it again.

## 4. Picture layers, and Position and crop (about 10 minutes)

12. Click the still picture's clip and open the **Clip** tab. Type **50** in **Size** and press **Tab**. **The picture shrinks to half, in the middle, with `a` around it.** Press on the words **Middle, from the left** and drag. **The pointer hides, and the picture moves with it.** Double-click **Middle, from the left**. **960, the middle again.**
13. In the preview, drag the picture's outline. **It snaps to the middle and edges (Shift stops it).** Drag a corner. **It grows, keeping its shape.** Press **Ctrl+Z**. **One step undoes the drag.**
14. Right-click **Overlay**'s name and choose **Opacity and blend mode…**. Choose **Screen**. **The picture blends lighter with `a`.** Put it back to **Normal**.
15. Press **Ctrl+Shift+C**. **The preview turns into Position and crop: the frame, the still picture on it with handles, and the area around it dimmed.** Drag the right edge's handle inwards. **That side is cropped.** Click **Put back**.
16. Click **Crop**. With **Keep the frame's shape** ticked, drag a corner inwards. **The kept part stays the frame's shape; the rest goes dim.** Click **Zoom to the crop**, then **Done**. **The preview shows the zoomed-in part, filling the frame.** Press **Ctrl+Z** until the still is at Size 50 again, uncropped.

## 5. Envelopes (about 8 minutes)

17. Above the timeline, choose **Volume** in the envelope choice. **The choice gets a coloured border, and sound clips show a dashed line.** Double-click `g-tone.wav`'s clip near its start, and again near its middle. **Two points; the line becomes solid.** Drag the middle point down. **"Volume −12.0 dB" or similar while you drag.** Play it. **It gets quieter towards the point.**
18. Right-click the line between the two points and choose **Smooth**. **The line bends.** Click the first point and press **C** a few times. **Fast, Slow, Hold, then Straight; a message names each.**
19. Press **E**. **Pan.** Add a point near the start of the tone and one near its end, drag the first to the top and the second to the bottom. Play with headphones. **The tone moves from the left ear to the right.**
20. Press **E** again. **Opacity.** Double-click the still's clip at its start and about a second in, and drag the first point to the bottom. Play from the start. **The still fades in over `a`.** Choose **No envelopes**. **A small envelope mark on each clip with an envelope.**

## 6. Crossfades and transitions (about 10 minutes)

21. Drag `b-1080p60.mp4` onto **Video 1** straight after `a`. Drag `b`'s picture left over the end of `a`. **A note: Hold Ctrl to overlap the clips and make a crossfade.** Let go. **It doesn't cover `a`.**
22. Hold **Ctrl** and drag it left by about a second. **The clips overlap, with a box with a cross over the overlap, on the picture and the sound.** Play across it. **`a` dissolves into `b`, picture and sound, with no jump.**
23. Right-click the crossfade. **Transition, Length and Remove the crossfade.** Choose **Wipe**, then right-click again and choose **Right**. Play across it. **A straight edge moves right, uncovering `b`.**
24. Press **Ctrl+Z** until there's no crossfade. Open the **Transitions** tab. **Dissolve, Dip to black, Dip to white, Wipe and Push.** Drag **Dip to black** onto the cut between `a` and `b`. Play across it. **`a` goes to black, then `b` comes up.** Press **Ctrl+Z**, put the playhead near the cut between `a` and `b`, and press **Ctrl+T**. **A one-second Dissolve there; a message says so.**

## 7. Titles (about 8 minutes)

25. Put the playhead about one second in and press **Ctrl+Shift+T**. **A title clip, "Title", on a new video track above everything. The Clip tab opens on it, ready to type.** Type `Zoë Ωmega — café 🍎`. **The preview shows it, with the Ω, the accents and the apple drawn properly.**
26. Choose **Inter Display** and **Bold**, set **Size** to `120`, and tick **A line around the letters** and **A box behind the text**. **Each changes the preview.** Drag the title in the preview. **It moves and snaps.**
27. Open the **Titles** tab and drag **Lower third** onto the title's track, after the first title. **"Name" with "What they do" below it, on a box, near the bottom left.** Put the playhead after everything and click **Add at playhead** for **Credits**. Play it. **The lines roll up the screen.**
28. Click the **safe areas** button under the preview. **Two dashed guides.** Click it again. **They go.**

## 8. Speed (about 6 minutes)

29. Put `n-beeps.mp4` onto **Video 1** after everything else there. Click its picture clip and open the **Clip** tab. Under **Speed**, type `50` and press **Tab**. **The clip and its sound get twice as long, and both show "50%".**
30. Play it. **The numbers count up half as fast. Each beep comes as the number reaches a whole second (6000, 6030, 6060…), now every two seconds, at the same pitch as before.** Untick **Keep the sound's pitch** and play it. **The beeps are lower.** Tick it again.
31. Type `200` into Speed and play it. **Beeps twice a second, still in step with the numbers.** Press **Ctrl+Z** once (back to 50%).

## 9. Preview copies and quality (about 5 minutes)

32. Drag `d-4k30.mp4` onto **Video 1** after everything else there. Drag along the scrub bar over it, back and forth, quickly. **The picture keeps up.** Step through it with the **arrow keys**. **The frame numbers go up one at a time.**
33. Next to the timecode, choose **Half**, then **Quarter**. **The picture gets softer each time.** Choose **Full**.
34. Click `a-1080p30.mp4` in Project media. **It has a Make preview copy button** (1080p footage doesn't get one by itself).

## 10. Saving and exporting (about 15 minutes)

35. Press **Ctrl+S**. Close the app with the **X**, start it again from the Start menu, and open **Phase 2 Ω test** from **Recent projects**. **Every track, layer, envelope, crossfade, title and speed is as you left it.**
36. Press **Ctrl+E**. **Export the video: Kind of file with MP4 chosen, "Same as the project", your test folder and `Phase 2 Ω test.mp4`.** Press **Export**. **A progress bar and the time left.** When it's done, play the file. **It looks and sounds like the preview: the layers, the envelopes, the transitions, the titles and the slow and fast beeps. `d` is sharp: the export uses your 4K file, not the preview copy.**
37. Press **Ctrl+E** again and choose **WebM with VP9**. **The name changes to `Phase 2 Ω test.webm`, and there's no HEVC preset.** Export it. **It says it's made on the processor (or the graphics card, if yours offers VP9).** Play it in a web browser (drag the file onto Edge or Chrome) and in Media Player. **The same as the MP4.**
38. Export again with **WebM with AV1**, named `Phase 2 Ω test AV1.webm`. **It takes a little longer.** Play it. **The same as the others.** In File Explorer, **the AV1 file is smaller than the VP9 one.**
39. Start one more export, and press **Cancel the export** while it runs. **"The export was cancelled. Nothing was saved." No `.partial` file in the folder.**

## 11. Trial mode (about 3 minutes)

40. Close the app. In the terminal, run `npm run trial`. **The title bar says "PixelPhantΩ Studio (trial)", and the recent list doesn't have your project: trial mode keeps its own data.** Close it, and run `npm run trial:reset`.

## 12. Uninstalling (about 5 minutes)

41. Open Windows **Settings > Apps > Installed apps**. **PixelPhantΩ Studio is there, version 2.0.0, by BC6.** Choose **Uninstall** and confirm.
42. **The app is gone from the Start menu and the desktop. `%LOCALAPPDATA%\Programs\PixelPhant Studio` is gone.**
43. **Your test folder is untouched: the project, the three exported videos and the footage are all there, with no preview copies next to the footage.** In `Footage`, **`a-1080p30.mp4`, `d-4k30.mp4` and `g-tone.wav` have the same date modified as in step D.**
44. Paste `%APPDATA%\PixelPhant Studio` into File Explorer's address bar. **The folder is still there, with `settings.json`: uninstalling keeps your settings.** Delete that folder, and your test folder.

Note anything that didn't match, with the step number. When you're happy, reply "commit 2i".
