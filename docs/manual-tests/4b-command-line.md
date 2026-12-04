# Manual test: stop 4b, rendering from the command line

About 20 minutes. You'll make a small project in trial mode, then render it from a Command Prompt with the packaged app's `pixelphant.cmd`, compare it with an export from the window, and try the messages for things that go wrong.

Each step says what to do, then **what you should see**. If something doesn't match, note the step number and what you saw.

## What you agreed to for this stop

From [the Phase 4 plan](../Plan_Phase4.md) (section 4, and section 11, question 5), approved with "go" on 2026-11-30:

- **`pixelphant --render "My film.pphant" --out "My film.mp4"`** renders a project to a video file without showing the window, with the same export code as **File > Export**, so the file is the same.
- **Choices match the Export dialog:** `--preset` (`project`, `1080p30`, `1080p60`, `4k30`), `--kind` (`mp4`, `webm-vp9`, `webm-av1`), `--captions`, `--caption-file`, `--replace` (otherwise it never replaces a file). **`--help`** lists them.
- **Plain output:** progress every few seconds, then what was made, or a plain message. **Exit codes:** 0 when it worked, another number when it didn't.
- **The same rules as the window:** no network requests, your files only ever read, the video written as `.partial` until it's finished.
- **Rendering only:** no captions from speech, and no editing, from the command line.

My decisions, within the plan:

- **`--caption-file` names its caption track too** (`--caption-file "English"`), as `--captions` does: the plan's list didn't say which track the file comes from.
- **`4k30-hevc` is a preset too,** where the PC can make HEVC, as in the Export dialog.
- **A launcher, `pixelphant.cmd`, sits next to the program** (as ScribeForge's `scribeforge.cmd`), so the command is short and the exit code comes back to the Command Prompt. The installer doesn't change your PATH.
- **Exit codes:** 0 made; 1 the words couldn't be followed; 2 a problem with a file (the project, its media, or where the video goes); 3 the video couldn't be made.
- **Caption tracks are named as on the timeline,** in any letter case.
- **It can run while the app is open,** with its own throwaway data folder, so it never touches the app's settings, cache or recent projects.
- **Moved media is found** by its path relative to the project, as the app does; anything still missing is named, and nothing is rendered.

## Checklist

Tick these off as you go; the step numbers are below.

- [ ] `--help` and `--version` (step 4)
- [ ] A render, with progress, and the video and caption file it makes (steps 5 and 6)
- [ ] The same as the window's export (step 7)
- [ ] Never replacing without `--replace` (step 8)
- [ ] Plain messages and exit codes when something's wrong (steps 9 and 10)
- [ ] Ctrl+C (step 11)

## Setup

In a terminal in the `PixelPhant-Studio` folder:

```bash
npm run fixtures
```
```bash
npm run pack
```
```bash
npm run trial:reset
```
```bash
npm run trial
```

`npm run pack` builds the app as installed, in `release\win-unpacked`, with `pixelphant.cmd` next to `PixelPhant Studio.exe`.

1. Make a folder on your Desktop called `Render test`.
2. In the app, press **Ctrl+N** and choose **1080p, 30 frames a second**. Press **Ctrl+I**, choose `a-1080p30.mp4` from `tests\fixtures\out`, and drag it onto the start of **Video 1**. Press **Ctrl+Shift+I**, choose `v-captions.en.srt`, and import it from the start. Press **Ctrl+S** and save the project in `Render test` as `Film`.
3. Press **Ctrl+E**, tick **Burned into the picture**, click **Change…** and name it `From the window.mp4` in `Render test`, then **Export**. Leave the app open.

## 1. Rendering (about 8 minutes)

4. Open a **Command Prompt** (Windows key, type `cmd`, Enter) and go to the `release\win-unpacked` folder in `PixelPhant-Studio`, for example:
   ```
   cd "%USERPROFILE%\source\repos\PixelPhant-Studio\release\win-unpacked"
   ```
   Type `pixelphant --help`. **The help: how to use it, each choice, and the exit codes. No window opens.** Type `pixelphant --version`: **"PixelPhant Studio 3.2.0".**
5. Type:
   ```
   pixelphant --render "%USERPROFILE%\Desktop\Render test\Film.pphant" --out "%USERPROFILE%\Desktop\Render test\From the command line.mp4" --captions "v-captions.en" --caption-file "v-captions.en"
   ```
   **"Rendering Film.pphant to …", then "Same as the project (1920 × 1080, 30 frames a second), MP4: H.264 video and AAC sound, on the graphics card.", lines of progress, then "Made … (about 2 MB) in …" and "And its captions, …\From the command line.srt." No window appears, and the app you left open carries on as it was.** Type `echo %ERRORLEVEL%`: **0.**
6. In `Render test`: **`From the command line.mp4` and `From the command line.srt`, and no `.partial` file.**
7. Play `From the window.mp4` and `From the command line.mp4` side by side in Media Player. **They're the same: the same frames and numbers, the same captions burned in, the same sound.** Open both `.srt` files in Notepad: **the same captions and times.**

## 2. When something's wrong (about 8 minutes)

8. Run the command from step 5 again. **"From the command line.mp4 and From the command line.srt are already there. Add --replace to replace them, or choose another name with --out." `echo %ERRORLEVEL%` gives 2, and the files' date modified hasn't changed.** Add `--replace` at the end and run it again: **it's made again, and the files' times change.**
9. Try each of these, and check `echo %ERRORLEVEL%` after each:
   - `pixelphant --render "%USERPROFILE%\Desktop\Render test\Nothing.pphant"`: **"This project isn't there any more: …", 2.**
   - `pixelphant --render "%USERPROFILE%\Desktop\Render test\Film.pphant" --kind mov`: **"--kind must be one of: mp4, webm-vp9, webm-av1." and "Type --help for the choices.", 1.**
   - `pixelphant --render "%USERPROFILE%\Desktop\Render test\Film.pphant" --captions "French"`: **"--captions: there's no caption track called "French" with captions. The project's caption tracks are: "v-captions.en".", 1.**
   - `pixelphant --render "%USERPROFILE%\Desktop\Render test\Film.pphant" --kind webm-vp9`: **made as `Film.webm` next to the project, on the processor (on this PC), 0.**
10. Copy `a-1080p30.mp4` from `tests\fixtures\out` into `Render test`. In the app, open `Film`, press **Ctrl+I** and import that copy, drag it onto **Video 1** after the first clip, and save. Then delete the copy from `Render test`, and render `Film.pphant` again (with `--replace`). **"A file the project uses isn't there", naming `…\Render test\a-1080p30.mp4`, and how to fix it in the app; 2; nothing new in the folder.**

## 3. Ctrl+C (about 2 minutes)

11. Render with `--preset 4k30 --replace` (it takes longer), and press **Ctrl+C** while the progress lines are coming. **It stops.** If the Command Prompt asks "Terminate batch job (Y/N)?", answer **Y**. Look in `Render test`. **Note whether a `From the command line.mp4.partial` file is left** (the plan wants none; this is the one thing not checked by the tests). Delete it if it's there.

Close the app, run `npm run trial:reset`, and delete the `Render test` folder.

Note anything that didn't match, with the step number. When you're happy, reply "commit 4b".
