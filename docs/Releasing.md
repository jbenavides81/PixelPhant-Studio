# Releasing PixelPhantΩ Studio

How a version is numbered, described, built, checked and published (stop 4e, [Plan_Phase4.md](Plan_Phase4.md), section 7). Adapted from ScribeForge's. A release is published only when the owner chooses.

## What a release is

Three things, and nothing else:

- **The installer,** `PixelPhant-Studio-Setup-3.4.0.exe`.
- **The checksum file,** `PixelPhant-Studio-3.4.0-SHA256SUMS.txt`. It holds SHA-256 checksums for the installer, and for the app's files as installed: `PixelPhant Studio.exe`, `resources/app.asar`, and the speech model's files in `resources/models/whisper-base`.
- **The release notes,** made from the version's section of [CHANGELOG.md](../CHANGELOG.md). They also say how to install and how to check the download.

The names have no spaces and no Ω: GitHub turns spaces into dots when files are uploaded (found with ScribeForge 1.10.0).

No files for automatic updates: PixelPhantΩ Studio never checks for updates, so the build doesn't make them (`publish: null` in `electron-builder.yml`).

## Version numbers

- **The last number** (3.4.**1**): fixes only.
- **The middle number** (3.**4**.0): new features. Every project made by an older version still opens.
- **The first number** (**4**.0.0): something made by an older version can't be opened any more, or a feature is removed.

A version gets a tag (such as `v3.4.0`) only when it's published.

## Making a release

1. **Set the version** in `package.json` (and `package-lock.json`), and add its section to `CHANGELOG.md`: `## 3.4.0 (date)`, then what's new, in plain words. Commit both.
2. **Merge into main.** Releases are made from main, so the pull request with the version's work is merged first, once GitHub's checks pass.
3. **Optional, on GitHub:** Actions > Checks > Run workflow, with the packaged-app tests ticked. It runs them on GitHub's Windows machines too.
4. **Run the release script** (about an hour on the build PC):
   ```bash
   npm run release
   ```
   It refuses, saying why, if there are uncommitted changes, it isn't on main, the version is already released, the changelog has no section for it, the third-party notices are out of date, or the speech model isn't the one measured. Then it:
   - runs the typecheck, the unit tests, and the whole-app tests on the development build and the packaged app;
   - builds the installer, checks the build made no update files, and checks the installed speech model is the measured one;
   - builds the app a second time, and checks `PixelPhant Studio.exe` and `app.asar` came out the same, so anyone can rebuild them from the source and compare;
   - writes the checksum file and the notes into `release\`, and checks neither holds a personal path, an email address or your user name.

   It never publishes anything.

5. **Publish it,** only when you choose. Either:
   - with GitHub's command-line tool (`gh`, signed in by you): the release script prints the exact command, `gh release create v3.4.0 …`, which makes the tag and the release, and uploads the installer and the checksum file, with the notes as its description; or
   - on github.com: **Releases**, **Draft a new release**, choose a tag `v3.4.0` (made when published, from main), the title `PixelPhantΩ Studio 3.4.0`, paste the notes, attach the installer and the checksum file, and **Publish release**.

## Practice runs

To try the build steps without making a release:

```bash
npm run release -- --practice
```

It skips the checks on the repository and the tests, builds as a release would, and writes into `release\practice`. Don't publish those files.

## Signing

The installer isn't signed (Phase 4 plan, question 13), so Windows warns the first time it runs. The release notes and the README explain it. Signing could get a plan of its own after the first release; SignPath Foundation signs open-source projects for free, with conditions.

## Needs verification

- The program and `app.asar` came out the same on two builds on the same PC. Whether a build on a different PC (with the same `package-lock.json`) gives the same files hasn't been tried yet.
