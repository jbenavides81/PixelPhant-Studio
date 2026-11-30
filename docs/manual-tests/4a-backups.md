# Manual test: stop 4a, backups

About 20 minutes, in trial mode. You'll turn backups on, save a project a few times, open an older backup as a copy, and see what happens when the backup folder isn't there. If you like, you'll try your OneDrive folder too, and open a backup on another PC.

Each step says what to do, then **what you should see**. If something doesn't match, note the step number and what you saw.

## What you agreed to for this stop

From [the Phase 4 plan](../Plan_Phase4.md) (section 3, and section 11, questions 2 to 4), approved with "go" on 2026-11-30:

- **A copy of the project file each time it's saved, when it changed,** into a folder you choose: `<folder>\PixelPhant Studio backups\<project name>\`.
- **OneDrive's folder is suggested** when Windows has one; any folder works, a USB drive or Google Drive's folder included.
- **Off at first.** Nothing is written anywhere new until you turn it on.
- **The 20 newest copies of each project are kept** (changeable, 5 to 100); older ones are removed from the backup folder only.
- **Only the project file is copied,** never your footage, sounds, pictures or LUTs.
- **Each copy is written under a temporary name first,** then renamed.
- **A missing folder never stops a save;** a message says why the backup couldn't be made.
- **File > Open a backup…** opens one as a copy, never replacing your project without asking.
- **Backups aren't encrypted,** like the project file itself.
- **A README in the backup folder** says what it is, and nothing about you.

My decisions, within the plan:

- **Each copy's name has the time to the second** (`Summer trip 2026-11-30 14.05.32.pphant`), not just the minute as the plan's example shows, so two saves in the same minute never clash.
- **The copy's media paths are worked out from where the copy is,** so opening it on another PC finds media in the same synced folder by itself (my decision).
- **Choosing a folder turns backups on** (my decision: choosing one is a clear enough wish). The tick box turns them off again without forgetting the folder.
- **The message after saving says when a backup was kept** ("Saved Summer trip, and kept a backup."), and nothing more when nothing had changed.
- **Opening a backup as a copy** suggests saving it beside the project as `<project> (backup 2026-11-30 14.05).pphant` (my decision).
- **The backup list shows each copy's date and time, and how many clips it has,** so you can tell them apart.

## Checklist

Tick these off as you go; the step numbers are below.

- [ ] Backups are off at first, and choosing a folder turns them on (steps 2 and 3)
- [ ] A save with changes keeps a copy; one with no changes doesn't (steps 4 to 6)
- [ ] The README, and nothing but project files copied (step 7)
- [ ] Open a backup… opens an older one as a copy, and your project file isn't changed (steps 8 to 10)
- [ ] Fewer copies kept removes the oldest only (step 11)
- [ ] A missing folder: the project still saves, with a plain message (step 12)
- [ ] OneDrive, if you like (step 13)

## Setup

In a terminal in the `PixelPhant-Studio` folder:

```bash
npm run fixtures
```
```bash
npm run trial:reset
```
```bash
npm run trial
```

1. In File Explorer, make two folders on your Desktop: `Backup test` and `Project test`.

## 1. Turning backups on (about 3 minutes)

2. Open **Settings** and scroll to **Backups**. **"Keep a backup of each project when it's saved" isn't ticked and can't be ticked yet. "No folder chosen yet."** If you use OneDrive, there's a **Use OneDrive** button too. The text says only the project file is copied, never your videos, sounds or pictures, and that a project file in a synced folder is as readable there as on this PC.
3. Click **Choose a folder…** and choose `Backup test`. **The box is ticked now, and it says "In …\Desktop\Backup test\PixelPhant Studio backups". Copies kept of each project: The newest 20.**

## 2. Saving (about 5 minutes)

4. Press **Ctrl+N** and choose **1080p, 30 frames a second**. Press **Ctrl+I**, choose `a-1080p30.mp4` from `tests\fixtures\out`, and drag it onto **Video 1**. Press **Ctrl+S** and save it in `Project test` as `Summer trip Ω`. **The message says "Saved Summer trip Ω, and kept a backup."**
5. Press **Ctrl+S** again without changing anything. **The message says "Saved Summer trip Ω." with nothing about a backup.**
6. Delete the video clip (click it, press **Delete**), and press **Ctrl+S**. **"Saved Summer trip Ω, and kept a backup."**
7. Open `Backup test` in File Explorer. **One folder, `PixelPhant Studio backups`, holding `README.txt` and a folder `Summer trip Ω`. Inside that, two files like `Summer trip Ω 2026-11-30 14.05.32.pphant`, and nothing else: no copy of the video.** Open `README.txt` in Notepad: **a few lines on what the folder is and how to open a copy, nothing about you or the project.** Close it.

## 3. Opening a backup (about 5 minutes)

8. Choose **File > Open a backup…**. **A window, "Backups of Summer trip Ω": two backups, the newest first and chosen, each with its day, date and time; the newest says "(0 clips)" and the older "(2 clips)" (the picture and its sound). Below, the folder they're in.**
9. Choose the older one and click **Open as a copy**. **The video clip is back on the timeline, and the message says it opened as a copy and your project file hasn't been changed. The save state says there are unsaved changes.**
10. Press **Ctrl+S**. **Windows' Save dialog opens in `Project test`, suggesting `Summer trip Ω (backup 2026-11-30 14.05).pphant` (with your date and time).** Save it. Then open `Summer trip Ω` from **Recent projects** (choose not to save if asked): **it has no clip, as you left it in step 6.**

## 4. Limits (about 4 minutes)

11. In **Settings**, set **Copies kept of each project** to **The newest 5**. Open `Summer trip Ω`, and make a change and save (**Ctrl+S**) six times, changing something each time (move the playhead and press **Ctrl+Shift+T** to add a title, say). Look in the `Summer trip Ω` backup folder: **exactly 5 copies, the newest ones.** The `(backup …)` copy you saved in step 10 has its own backup folder; **it isn't touched.**
12. Close the app. Rename `Backup test` to `Backup test moved`, start the app again (`npm run trial`), open `Summer trip Ω`, change something and press **Ctrl+S**. **The project saves ("Saved Summer trip Ω."), and the message goes on: "The backup couldn't be made: The backup folder isn't there: …"** Rename the folder back.

## 5. OneDrive (optional, about 3 minutes)

13. If you use OneDrive: in **Settings**, click **Use OneDrive**, then save a project with a change. **A `PixelPhant Studio backups` folder appears in your OneDrive folder, with the copy, and OneDrive uploads it.** If you have another PC with OneDrive and PixelPhantΩ Studio, open the copy there with **File > Open project…**: **it opens; media that isn't on that PC shows as offline, with Find file.** Afterwards, delete the `PixelPhant Studio backups` folder from OneDrive if you don't want to keep it.

Close the app, and run `npm run trial:reset`. Delete the `Backup test` and `Project test` folders.

Note anything that didn't match, with the step number. When you're happy, reply "commit 4a".
