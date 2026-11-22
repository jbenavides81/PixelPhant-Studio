# Manual test: stop 1a, the app

About 20 minutes. Everything runs in **trial mode**, so your real settings are never touched. No video files are needed yet.

Each step says what to do, then **what you should see**. If something doesn't match, note the step number and what you saw.

## Setup

Do these first, in a terminal in the `PixelPhant-Studio` folder.

A. Make sure the packages are installed:
```bash
npm install
```
B. Start from clean trial data:
```bash
npm run trial:reset
```
C. Start trial mode:
```bash
npm run trial
```
D. Make a folder for this test's projects, for example `Documents\PixelPhant test`.

## The app

1. Look at the window. **The title bar says "PixelPhantΩ Studio (trial)". The navigation on the left shows the cyan mask logo, then Start, Project (greyed out), Settings and About, with "Trial mode: separate test data" at the bottom.**
2. Read the Start screen. **"Start a project", a line saying the app works entirely on this computer, a cyan "New project…" button, an "Open a project…" button, and under Recent projects: "Projects you save or open will appear here."**
3. Look at the taskbar. **The app's button shows the mask icon on a black square.**

## A new project

4. Click **New project…**. **A "New project" box lists nine sizes and frame rates, with "1080p, 30 frames a second" chosen.**
5. Press **Esc**. **The box closes and nothing else changes.**
6. Press **Ctrl+N**, choose **4K, 30 frames a second**, then **Create project**. **The Project screen opens: "Untitled project", "Not saved yet.", "Unsaved changes" in the warning colour, and "Now: 3840 × 2160, 30 frames a second".**
7. Under Media. **"No media yet. Importing videos, sound and pictures comes in the next version."**

## Saving

8. Press **Ctrl+S**. **A Save box opens, suggesting "Untitled project.pphant".** Go to your test folder, name it `First cut Ω`, and save. **The title becomes "First cut Ω", the folder path shows underneath, and the line says "All changes saved". A message at the top says "Saved First cut Ω."**
9. In File Explorer, open the test folder. **There's one file, `First cut Ω.pphant`, and no leftover temporary file.**
10. Open the file in Notepad. **It's readable text starting with `"format": "pixelphant-project"`, `"version": 1`, with `"width": 3840`. Close Notepad without changing anything.**
11. Back in the app, change **Size and frame rate** to **1080p, 29.97 frames a second**. **"Unsaved changes" shows again, and the line above says 1920 × 1080, 29.97.**
12. Press **Ctrl+S**. **It saves straight away, without asking where, and says "All changes saved".** Look at the file in Notepad again. **The frame rate is stored as `"num": 30000, "den": 1001`.**

## Unsaved changes

13. Change the size to **720p, 30 frames a second**. Then close the window with the **X**. **A box says "This project has changes that aren't saved yet."** Choose **Keep editing**. **The app stays open and the change is still there.**
14. Press **Ctrl+W** (Close project). **The same question.** Choose **Continue without saving**. **You're back on Start, and the Project button is greyed out.**

## Opening, and the recent list

15. Under Recent projects. **"First cut Ω" is listed, with its folder underneath.** Click it. **It opens at 1080p, 29.97 (the 720p change was not saved), with "All changes saved".**
16. Go to **Start**. Drag `First cut Ω.pphant` from File Explorer onto the window. **It opens the same way.**
17. In File Explorer, make a copy of the project called `Damaged.pphant`, open it in Notepad, delete a few characters from the middle, and save it. In the app, choose **Open a project…** and pick `Damaged.pphant`. **A message says the file isn't a PixelPhantΩ Studio project, or it's damaged. Clicking "Details" shows what was wrong. The app doesn't crash, and the file doesn't join the recent list.** In Notepad, check that the file still has exactly your edit.
18. Choose **Open a project…** and pick any `.mp4` file on your PC. **A message says "Projects are .pphant files. To add videos, open or create a project first." The video isn't changed.**
19. On Start, click the **×** next to "First cut Ω". **It leaves the list.** Open it again, go back to Start, and click **Clear the list**. **"Projects you save or open will appear here."**

## Settings

20. Open **Settings** and click each theme in turn. **The whole window changes at once each time: Graphite, Void, Signal, Eclipse, Neon District, Mask (light), Emergence (light), Megalopolis and High Contrast. Text is easy to read in all of them, and the focus outline is visible when you press Tab.**
21. Choose **Match system**. **The app uses Graphite if Windows is in dark mode, or Mask if it's in light mode.**
22. Try **Small**, **Default** and **Large** text. **Everything resizes at once. At Large, nothing overlaps or is cut off on the Settings screen.**
23. Choose **Megalopolis**, **Large**, autosave every **5 minutes**, and a **10 GB** cache. Close the app and run `npm run trial` again. **It opens in Megalopolis at Large, and Settings still shows 5 minutes and 10 GB.**
24. Untick **Remember the projects I open and save**, then open and save a project. **Start says "Recent projects are turned off in Settings."** Tick it again.

## About

25. Open **About**. **The large mask logo, "PixelPhantΩ Studio", "Version 0.1.0 (trial mode)", "by BC6", and three lines about working offline and never changing your files.**
26. Click **Third-party notices**. **A scrollable list: electron, react, react-dom, scheduler, zod, mediabunny (Mozilla Public License 2.0) and inter-ui.**

## Keyboard only

27. Without the mouse: press **Tab** until "New project…" is outlined, press **Enter**, use the **arrow keys** to choose a size, Tab to **Create project**, and press **Enter**. **The project opens.** Press Ctrl+W and choose Continue without saving.

## Finish

28. Close the app. Run `npm run trial:reset` if you want to delete the trial data. Delete your test folder if you like.
