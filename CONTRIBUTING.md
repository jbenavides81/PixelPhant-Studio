# Contributing to PixelPhantΩ Studio

Thank you for helping. PixelPhantΩ Studio is an offline video editor for Windows, built by BC6 and open to everyone under the Apache License 2.0.

Everyone taking part follows the [code of conduct](CODE_OF_CONDUCT.md).

## Reporting a problem, or suggesting an idea

Open an issue and choose **Report a problem** or **Suggest an idea**. Please **never attach personal footage** or anything with personal details: issues are public. Describe the file instead (its format, size, length and frame rate, and what made it), or make a short test file that shows the same problem.

A security problem (anything that could expose someone's footage) goes privately instead: see [SECURITY.md](SECURITY.md).

## Before you start

- For anything bigger than a small fix, open an issue first and describe what you'd like to change. PixelPhantΩ Studio is built in planned steps ([docs/Roadmap.md](docs/Roadmap.md)), and each phase starts with a written plan.
- Read the rules below. Most of them are checked by the tests, so a change that breaks one will fail.

## Setting up

See [Running it from source](README.md#running-it-from-source) in the README: install Node.js 24, then run `npm install` and `npm run models`. Try your changes in trial mode:

```bash
npm run trial
```

Trial mode keeps its own settings in `%APPDATA%\PixelPhant Studio Trial`, so your real settings are never touched. To start it fresh:

```bash
npm run trial:reset
```

## Rules that never bend

1. **No internet.** The app makes no network requests of any kind: no updates, usage data, fonts or downloads. The speech model ships with the app. The whole-app tests fail on any request.
2. **Media files are only ever read.** Importing, playing and exporting never change them, and an export never replaces a file the project uses. Exports are written as `.partial` until they're finished.
3. **Files from outside are untrusted.** Projects, LUTs, caption files and media are checked as they're read; a damaged file shows a plain message and never crashes the app.
4. **Plain language** in everything people read: labels, messages, the README and test scripts. Short sentences, everyday words. The PixelPhantΩ story stays out of the app's words: Timeline, Media, Titles, Export.
5. **The look follows BC6's style rules**, checked by `tests/unit/style-guard.test.ts`:
    - colours only from the theme tokens in `src/shared/themes.ts`;
    - Inter for all text, at weights 400 and 600 only, and nothing smaller than 13 px;
    - no italics, all-capitals, gradients or shadows.
6. **Accessible:** every theme passes the contrast test (4.5:1 for text, 3:1 for outlines and controls), everything you can do by dragging you can also do with the keyboard, and every screen works at all three text sizes.
7. **Dependencies need a good reason.** Before adding a package, say what it's for, its licence, its size, and whether it ships in the app. No GPL or AGPL code in the app. Every shipped package must be in `THIRD-PARTY-NOTICES.md` (`npm run notices` rebuilds it, and a test checks it).
8. **No real footage or personal data** in the repo. Test media is made by `scripts/make-fixtures.cjs` (`npm run fixtures`); add new files there.
9. **The BC6 app kit in `src/kit/` is a copy.** Change it in the `bc6-app-kit` repo, then copy it in with `npm run kit:update`; a test fails if a file there was changed by hand.

## Checks before a pull request

```bash
npm run typecheck
```
```bash
npm test
```
```bash
npm run e2e
```

For changes to how the app is packaged, also run `npm run e2e:packaged`, which runs every whole-app test on the installed-app build.

The same checks run on GitHub's Windows machines, whose screen is only 1024 by 768. To run the whole-app tests in a space that size on your PC, set `PIXELPHANT_TEST_SCREEN` first (in PowerShell: `$env:PIXELPHANT_TEST_SCREEN = '1024x728'`). For anything you can see, look at `test-results\screens\contact-sheet.png`: it shows every screen in every theme.

New features come with:
- unit tests for the logic, and whole-app tests that drive the real app;
- a short manual test script in `docs/manual-tests/`;
- an update to the README if commands or behaviour change.

## How a pull request is reviewed

- **One topic per pull request.** A fix and a new feature are two pull requests.
- **The checks must pass.** GitHub runs the typecheck, the unit tests and the whole-app tests (zero-network check included) on every pull request, on Windows. You'll see the result at the bottom of the pull request.
- **Features need a plan first.** New features belong to an approved plan in `docs/` (as every part of PixelPhantΩ Studio does), so open an issue to talk about it before writing much code.
- **The maintainer reviews and merges every change,** and may ask for changes first. Changes written with the help of AI tools are welcome, and follow exactly the same rules and review.
- **Commit messages** say what changed in plain words.
- **The pull request form** has a short checklist; please go through it.

## Licence

By contributing, you agree that your contribution is licensed under the [Apache License 2.0](LICENSE), like the rest of PixelPhantΩ Studio.
