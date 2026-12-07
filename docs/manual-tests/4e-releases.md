# Manual test: stop 4e, releases

About 20 minutes. This stop adds what a release needs: a list of changes for every version, a command that checks everything and makes the release's files, a checksum file to check a download, and a link in About to the releases page. Nothing is published: that happens only when you say so, after the pull request is merged into main.

Each step says what to do, then **what you should see**. If something doesn't match, note the step number and what you saw.

## What you agreed to for this stop

From [the Phase 4 plan](../Plan_Phase4.md) (section 7, and section 11, questions 11 to 13), approved with "go" on 2026-11-30:

- **`CHANGELOG.md`,** filled in back to 0.1.0 from each stop's commit message.
- **`npm run release`** does everything except publishing: it refuses if something isn't ready, runs every test, builds the installer, builds the app a second time and checks the two match, and writes the checksum file and the notes. `--practice` tries the build steps without the checks.
- **Each release has** the installer, a checksum file and notes in plain words, and nothing else: no update files.
- **About** gains a link to the releases page, opened in your web browser. The app still never checks for a new version itself.
- **Staying unsigned** in Phase 4; the README explains Windows' warning.
- **Publishing** 3.4.0 on GitHub only when you say so, with `gh`.

My decisions, within the plan:

- **The releases link uses the repo's address,** which has your GitHub account name in it (your choice on 2026-12-04, as ScribeForge does). Only that one address can be opened: the app can't be made to open any other.
- **The checksum file also lists the speech model's files,** as installed, and the release script checks they're the ones measured.
- **3.4.0's changes** include everything since 3.3.0: small windows, stopping preview copies, the Captions menu, and the contributing files.

## Checklist

Tick these off as you go; the step numbers are below.

- [ ] The changelog reads well (step 1)
- [ ] About opens the releases page in your browser (step 2)
- [ ] A practice release makes the three files (steps 3 and 4)
- [ ] A download checks out with Get-FileHash (step 5)
- [ ] A real release refuses until everything is ready (step 6)
- [ ] Captions from speech while playing doesn't lose your work (step 7)

## Steps

1. Open `CHANGELOG.md` in the `PixelPhant-Studio` folder. **A section for every version from 3.4.0 back to 0.1.0, newest first, each with its date and what it added, in plain words.** Check 3.4.0's section especially: it becomes the release's notes.

2. Run `npm run trial`. Go to **About**. Under **New versions**: **a sentence saying the app never checks for new versions itself, a button, and the releases page's address.** Click **Open the releases page in your browser**. **Your web browser opens the PixelPhant-Studio releases page on GitHub** (empty until the first release). Close the app.

3. In PowerShell, in the `PixelPhant-Studio` folder:
   ```powershell
   npm run release -- --practice
   ```
   It takes about 10 minutes. **It ends with "Practice release files for PixelPhantΩ Studio 3.4.0, in release\practice", the three files' names, and "The program and app.asar came out the same on two builds."**

4. Open `release\practice`:
   - **Three files: `PixelPhant-Studio-Setup-3.4.0.exe`, `PixelPhant-Studio-3.4.0-SHA256SUMS.txt` and `PixelPhant-Studio-3.4.0-notes.md`.** No `latest.yml` and no `.blockmap` file.
   - Open the notes: **3.4.0's changes, how to install (with Windows' warning explained), and how to check the download, with the installer's checksum.** No path from your PC, no email address and no user name.
   - Open the checksum file: **one line each for the installer, `PixelPhant Studio.exe`, `resources/app.asar` and the 7 speech model files.**

5. Still in PowerShell:
   ```powershell
   Get-FileHash ".\release\practice\PixelPhant-Studio-Setup-3.4.0.exe"
   ```
   **The Hash matches the one in the notes, and the installer's line in the checksum file (which is in small letters; the comparison ignores that).**

6. Try a real release here, on `phase-4`:
   ```powershell
   npm run release
   ```
   **It stops straight away with "No release made:" and says this is the "phase-4" branch, and releases are made from main.** Nothing is built.

7. **The fix for the lost work** ([docs/Plan_ReloadRecovery.md](../Plan_ReloadRecovery.md)). Run `npm run trial`, make a new project, add `2026-11-21 15-55-05.mkv`, put it on the timeline, choose **Captions > Make captions from speech…**, start it, and press play. **The window doesn't start over, and the captions arrive.** Close the app and choose **Continue without saving**, and start `npm run trial` again: **nothing is offered**, because you chose not to keep the changes.

When this stop is approved and the pull request is merged into main, `npm run release` on main makes the real files, and I publish them only when you say so.
