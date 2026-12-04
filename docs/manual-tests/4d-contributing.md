# Manual test: stop 4d, contributing

About 25 minutes of your time, plus about an hour of waiting while GitHub runs the checks. This stop adds the files people see on GitHub when they report a problem or send a change. The first runs on GitHub also led to two changes in the app (below): video falls back to the processor, and the editor fits small windows.

Most of this test happens on GitHub, so it starts once the repo is there (part 2). Each step says what to do, then **what you should see**. If something doesn't match, note the step number and what you saw.

## What you agreed to for this stop

From [the Phase 4 plan](../Plan_Phase4.md) (section 6, and section 11, questions 9 and 10), approved with "go" on 2026-11-30:

- **Issue forms:** **Report a problem** (what happened, the steps, the app's version and the Windows version, and a warning never to attach personal footage) and **Suggest an idea**. Blank issues are off, and security problems go to GitHub's private reporting.
- **A pull request checklist,** `CONTRIBUTING.md`, `SECURITY.md` (no email address), and the short code of conduct of our own, pointing to GitHub's report button.
- **GitHub checks on Windows** for every pull request and push to main: install from the lock file, typecheck, unit tests, and the whole-app tests on the development build, including the zero-network check. The packaged-app tests run on request, before a release. Other people's pull requests run with read-only access and no secrets.
- **A public `PixelPhant-Studio` repo on GitHub,** made and pushed only when you say so. Then three settings only you can change (part 3).

My decisions, within the plan:

- **Adapted from ScribeForge's files,** with footage in place of documents, and this app's own promises in `SECURITY.md`.
- **The checks also get the speech model** (`npm run models`), because the whole-app tests use it. It's checked against its checksums, as on your PC.
- **The checks may take up to 90 minutes,** because GitHub's machines are slower than yours: the whole-app tests take about 25 minutes here.
- **No link with your GitHub user name in the repo.** The security link on the **New issue** page comes from GitHub itself once private reporting is on, so the repo doesn't need one.
- **Tests that need a graphics card:** GitHub's machines have none. If any test fails there for that reason only, I'll mark it to be skipped there, saying why, never quietly passed.
- **Fixed after the first run on GitHub (your "go" on 2026-11-30):** the app decoded video only on the graphics card, so on GitHub's machines, which have none, previews and thumbnails stayed blank and 40 tests failed. Video now falls back to the processor. On your PC nothing changes: the graphics card is still used. The two tests that check the graphics card is used check, on GitHub, that the processor is used instead.
- **Small windows, after the second run ([the plan](../Plan_SmallScreens.md), your "go" on 2026-11-30):** GitHub's screen is 1024 by 768, and in a window that small the editor didn't fit. Now, in a small window, the menu shows only its icons, the header is on one line, the side panel is wider, the timeline leaves about 300 pixels above it, and a panel that's still too short scrolls. In the app's first window size, or bigger, nothing changes. On GitHub, the 7 speed tests check everything except the speed figures, with a note saying why.

## Checklist

Tick these off as you go; the step numbers are below.

- [ ] The guides read well (step 1)
- [ ] The editor fits a small window, and a big one is as before (step 1b)
- [ ] The repo is on GitHub (step 2)
- [ ] The three settings are on (steps 3 to 5)
- [ ] The issue forms show (steps 6 and 7)
- [ ] The pull request checklist shows, and the checks pass (steps 8 and 9)

## 1. On this PC (about 5 minutes)

1. Open `CONTRIBUTING.md`, `SECURITY.md` and `CODE_OF_CONDUCT.md` in the `PixelPhant-Studio` folder. **Each reads plainly, and says nothing you wouldn't want public.** The README now ends with a **Contributing** section linking to all three.

1b. Start the app in trial mode (`npm run trial`) and open or make a project with a few files. Then make the window smaller by dragging its corner, to about three quarters of its first size (it stops at its smallest, 900 by 600):
   - **The menu on the left shows only its icons.** Point at one: **its name shows.** The logo is there without its name.
   - **The header is on one line.** Point at the project's name: **its file's place shows** (or "Not saved yet.").
   - **The tabs need two rows at most,** and Project media and the Explorer tab show at least three files each. If the panel is too short for everything, **it scrolls.**
   - **Nothing sits on top of anything else,** and the window doesn't scroll sideways.
   - Try **Settings > Large text**, then back to the project: the same holds. Put the text size back.
   - Maximize the window, or make it big again: **everything is as it was before,** the menu with its names and the file's place under the project's name.

## 2. On GitHub (about 15 minutes, then waiting)

2. GitHub can only run the checks on committed work, so this stop is committed before it's pushed. When you're ready, reply "commit 4d and push". I'll commit, make a public `PixelPhant-Studio` repo with `gh`, push `main` (version 3.0) and `phase-4` (stops 4a to 4d), and open a pull request from `phase-4` to `main`. **The repo shows the README, and the licence as Apache-2.0.**

Then, on the repo's page on GitHub:

3. **Settings > Advanced Security** (or **Code security**): turn on **Private vulnerability reporting** and **Dependabot alerts**. Leave **Dependabot security updates** and **version updates** off.
4. **Settings > Rules > Rulesets > New branch ruleset:** name it `main`, set **Enforcement** to **Active**, add the target **Include default branch**, and tick:
   - **Restrict deletions** and **Block force pushes**;
   - **Require a pull request before merging**, with **1** required approval;
   - **Require status checks to pass**, adding **Typecheck, unit tests and whole-app tests** (it appears once the checks have run once).

   Under **Bypass list**, add **Repository admin**, so you can still merge your own pull requests. Save it.
5. **Settings > General > Features:** leave **Issues** on.
6. **Issues > New issue.** **Two choices: Report a problem and Suggest an idea, plus Report a security vulnerability.** No blank issue.
7. Choose **Report a problem**. **The warning about personal footage is at the top, and What happened, Steps, the version and the Windows version are required.** Close it without saving.
8. Open the pull request from `phase-4`. **Its description has the checklist.** At the bottom, **the check "Typecheck, unit tests and whole-app tests" is running.**
9. When it finishes (up to 90 minutes): **a green tick.** If it's red, tell me and I'll look at the log. Leave the pull request open for now.

Note anything that didn't match, with the step number. Any fix goes in a new commit on `phase-4`, and the checks run again on the pull request.
