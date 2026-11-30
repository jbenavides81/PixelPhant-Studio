# Plan: Phase 4, the ecosystem

_2026-11-30, after version 3.0.0. **Approved by the owner with "go" on 2026-11-30**, with every recommended answer in section 11._

Phase 3 ended with PixelPhantΩ Studio 3.0: colour, LUTs, scopes, captions, and captions from speech. Phase 4 is the last phase in the roadmap. It's about the app's place among the BC6 apps, and about getting it to people:
- **Backups:** a copy of each project kept in a folder that OneDrive or Google Drive syncs, as ScribeForge does with its Archive.
- **A command line:** rendering a project to a video file without opening the window. Stop 2i moved it to Phase 4.
- **The BC6 app kit:** one home for the parts this app and ScribeForge both copy.
- **Contributing:** how people report problems and offer changes on GitHub, with checks that run there.
- **Releases:** how a version is numbered, described, built, checked and published.

**The short version:**
- **No new packages in the app.** Backups, the command line and the release script use what's already here: Node's file and checksum functions, and the export the app already has.
- **Backups are small and automatic.** A project file is small, so each save can leave a copy in the synced folder. Your footage isn't copied: it's far bigger, and it's already wherever you keep it.
- **The command line uses the same export as the window,** so a file rendered from the command line is the same as one exported by hand.
- **The kit, the simple way first:** one repo holding the shared parts, with each app carrying an exact, checked copy, rather than a package downloaded from the internet (question 6).
- **GitHub comes first for stops 4d and 4e.** This repo isn't on GitHub yet: it has no remote. Contributing and releases need it there, and only you can create it (question 9).
- **Checkable releases.** Two builds of the app made hours apart came out byte for byte the same, so each release can list checksums that anyone can check by rebuilding.
- **Five stops:** backups (4a), the command line (4b), the kit (4c), contributing (4d), releases (4e).

---

## 1. What the roadmap expects

From [the roadmap](Roadmap.md), Phase 4:
- a shared BC6 app kit used by this app and ScribeForge;
- project backups to a synced folder;
- the contribution guide;
- signed releases, following ScribeForge's process.

The roadmap also says, under stop 2i, "a command line (Phase 4)". It's stop 4b here (question 5).

**Not in this plan:** the ideas from your manual tests listed under "Ideas for later" in the roadmap (a shadow behind title text, keyframes for titles and colour, the production's details). Each would still get its own plan.

---

## 2. What I checked (2026-11-30)

| # | Question | Result | What Phase 4 does |
|---|---|---|---|
| C1 | Is OneDrive set up on this PC, and can the app find its folder without reading OneDrive's settings? | **Yes.** Windows says where the OneDrive folder is (the `OneDrive` setting every program can read). | Backups suggest OneDrive's folder when it's there (question 2). |
| C2 | Is Google Drive for desktop on this PC? | **I couldn't tell.** There's a G: drive, but it isn't clearly Google Drive's. _Needs verification._ | Any folder can be chosen, so Google Drive works either way. |
| C3 | Do two builds of the app come out the same? | **Yes.** Two builds hours apart gave the same checksum for `app.asar` and `PixelPhant Studio.exe`. _Needs verification: the same on a different PC._ | Releases list checksums for the installer and the app's files (section 7). |
| C4 | Does building the installer make files for automatic updates? | **No.** `publish: null` is already set, and `release\` holds only the installers. | Nothing to change. |
| C5 | Is this repo on GitHub? | **No.** It has no remote. ScribeForge is on GitHub, and GitHub's command-line tool `gh` is installed on this PC. | Stops 4d and 4e start after you create the repo (question 9). |
| C6 | How much of the code is the same in both apps? | **Eleven files are shared, and every one has drifted.** For example: the network block (34 lines differ), window placement (11), safe file writing (6), the settings store (6), the style-guard test (10), the themes (378: this app has BC6's presets, ScribeForge doesn't). | The kit (section 5) starts with the files that are nearly the same. |
| C7 | Could this session change ScribeForge too? | **No.** The build prompt says to read ScribeForge and never commit to it. | ScribeForge takes up the kit in its own plan, in its own repo (question 7). |

---

## 3. Backups (stop 4a)

### What's kept

- **The project file, each time it's saved** (Ctrl+S, or Save as), into a folder you choose: `<your folder>\PixelPhant Studio backups\<project name>\<project name> 2026-11-30 14.05.pphant`.
- **Only when it changed** since the last backup. A save with nothing new adds nothing.
- **The 20 newest copies of each project are kept** (changeable, 5 to 100); older ones are deleted from the backup folder only.
- **Your footage, sounds, pictures and LUT files aren't copied** (question 3). A project only points at them. Copying them would fill your cloud space fast (a few minutes of 4K is several GB), and they're already wherever you keep them.
- **Each copy is written safely,** as projects are: under a temporary name first, then renamed. A half-written copy is never left behind under a real name.
- **A short `README.txt`** in the backup folder says what it is and how to open a copy. It says nothing about you or your projects.

### Choosing the folder

- **Settings, Backups:** turn backups on, and choose the folder. OneDrive's folder is suggested when it's found (C1); any folder works, a USB drive or Google Drive's folder included.
- **Off at first** (question 2). Nothing is written anywhere new until you turn it on.
- **Never in the way.** If the folder isn't there (a USB drive unplugged, OneDrive signed out), saving still saves at once, and a plain message says the backup couldn't be made and why.

### Opening a backup

- **File > Open a backup…** lists the current project's backups, newest first, with each one's date and time and how many clips it has.
- **Opening one opens it as a copy:** it asks where to save it, and never replaces the project you have without asking.
- **On another PC,** open the `.pphant` copy like any project. Media that's in another place shows as offline, with **Find file**, as it does today. Relative paths still work when the footage sits next to the project in the same synced folder.

### What a synced folder shows

A project file holds the names and folders of your media files, your titles' and captions' text, and your edits. In a synced folder these are in your own cloud account, as readable as the project is on this PC. The setting says so in a sentence. Backups aren't encrypted (question 4).

### Required checks

- A save makes one copy, and a second save with nothing changed makes none.
- The copy opens with exactly the same project (same JSON after reading).
- 20 kept: the 21st save removes the oldest copy, and nothing else in the folder.
- A missing or read-only folder: the project still saves at once, and the message says why the backup failed.
- No half-written copy is ever left under a real name (the test stops a write halfway).
- Media files and LUTs are only read: checksums unchanged.

---

## 4. The command line (stop 4b)

```
"PixelPhant Studio.exe" --render "My film.pphant" --out "My film.mp4"
```

- **Renders a project to a video file** without showing the window, with the same export code as **File > Export**, so the file is the same (a test compares them frame by frame).
- **Choices** match the Export dialog: `--preset` (`project`, `1080p30`, `1080p60`, `4k30`), `--kind` (`mp4`, `webm-vp9`, `webm-av1`), `--captions` (a caption track's name, burned in), `--caption-file` (the `.srt` next to the video), `--replace` (otherwise it never replaces a file).
- **Plain output:** a line of progress every few seconds, then what was made, or a plain message saying what went wrong. It ends with 0 when it worked, and another number when it didn't, so scripts can tell.
- **The same rules as the window:**
  - no network requests (the same block, checked by a test);
  - your files only ever read;
  - the video written as `.partial` until it's finished.
- **`--help`** lists the choices.
- **Not in 4b** (question 5): making captions from speech, or changing a project, from the command line.

### Required checks

- A command-line render and a window export of the same project give the same frames and sound.
- A missing project, a damaged one, missing media, and a file already there each give a plain message and a non-zero exit code, and leave no `.partial` file.
- Zero network requests, on the development build and the packaged app.

---

## 5. The BC6 app kit (stop 4c)

### What goes in it

The parts both apps carry, nearly the same today (C6):
- the network block and its record for tests;
- test-window placement;
- safe file writing (temporary name, then rename);
- the settings store's reading and writing;
- the style-guard test and the contrast check;
- BC6's theme presets and their token names (already public in this app, approved in Phase 0);
- the trial-mode script.

### How it's shared (question 6)

| Way | How it works | Good | Not so good |
|---|---|---|---|
| **A. One repo, checked copies (recommended)** | A new repo, `bc6-app-kit`, holds the shared files and their tests. Each app carries an exact copy in `src/kit/` with a `kit.json` naming the kit's version and each file's checksum. A test fails if a copy was changed by hand, and `npm run kit:update` copies a newer version in. | No package to download; builds stay offline-friendly and the same every time. Easy to see what changed. | Updating is a step in each app (one command). |
| B. A package from GitHub | Each app lists `bc6-app-kit` as a dependency, pinned to a version, and npm downloads it when installing. | The usual way to share code. | Needs the kit on GitHub first, a download for every install, and a new dependency (your permission each time it changes). |
| C. Keep copying | As today. | Nothing to set up. | The copies keep drifting apart (C6). |

**I recommend A.** It's a small step from today, and it stops the drifting.

### What 4c does here

- Makes the `bc6-app-kit` repo on this PC (public and Apache-2.0 when it goes on GitHub, question 7), with the shared files, their own tests and a short README.
- Moves this app's copies into `src/kit/`, unchanged in what they do: every test still passes.
- **ScribeForge isn't touched** (C7). Adopting the kit there is ScribeForge's own work, in its own plan and repo.

### Required checks

- Every existing test passes, on the development build and the packaged app.
- The kit's own tests pass in its repo.
- A copy changed by hand in `src/kit/` makes a test fail, naming the file.

---

## 6. Contributing (stop 4d)

As ScribeForge's "Guild" (its stop 4b), adapted. It changes GitHub files and documents, not the app.

- **Issue forms:**
  - **Report a problem:** what happened, the steps, the version (from About) and the Windows version. It asks people never to attach personal footage, and to describe the file or make a test one instead.
  - **Suggest an idea.**
  - Blank issues off; security problems pointed to the private route.
- **A pull request checklist:**
  - which issue or plan it belongs to;
  - tests added;
  - manual test, README and help updated where needed;
  - no new packages without approval;
  - no personal data or real footage.
- **`CONTRIBUTING.md`:** how to build and test, one topic per pull request, the checks must pass, you review and merge every change, features need a plan first, and test media is generated, never recorded.
- **`SECURITY.md`:** reporting privately through GitHub. No email address in the repo unless you choose one.
- **A code of conduct** (question 10).
- **GitHub checks** (`.github/workflows/checks.yml`), on GitHub's Windows machines:
  - on every pull request and push to main: install from the lock file, `npm run models`, typecheck, unit tests, and whole-app tests on the development build, including the zero-network check;
  - before a release, on request: the packaged-app tests too;
  - pull requests from other people's copies run with read-only access and no secrets.
  - _Needs verification:_ whether speech-to-text and hardware encoding behave on GitHub's machines (they have no graphics card). Tests that need a graphics card would say so and be skipped there, never quietly passed.
- **Settings only you can change on GitHub:** a short checklist in the stop's report (question 9).

### Required checks

- On GitHub, after you push: the checks run and pass on a pull request.
- The issue forms and the pull request checklist show on GitHub.
- Every command in `CONTRIBUTING.md` exists, and every link in it leads somewhere (a test).

---

## 7. Releases (stop 4e)

As ScribeForge's (its `docs/Releasing.md`), adapted.

### Version numbers

- **Last number** (3.4.**1**): fixes only.
- **Middle number** (3.**4**.0): new features. Every project made by an older version still opens.
- **First number** (**4**.0.0): something made by an older version can't be opened any more, or a feature is removed.

### What each release has

- **The installer,** `PixelPhant-Studio-Setup-3.4.0.exe`.
- **A checksum file,** `PixelPhant-Studio-3.4.0-SHA256SUMS.txt`: SHA-256 for the installer, and for `PixelPhant Studio.exe`, `resources/app.asar` and the speech model's files as installed. The app's files come out the same on every build (C3), so anyone can rebuild them and compare.
- **Release notes in plain words,** from a new `CHANGELOG.md` with one section per version, filled in back to 0.1.0 from each stop's commit message (question 11).
- **Nothing else:** no update files (C4).

### How a release is made

`npm run release` does everything except publishing:
1. Refuses if there are uncommitted changes, it isn't on main, the version is already released, the changelog has no section for it, the notices are out of date, or the speech model isn't the measured one.
2. Runs the typecheck, the unit tests, and the whole-app tests on the development build and the packaged app.
3. Builds the installer, builds the app a second time and checks the two match, then writes the checksum file and the notes into `release\`, and checks neither holds a personal path, an email address or a user name.

`npm run release -- --practice` tries the build steps without the checks, into `release\practice`.

**Publishing** (a tag such as `v3.4.0`, and a GitHub release with the installer and the checksum file) happens only when you ask (question 12).

### In the app

- **About** gains a link to the releases page, opened in your web browser. The app still never checks for a new version itself.
- **The README** says where releases are, why Windows warns about an unsigned installer, and how to check a download's checksum in PowerShell (`Get-FileHash`).

### Signing

The roadmap says "signed releases". The options, as ScribeForge's Phase 4 plan found them:

| Option | Windows' warning | Cost | Catches |
|---|---|---|---|
| Stay unsigned (today) | "Windows protected your PC" the first time | Nothing | The README explains it |
| SignPath Foundation | Goes away as the certificate earns trust | Free for open source | Needs a project already released, an automated build on GitHub and a published signing policy. The publisher shown is "SignPath Foundation", not BC6. |
| Microsoft Artifact Signing | Goes away as it earns trust | Monthly fee. _Needs verification: the price._ | Checks your identity; an individual's own legal name is likely shown. _Needs verification._ |
| Buying a certificate | Same | Usually a few hundred dollars a year | Identity checks, and special hardware for the key |

**I recommend staying unsigned in Phase 4** (question 13), as ScribeForge did. After the first release, with the GitHub checks running, signing could get its own plan.

### Required checks

- The release script refuses uncommitted changes, an existing version, a missing changelog section, out-of-date notices and a wrong speech model.
- The checksums in the checksum file match the files.
- Two builds give the same `app.asar` and `PixelPhant Studio.exe`.
- Only the release files: the installer, the checksum file and the notes.
- The notes and checksum file contain no personal names or paths.

---

## 8. Stops

| Stop | What | Version |
|---|---|---|
| **4a** | Backups to a synced folder | 3.1.0 |
| **4b** | Rendering from the command line | 3.2.0 |
| **4c** | The BC6 app kit | 3.3.0 |
| **4d** | Contributing, and checks on GitHub | no new version |
| **4e** | Releases | 3.4.0 |

Every stop ends as before: the build prompt's section 6 checks, screenshots in every theme for anything you can see, a manual test, and the README. Each stop's own checks are in sections 3 to 7. 4d and 4e wait until the repo is on GitHub (question 9); 4a to 4c don't need it.

---

## 9. Changes to the roadmap, after "go"

- Replace Phase 4's "expected contents" with the stops in section 8.
- Add each stop's checks as it starts, as in Phases 2 and 3.

---

## 10. Left out of Phase 4

- **Backing up footage** (question 3), and live syncing of one project between two PCs at once.
- **The app going online** in any way: no update checks, no cloud accounts, no sign-in. OneDrive or Google Drive does the uploading.
- **Signing the installer** (question 13).
- **Changing ScribeForge** (C7).
- **The ideas for later** in the roadmap (section 1).

---

## 11. Questions for you (answered: every recommendation accepted)

1. **The order and versions.** Backups (4a, 3.1.0), the command line (4b, 3.2.0), the kit (4c, 3.3.0), contributing (4d), releases (4e, 3.4.0), on a new branch `phase-4` from 3.0?
   _I recommend this order. The parts you'll use come first, and releases last, so the first public release has everything._
2. **Backups: when and where.** A copy at each save when the project changed, the 20 newest kept, into a folder you choose (OneDrive's suggested), off until you turn it on?
   _I recommend yes._
3. **Backups: footage.** Back up only the project file, not the media it points at?
   _I recommend yes. Footage is large and already kept elsewhere. Copying a project together with its media into one folder ("collect files") could be its own plan later._
4. **Backups: encryption.** Leave backups unencrypted, like the project file itself?
   _I recommend yes. A project holds file names and caption text, not footage, and it's in your own cloud account. Encryption would mean a password to remember, or a lost project._
5. **The command line.** Include it as stop 4b, rendering only (no captions from speech, no editing)?
   _I recommend yes: stop 2i promised it for Phase 4. If you'd rather keep Phase 4 to the roadmap's list, it moves to "Ideas for later"._
6. **The kit: how it's shared.** One repo, with each app carrying an exact, checked copy (way A in section 5)?
   _I recommend A._
7. **The kit: its repo.** Make `bc6-app-kit` as a new repo next to this one, public and Apache-2.0 when it goes on GitHub, with ScribeForge adopting it in its own plan later?
   _I recommend yes. BC6's theme presets in it are already public in this app._
8. **The kit: what's in it.** Network block, window placement, safe file writing, the settings store's reading and writing, the style guard and contrast check, BC6's themes, and the trial script?
   _I recommend this list. Anything app-specific stays in each app._
9. **GitHub.** Make a public `PixelPhant-Studio` repo on GitHub (as the outline approved: public, Apache-2.0), push `main` to it when you say so, and then change three settings yourself: private vulnerability reporting on, Dependabot's security alerts on (not its automatic package updates), and main protected so other people's changes need a pull request with passing checks and your review?
   _I recommend yes, when you're ready. I never push or change GitHub settings without your say-so._
10. **Code of conduct.** The short one of our own, pointing to GitHub's report button, as ScribeForge has? Or the Contributor Covenant 2.1, with a BC6 email address you choose for reports?
    _I recommend the short one, unless you have a BC6 address you'd like in the repo._
11. **Changelog.** Fill in `CHANGELOG.md` back to 0.1.0 from each stop's commit message?
    _I recommend yes._
12. **Publishing.** Publish 3.4.0 on GitHub after 4e, only when you say so, using `gh` (already on this PC; you sign in to it yourself)?
    _I recommend yes, when you're ready._
13. **Signing.** Stay unsigned in Phase 4, with SignPath Foundation (free) as a possible plan after the first release?
    _I recommend yes._

~~Answer by number, or say "go" to accept every recommendation.~~ Approved 2026-11-30, with every recommendation accepted. Stop 4a is next.
