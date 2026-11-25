# Manual test: PixelPhantΩ Studio 1.0, the installed app

About an hour. This walks through everything in version 1.0 on the **installed** app, from installing to uninstalling. The test media is generated: coloured frames that show their own frame number, and tones. Use headphones or speakers for the sound steps, and the **Media Player** app that comes with Windows to watch exported files.

Each step says what to do, then **what you should see**. If something doesn't match, note the step number and what you saw.

## Setup

Do these first, in a terminal in the `PixelPhant-Studio` folder.

A. Make the test media and the installer:
```bash
npm run fixtures
```
```bash
npm run dist
```
B. In File Explorer, make a folder for this test, for example `Documents\PixelPhant 1.0 test`, with a subfolder `Footage`. Copy every file from `tests\fixtures\out` into `Footage`, except `manifest.json`.
C. In `Footage`, note the date modified of `a-1080p30.mp4` and `g-tone.wav`. You'll check they haven't changed at the end.

## 1. Installing (about 5 minutes)

1. Open the `release` folder and run `PixelPhant-Studio-Setup-1.0.0.exe`. **The file has the PixelPhantΩ mask icon.** Windows may say "Windows protected your PC": click **More info**, then **Run anyway**.
2. **The installer's window has the mask icon at the top right, and the line at the bottom of each page says "PixelPhantΩ Studio 1.0.0, by BC6".** Keep **Only for me**, keep the suggested folder, and install. **No administrator prompt appears.**
3. Let it start the app when it finishes, or open the Start menu and find **PixelPhantΩ Studio**. **It has the mask icon in the Start menu, on the desktop and on the taskbar, also at small sizes.**

## 2. First look (about 5 minutes)

4. **The Start screen, in the Megalopolis theme (teal and cyan on black). The title bar says "PixelPhantΩ Studio", without "(trial)".**
5. Click **About**. **The mask logo, "PixelPhantΩ Studio", "Version 1.0.0", "by BC6", and under This PC, your graphics card and whether video is decoded and encoded on it.** Open **Third-party notices**. **It lists Electron, React, zod, Mediabunny (MPL-2.0) and the Inter font, with their licences.**
6. Open **Settings** and click each theme in turn. **The whole window changes at once each time, and text is easy to read in every theme.** Try the three text sizes. **Everything grows and shrinks, and nothing overlaps.** Go back to **Megalopolis** and the middle size.
7. Press **F1**. **Keyboard shortcuts, in groups, including Ctrl+E Export the video and Ctrl+Shift+S Save as.** Close it.

## 3. A project and its media (about 10 minutes)

8. Press **Ctrl+N** and choose **1080p, 30 frames a second**. **The Project screen opens, called Untitled project.**
9. Press **Ctrl+I** and choose `a-1080p30.mp4`, `c-1080p2997.mp4`, `d-4k30.mp4`, `g-tone.wav` and `i-still.png` from your `Footage` folder. **They appear in Project media with thumbnails (a waveform for the tone), their lengths and sizes. `c` says 29.97 fps, `d` says 3840 × 2160.**
10. Press **Ctrl+I** and choose `x-truncated.mp4`, `y-not-video.mp4` and `z-empty.mp4`. **"3 files were not added." Details gives a plain reason for each. The app keeps working.**
11. Click the **Explorer** tab, go to your `Footage` folder and click `f-1080p30-vp9.webm`. **The preview shows it, marked "Not in the project", with Add to project.** Click **Add to project**. **It joins Project media.**
12. From File Explorer, drag `b-1080p60.mp4` onto Project media. **It's added too.**
13. Click `a-1080p30.mp4` in Project media and press **Space**. **It plays, with the number in the blocks at the top going up.** Press **Space** to pause, then **Right arrow** a few times. **The number goes up by one each time.**
14. Press **Ctrl+S** and save the project in your test folder as **Summer trip Ω & co (final)**. **The header says "All changes saved".**

## 4. The timeline (about 10 minutes)

15. Drag `a-1080p30.mp4` onto the timeline, about a second after the start. **It lands where the outline showed while dragging, with its sound linked underneath on the Sound track.** Drag `c-1080p2997.mp4` straight after it, then `d-4k30.mp4` after that.
16. Drag `i-still.png` onto the timeline after `d`. **It's placed on the Video track only, 5 seconds long.** Drag `b-1080p60.mp4` onto the middle of `c`. **It doesn't cover `c`: it lands at `c`'s nearer edge, and everything after it moves along, on both tracks.**
17. Press **Ctrl+Z**. **`b` is gone, and everything is back where it was.** Press **Ctrl+Y**. **It's back.** Press **Ctrl+Z** again.
18. Drag the right edge of `a` to the left about a second. **It gets shorter, picture and sound together.** Click the timeline in the middle of `c` and press **S**. **`c` is split in two.** Select the second half and press **Shift+Delete**. **It's deleted and the gap closes.**
19. Press **=** a few times. **The timeline zooms in, and the ruler shows frames (like `15f`).** Press **\\**. **The whole timeline fits.**
20. Drag the bar above the timeline up. **The timeline gets taller and the tracks grow.** Close the app with the **X** (choose **Save** if it asks), start it again from the Start menu and open the project from **Recent projects**. **The timeline keeps its height, and your edits are there.**

## 5. Levels, fades, picture and sound apart (about 10 minutes)

21. Open the **Mixer** tab and press **Space** on the timeline. **The meter moves with the sound.** Drag the Sound track's fader down. **It gets quieter.** Put it back with a double-click.
22. Drag the fade handle on the top left corner of `a`'s picture to the right, about a second. **Only the picture fades in from black; its sound doesn't.** Hold **Alt** and do the same on its sound. **Now both fade.**
23. Right-click `a` and choose a fade shape, such as **Linear**. **The fade's curve changes.** Right-click the sound clip under it and choose **Normalize**. **"Normalized…", and its level line moves.**
24. Hold **Alt** and drag the left edge of `c`'s **picture** to the right, about a second (let go of the mouse before Alt). **Only the picture's edge moves. The label says "Sound starts … before the picture": `c`'s sound now comes in before its picture (a J-cut), and a small mark shows where.** Play across it. **You hear `c`'s tone a second before you see `c`.**
25. Click the volume slider under the preview and lower it. **Only what you hear changes; the Mixer's faders don't move.**
26. Press **Ctrl+S**.

## 6. Exporting (about 10 minutes)

27. Press **Ctrl+E**. **Export the video opens with "Same as the project (1920 × 1080, 30 frames a second)", your test folder and `Summer trip Ω & co (final).mp4`, and "Made on the graphics card" (or "on the processor" if your PC has no suitable graphics card).** Press **Export**. **A progress bar, the frame count and the time left.**
28. When it's done, press **Show in folder**. **File Explorer opens with the new file selected, and no `.partial` file.** Play it in Media Player. **A second of black, then `a` fading in, `c`'s sound a second before its picture, then `d` and the still picture. Just as in the preview.**
29. Press **Ctrl+E** again, choose **4K, 30 frames a second**, and Export. While it's running, press **Cancel the export**. **"The export was cancelled. Nothing was saved." No new file and no `.partial` file in the folder.**
30. Export again with **Same as the project**. **It asks whether to replace the file that's there.** Choose **Replace**. **It's replaced.**

## 7. Autosave and recovery (about 5 minutes)

31. In **Settings**, check **Save a recovery copy every** says 1 minute. Go back to the project, delete the still picture from the timeline, and don't save. Wait a little over a minute.
32. Open **Task Manager** (Ctrl+Shift+Esc), find **PixelPhantΩ Studio**, select it, and choose **End task**. Start the app again. **A Recover your work dialog lists Summer trip Ω & co (final), with the time it was saved.** Click **Recover**. **The project opens without the still picture, with Unsaved changes.** Press **Ctrl+S**.

## 8. Missing files (about 5 minutes)

33. Close the app. In File Explorer, rename `Footage\d-4k30.mp4` to `moved clip.mp4`. Start the app and open the project. **`d-4k30.mp4` shows as offline, and its clip is still on the timeline.** Press **Ctrl+E**. **The dialog lists it as a file it can't read now, and Export can't be pressed.** Press **Cancel**.
34. In Project media, choose **Find file** for `d-4k30.mp4` and pick `moved clip.mp4`. **It's online again, and Export works.**

## 9. Trial mode (about 3 minutes)

35. Close the app. In the terminal, run `npm run trial`. **The title bar says "PixelPhantΩ Studio (trial)", the navigation says "Trial mode: separate test data", and the recent list doesn't have your project: trial mode keeps its own data.** Close it, and run `npm run trial:reset`.

## 10. Uninstalling (about 5 minutes)

36. Open Windows **Settings > Apps > Installed apps**. **PixelPhantΩ Studio is there, version 1.0.0, by BC6.** Choose **Uninstall** and confirm.
37. **The app is gone from the Start menu and the desktop. `%LOCALAPPDATA%\Programs\PixelPhant Studio` is gone.**
38. **Your test folder is untouched: the project, the exported videos and the footage are all there.** In `Footage`, **`a-1080p30.mp4` and `g-tone.wav` have the same date modified as in step C.**
39. Paste `%APPDATA%\PixelPhant Studio` into File Explorer's address bar. **The folder is still there, with `settings.json`: uninstalling keeps your settings.** Delete that folder, and your test folder.

Note anything that didn't match, with the step number. When you're happy, reply "commit 1f".
