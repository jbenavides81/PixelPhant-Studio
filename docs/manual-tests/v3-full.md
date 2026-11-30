# Manual test: PixelPhantΩ Studio 3.0, the installed app

About an hour and a half. This walks through everything Phase 3 added, on the **installed** app, from installing to uninstalling: colour, LUTs, scopes, caption tracks, exporting captions and captions from speech. Versions 1.0 and 2.0 have their own full tests ([v1-full.md](v1-full.md) and [v2-full.md](v2-full.md)), and each stop's own manual test goes into more detail.

The test media is generated: coloured frames that show their own frame number, colour bars, a grey ramp, tones, caption files, and sentences spoken by Windows' own text-to-speech. Use headphones or speakers for the speech steps, and the **Media Player** app that comes with Windows to watch exported files.

Each step says what to do, then **what you should see**. If something doesn't match, note the step number and what you saw.

## What you agreed to for this stop

From [the Phase 3 plan](../Plan_Phase3.md) (section 8, stop 3g), approved with "go" on 2026-11-28:

- **The full README.**
- **A manual test covering all of Phase 3:** this one.
- **The installer, built and tested:** the whole suite on the installed app's files, and install, trial mode and uninstall.
- **THIRD-PARTY-NOTICES.md lists everything shipped, the speech model included.**
- **Version 3.0.0** (question 12).
- **Nothing is merged into `main` or pushed** without your say-so.
- **This test runs on the installed app, not in trial mode,** like 1.0's and 2.0's, except the trial mode check in part 9 (my decision).

## Checklist

Tick these off as you go; the step numbers are below.

- [ ] The installer says 3.0.0, and installs with no administrator prompt (steps 1 to 3)
- [ ] About says Version 3.0.0, and the notices list the speech packages and model (step 4)
- [ ] Colour: the numbers, a look, a wheel, Before and after, a whole track, copy and paste (steps 6 to 10)
- [ ] LUTs: importing, on a clip and a track, strength, and a moved LUT found again (steps 11 to 14)
- [ ] Scopes: the colour bars and the red picture, following the colour (steps 15 and 16)
- [ ] Captions: importing, the reading speed mark, the style, typing by keyboard (steps 17 to 20)
- [ ] Captions from speech: the words and times, one clip, Cancel (steps 21 to 24)
- [ ] Saving and reopening keeps everything (step 25)
- [ ] Exporting with captions burned in and as a file, and File > Export captions (steps 26 to 28)
- [ ] Trial mode keeps its own data (step 29)
- [ ] Uninstalling leaves your projects, footage, LUTs and settings alone (steps 30 to 33)

## Setup

Do these first, in a terminal in the `PixelPhant-Studio` folder.

A. If an older PixelPhantΩ Studio is installed (from the 2.0 test, for example), uninstall it first from Windows **Settings > Apps > Installed apps**.

B. Get the speech model, and make the test media and the installer:

```bash
npm run models
```
```bash
npm run fixtures
```
```bash
npm run dist
```

C. In File Explorer, make a folder for this test, for example `Documents\PixelPhant 3.0 test`, with two subfolders, `Footage` and `Looks`. Copy every file from `tests\fixtures\out` into `Footage`, except `manifest.json`. Then move `n-warm.cube` from `Footage` into `Looks`.

D. In `Footage`, note the date modified of `a-1080p30.mp4`, `w-speech.wav` and `v-captions.en.srt`, and in `Looks`, of `n-warm.cube`. You'll check they haven't changed at the end.

## 1. Installing (about 5 minutes)

1. Open the `release` folder and run `PixelPhant-Studio-Setup-3.0.0.exe`. **The file has the PixelPhantΩ mask icon, and is about 155 MB.** Windows may say "Windows protected your PC": click **More info**, then **Run anyway**.
2. **The line at the bottom of each installer page says "PixelPhantΩ Studio 3.0.0, by BC6".** Keep **Only for me**, keep the suggested folder, and install. **No administrator prompt appears.**
3. Let it start the app when it finishes, or open the Start menu and find **PixelPhantΩ Studio**. **The title bar says "PixelPhantΩ Studio", without "(trial)".**

## 2. First look (about 3 minutes)

4. Click **About**. **"Version 3.0.0" and "by BC6".** Open **Third-party notices**. **Besides Electron, React, zod, Mediabunny and Inter, it lists @huggingface/transformers, @huggingface/tokenizers, @huggingface/jinja, onnxruntime-web and onnxruntime-common, and at the end "Whisper base", with OpenAI's MIT licence.**
5. Press **F1**. **Keyboard shortcuts, including Ctrl+Alt+C and Ctrl+Alt+V (copy and paste colour), Ctrl+Shift+K (add a caption), Ctrl+Shift+I (import captions) and Ctrl+Shift+E (export captions). The track menu's line mentions making captions from speech.** Close it. Press **Ctrl+N** and choose **1080p, 30 frames a second**. Press **Ctrl+I** and choose `a-1080p30.mp4`, `k-red.png`, `t-bars.png`, `u-ramp.png` and `w-speech.wav` from your `Footage` folder, and `n-warm.cube` from `Looks`. Press **Ctrl+S** and save the project in your test folder as **Phase 3 Ω test**.

## 3. Colour (about 12 minutes)

6. Drag `a-1080p30.mp4` onto **Video 1** at the start, then `k-red.png` straight after it. Click `a`'s picture clip, put the playhead about one second in, and open the **Clip** tab. Scroll down. **A Colour part: Black and white, Warm, Cool, Faded and Punchy, then Exposure, Contrast, Saturation, Temperature and Tint, then Shadows, Midtones and Highlights, each with a colour wheel.**
7. Drag the word **Exposure** to the right. **The picture gets brighter.** Double-click it: **back to 0.** Type `0` in **Saturation**: **black and white.** Press **Ctrl+Z**: **colour again, in one step.**
8. Click **Faded**: **soft, with lifted blacks, and the numbers below change to match.** Drag the dot in the **Midtones** wheel towards blue, about halfway out. **The picture turns bluer.** Double-click the wheel: **the dot goes back to the middle.**
9. Click the **Before and after** button under the preview. **The left half shows the picture as it was, the right half faded, with a line between them.** Drag the line. **The split follows.** Click the button again to turn it off.
10. Scroll down to **Colour for all of Video 1** and click **Cool**. **Every clip on Video 1 gets bluer, on top of its own colour.** Click that part's **Put back**. Right-click `a` and choose **Copy colour**, click `k-red.png`, and press **Ctrl+Alt+V**. **"Colour pasted." The red picture looks faded too.**

## 4. LUTs (about 10 minutes)

11. Look at **Project media**. **Under the files is a heading, LUTs, with `n-warm.cube` ("3D LUT, 33 × 33 × 33").**
12. Click `k-red.png`'s clip and click **Put back** in its Colour part. Drag `n-warm.cube` from Project media onto the `k-red.png` clip. **An outline goes round the clip while you drag; then "n-warm.cube is on the clip." Put the playhead on it: the red is warmer.** In the Clip tab, drag **Strength** down to about 30: **the look gets weaker.** Double-click it: **100 again.**
13. Press **Ctrl+S**, then **File > Close project**. In File Explorer, rename `Looks\n-warm.cube` to `renamed look.cube`. Open **Phase 3 Ω test** from **Recent projects**. **`n-warm.cube` shows as offline, with Find file, and the red clip is plain red.** Click **Find file…** and choose `renamed look.cube`. **"renamed look.cube is linked again." The red is warmer again.**
14. Drag `renamed look.cube` onto **Video 1** to the right of the clips, where there's nothing. **"renamed look.cube is on all of Video 1." Both clips are warmer.** Press **Ctrl+Z**: **the track's LUT goes, in one step.**

## 5. Scopes (about 5 minutes)

15. Drag `u-ramp.png` and then `t-bars.png` onto **Video 1** after the red picture. Put the playhead on the grey ramp, and open the **Scopes** tab. **The waveform is one straight line from the bottom left to the top right; the vectorscope only a small dot in the middle; the histogram an even band right across.** Put the playhead on the colour bars. **The waveform is seven flat steps; the vectorscope has six bright dots, each in its own square, and one in the middle.**
16. Put the playhead on the red picture. **The vectorscope's dot sits between the middle and the Red square (warmed by the LUT).** Open the **Clip** tab, click the red clip and click **Black and white**, then open **Scopes** again. **The dot is in the middle now.** Press **Ctrl+Z**. Press **Space** to play across the clips: **the scopes move with the picture, and it plays smoothly.** Press **K**.

## 6. Caption tracks (about 12 minutes)

17. Press **Home**. Choose **File > Import captions** (**Ctrl+Shift+I**) and pick `v-captions.en.srt` from `Footage`. **"5 captions", and where they start.** Leave **The start of the timeline** and click **Import**. **A caption track, v-captions.en, appears below the sound tracks, with five captions.** The message's **Details** says one was shortened, and a colour and a position code were left out.
18. Put the playhead about 1 second in. **The preview shows "PixelPhantΩ Studio 🎬" with "caption test" in slanted letters below it, white on a dark box at the bottom.** The fourth caption, "This one is on screen far too briefly to read", **has a small warning mark;** click it, and **the Clip tab says it may be hard to read.**
19. Right-click **v-captions.en**'s track name and choose **Caption style and language…**. **Language says English** (from the file's name). Click **Top**, and set **Size** to `72`. **The captions move to the top, bigger.** Click **Bottom** again.
20. Using only the keyboard: click an empty part of the timeline, press **End** and then **Left arrow** a few times, and press **Ctrl+Shift+K**. **A new caption, and its text box is ready to type.** Type `Typed by hand` and press **Enter**. **It shows in the preview.** Press **Ctrl+Z** until it's gone.

## 7. Captions from speech (about 10 minutes)

21. Right-click **Sound 1**'s name and choose **Add a sound track**. Drag `w-speech.wav` onto the start of **Sound 2**, and play a few seconds: **a man's voice says "The morning light came slowly over the hills behind the old farm."** (Sound 1 has `a`'s own sound; only the speech clip is listened to.)
22. Right-click the `w-speech.wav` clip and choose **Make captions from this clip's speech…**. **The window says it all happens on this PC, with "Only this clip, w-speech.wav" chosen, and Spoken in: Find it by itself.** Click **Start**. **A strip above the timeline's toolbar: "Making captions from speech", then "Listening: 0:00 of 0:34", counting up, with Cancel.** While it works, press **Space**: **the preview plays.** Press **K**.
23. **In about 10 seconds: "Made 8 captions from speech, in English, on a new caption track, From speech."** Click the first caption on **From speech**. **"The morning light came slowly over the hills behind the old farm." on two lines, from 00:00:01:00 to 00:00:04:10, give or take a frame.** Play the first sentences: **each caption comes and goes with its sentence.**
24. Open **Make captions from speech** again from the clip's menu, click **Start**, and as soon as it says **Listening**, click **Cancel**. **The strip goes at once: "Stopped making captions from speech. Nothing was added." Still two caption tracks.**

## 8. Saving and exporting (about 15 minutes)

25. Press **Ctrl+S**. Close the app with the **X**, start it again from the Start menu, and open **Phase 3 Ω test** from **Recent projects**. **Every clip's colour, the LUT, the caption tracks with their styles and languages, and the From speech captions are as you left them.**
26. Press **Ctrl+E**. **Below "Size and frame rate", a Captions part: Caption track v-captions.en (English), Burned into the picture not ticked, and As a separate file, Phase 3 Ω test.srt, ticked.** Choose **From speech (English)** in the list, tick **Burned into the picture**, and click **Export**. **"Exported Phase 3 Ω test.mp4 and its captions, Phase 3 Ω test.srt."** Click **Show in folder**: **both files, side by side, and no `.partial` file.**
27. Play `Phase 3 Ω test.mp4` in Media Player. **The colours are as in the preview (faded `a`, the warm red, the ramp and bars), and the From speech captions are in the picture, at the bottom, as the sentences are said.** Open `Phase 3 Ω test.srt` in Notepad: **eight numbered captions, starting `00:00:01,000 --> 00:00:04,3…`, with the sentences' words.** Close Notepad without saving.
28. Press **Ctrl+Shift+E** (**File > Export captions**). Choose **v-captions.en (English)** and **WebVTT (.vtt)**, click **Export…**, and save it in your test folder: **Windows' Save dialog suggests `Phase 3 Ω test.en.vtt`. "Exported Phase 3 Ω test.en.vtt."** Open it in Notepad: **it starts with `WEBVTT`, and "PixelPhantΩ Studio 🎬" reads correctly.**

## 9. Trial mode (about 3 minutes)

29. Close the app. In the terminal, run `npm run trial`. **The title bar says "PixelPhantΩ Studio (trial)", and the recent list doesn't have your project: trial mode keeps its own data.** Close it, and run `npm run trial:reset`.

## 10. Uninstalling (about 5 minutes)

30. Open Windows **Settings > Apps > Installed apps**. **PixelPhantΩ Studio is there, version 3.0.0, by BC6.** Choose **Uninstall** and confirm.
31. **The app is gone from the Start menu and the desktop. `%LOCALAPPDATA%\Programs\PixelPhant Studio` is gone, the speech model with it.**
32. **Your test folder is untouched: the project, the video, the two caption files and the footage are all there.** **`a-1080p30.mp4`, `w-speech.wav` and `v-captions.en.srt` in `Footage`, and `renamed look.cube` in `Looks`, have the same date modified as in step D** (the LUT was renamed, but never changed).
33. Paste `%APPDATA%\PixelPhant Studio` into File Explorer's address bar. **The folder is still there, with `settings.json`: uninstalling keeps your settings.** Delete that folder, and your test folder.

Note anything that didn't match, with the step number. When you're happy, reply "commit 3g".
