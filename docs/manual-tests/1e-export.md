# Manual test: stop 1e, export

About 30 minutes. Everything runs in **trial mode**, so your real settings are never touched. You need a video player to watch the exported files: the **Media Player** app that comes with Windows is fine. Use headphones or speakers for the sound steps.

Each step says what to do, then **what you should see**. If something doesn't match, note the step number and what you saw.

## Setup

Do these first, in a terminal in the `PixelPhant-Studio` folder.

A. Start from clean trial data, then start trial mode:
```bash
npm run trial:reset
```
```bash
npm run trial
```
B. Make a folder for this test somewhere easy to find, for example `Videos\PixelPhant export test`.
C. Press **Ctrl+N** and create a **1080p, 30 frames a second** project. Press **Ctrl+I** and import `a-1080p30.mp4`, `c-1080p2997.mp4` and `d-4k30.mp4` from `tests\fixtures\out`.
D. Drag `a-1080p30.mp4` onto the timeline, about a second after the start, so there's a short gap first. Drag `c-1080p2997.mp4` straight after it, then `d-4k30.mp4` after that.
E. Press **Ctrl+S** and save the project in your test folder as **Summer trip Ω & co (final)**.

## Exporting

1. Press **Ctrl+E**. **The Export the video dialog opens. "Same as the project (1920 × 1080, 30 frames a second)" is chosen. Save as shows your test folder and `Summer trip Ω & co (final).mp4`. Below that it says how many frames and how long, and "Made on the graphics card."**
2. Press **Cancel**. Click the **Export…** button at the top of the editor. **The same dialog opens.**
3. Press **Export**. **A progress bar fills, with "Exporting: frame … of …". After a moment it shows the time left, for example "About 10 seconds left".**
4. When it's done: **"Exported Summer trip Ω & co (final).mp4", with its size, how long it took, and "on the graphics card".**
5. Press **Show in folder**. **File Explorer opens on your test folder with the new file selected. There's no `.partial` file.** Close File Explorer and press **Close**.
6. Open the new file in Media Player. **About a second of black, then the coloured test video with its moving white square, the 29.97 one, then the 4K one, all full size. The sound (a steady tone) starts exactly when the picture does, and changes pitch at each cut.**

## Matches the preview

7. In PixelPhantΩ Studio, put the playhead somewhere in the middle of the second clip and look at the number in the black and white blocks at the top of the preview (or just the picture). In Media Player, go to the same time. **It's the same picture.**
8. Give the first clip a fade-in on its picture and sound (click it, move the playhead a second in, press **Alt+Shift+[**), and its sound a fade-out on its own (click the sound clip, put the playhead 2 seconds before its end, press **Shift+]**). Lower the sound track's fader in the **Mixer** tab a little. Export again (**Ctrl+E**, **Export**). **It asks whether to replace the file that's there. Choose Replace.**
9. Watch the new file. **The picture fades in from black with its sound; the sound fades out on its own while the picture stays; everything is a little quieter. Just as in the preview.**

## Presets

10. Press **Ctrl+E** and choose **1080p, 60 frames a second**. Press **Change…**, name it `Sixty`, and save. **Save as now ends in `Sixty.mp4`.** Export. **It plays the same as before, at the same speed.** In File Explorer, right-click the file, **Properties**, **Details**: **Frame rate 60 frames/second, 1920 × 1080.**
11. Export again with **4K, 30 frames a second** as `Four K`. **Its details say 3840 × 2160. It's a bigger file.**
12. If the list has **4K, 30 frames a second, HEVC (smaller files)**, export with it as `Four K HEVC`. **The file is smaller than step 11's and plays the same.** (If Media Player can't play HEVC, Windows may need the free "HEVC Video Extensions"; that's a Windows limit, not the export's.)

## Cancel and safety

13. Press **Ctrl+E**, choose **4K, 30 frames a second**, and Export. While it's running, press **Cancel the export**. **The dialog goes back to its first page and says "The export was cancelled. Nothing was saved." In File Explorer, there's no new file and no `.partial` file.**
14. Export again and press **Escape** while it runs. **The same: cancelled, nothing left.**
15. Press **Change…** and pick `Sixty.mp4` from step 10. **Windows asks whether to replace it. Choose No.** **Nothing changes.** Pick it again and choose Yes, then Cancel the PixelPhantΩ dialog. **`Sixty.mp4` is still there and still plays.**
16. Press **Change…**, go to `tests\fixtures\out` and pick `a-1080p30.mp4` (the project uses it), answering Yes if Windows asks. Press **Export**. **A message says the project uses that file, so it can't be replaced. Nothing is exported.** (Your test media is untouched: step 6's file still matches it.) Press Cancel.
17. Start a 4K export and, while it runs, close the PixelPhantΩ Studio window. **It asks: "A video is still being exported." Choose Keep exporting: it carries on.** Close again and choose **Stop the export and close**. **The app closes. In File Explorer, there's no `.partial` file.**

## Missing files

18. In File Explorer, rename `tests\fixtures\out\c-1080p2997.mp4` to `c-moved.mp4` (it's only a test file: you'll rename it back at step 19). Start trial mode again (`npm run trial`) and open the project from Start. **Project media shows `c-1080p2997.mp4` as offline.** Press **Ctrl+E**. **The dialog lists `c-1080p2997.mp4` as a file it can't read now, and Export can't be pressed.**
19. Rename the file back and press **Find file** in Project media to link it again. Press **Ctrl+E**. **The list is gone and Export works.**

## Finish

20. **F1** shows **Ctrl+E, Export the video**.
21. Close the app. Run `npm run trial:reset` to clear the trial data, and delete your test folder.

Note anything that didn't match, with the step number. When you're happy, reply "commit 1e".
