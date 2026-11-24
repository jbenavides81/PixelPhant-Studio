# Manual test: stop 1d, autosave and recovery

About 20 minutes, mostly waiting for autosave. Everything runs in **trial mode**, so your real settings and recovery copies are never touched.

Each step says what to do, then **what you should see**. If something doesn't match, note the step number and what you saw.

Some steps end the app on purpose, the way a crash would. You do this with Task Manager's **End task**. Don't worry: that's what this stop is for, and only test files are used.

## Setup

Do these first, in a terminal in the `PixelPhant-Studio` folder.

A. Start from clean trial data, then start trial mode:
```bash
npm run trial:reset
```
```bash
npm run trial
```
B. Make a folder to save test projects in, for example `Documents\PixelPhant tests`.

## Autosave doesn't touch your project

1. Press **Ctrl+N** and create a **1080p, 30 frames a second** project. Press **Ctrl+I** and import `a-1080p30.mp4` from `tests\fixtures\out`. Press **Ctrl+S** and save it as `Crash test` in your test folder. **The header says All changes saved.**
2. Open the test folder in File Explorer and leave it open. **There is one file, `Crash test.pphant`.** Note its **Date modified**.
3. In the app, drag `a-1080p30.mp4` onto the start of the **Video** track. **The header says Unsaved changes.**
4. Wait a little over a minute. **Nothing appears to happen in the app. In File Explorer the folder still has only `Crash test.pphant`, with the same Date modified: autosave never writes next to or over your project.**

## A crash, then recovering

5. Open **Task Manager** (Ctrl+Shift+Esc). Find **PixelPhantΩ Studio** under Apps (in trial mode it may show as **Electron**), select it, and choose **End task**. **The app closes at once, without asking about unsaved changes.**
6. Start trial mode again (`npm run trial`). **A Recover your work dialog opens. It says the app didn't close properly, and lists Crash test with "Saved today at" a time about when you did step 4, "2 clips, 1 media file" (the video and its sound), and the project's path.**
7. Click **Recover**. **The Project screen opens with the clip on the timeline, the header says Unsaved changes, and a message says the project file hasn't been changed and to save to keep the recovered work.**
8. Check File Explorer. **`Crash test.pphant` still has its old Date modified.**
9. Press **Ctrl+S**. **The header says All changes saved, and the file's Date modified is now.** Close the app with the window's **X**. **It closes without asking.**
10. Start trial mode again. **No Recover dialog: there's nothing to recover.**

## Deciding later, and discarding

11. Press **Ctrl+N** (any preset), import `g-tone.wav`, and don't save. Wait a little over a minute, then end the app with Task Manager as in step 5.
12. Start trial mode again. **The Recover dialog lists Untitled project, "Never saved as a project file".** Click **Decide later**. **The dialog closes, and the Start screen has a section, Work you can recover, with the same item.**
13. Close the app with the **X**, and start it again. **The Recover dialog is back: deciding later never throws your work away.** Press **Escape**. **Same as Decide later.**
14. On the Start screen, click **Discard** next to Untitled project. **A dialog asks: Discard the recovered work? It says this can't be undone.** Click **Keep it**. **Nothing changes.**
15. Click **Discard** again, then **Discard** in the dialog. **The Work you can recover section disappears.**

## Recovering an untitled project

16. Repeat step 11 (a new project with `g-tone.wav`, wait a minute, End task), and start trial mode again. Click **Recover**. **The project opens, called Untitled project, with Unsaved changes.**
17. Press **Ctrl+S**. **It asks where to save, as for any new project.** Save it as `Recovered` in your test folder. **All changes saved.** Close the app with the **X** and start it again. **No Recover dialog.**

## Asking before throwing changes away

18. Open `Recovered` from the recent list, then change the **Preset** at the top of the Project screen. Press **Ctrl+N**. **A message asks about unsaved changes.** Choose **Keep editing**. **Nothing changes.** Try **Ctrl+O** and the window's **X**: **both ask the same way.**
19. Wait a little over a minute (a recovery copy is written now), then close the window with the **X** and choose **Continue without saving**. Start trial mode again. **No Recover dialog: you chose not to keep those changes, so their copy was removed too.**

## A damaged copy

20. Close the app. In File Explorer, go to `%APPDATA%\PixelPhant Studio Trial` (paste it into the address bar). Make a folder called `Recovery` if there isn't one. In it, make a new text file and rename it to `12345678-aaaa-bbbb-cccc-1234567890ab.recovery` (say Yes to changing the extension). Open it in Notepad, type `hello`, and save.
21. Start trial mode. **The Recover dialog lists A damaged recovery copy, with "This recovery copy is damaged, so it can't be recovered." It has a Discard button but no Recover button. The app works normally behind it.**
22. Click **Discard**, then **Discard** again. **The dialog closes. The file is gone from the Recovery folder.**

## Autosave setting

23. Go to **Settings**. **Under Autosave and cache, "Save a recovery copy every" shows 1 minute, with 2, 5 and 10 minutes as the other choices.**

## Finish

24. Close the app. Delete your test folder if you like. Run `npm run trial:reset` to clear the trial data.

Note anything that didn't match, with the step number. When you're happy, reply "commit 1d".
