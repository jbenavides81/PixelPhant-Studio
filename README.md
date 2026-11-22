# PixelPhantΩ Studio

An open-source, offline video editor for Windows. A BC6 app.

- **Offline.** It never connects to the internet. Tests check that it makes no network requests at all.
- **Your footage is never changed.** A project only points at your video, sound and picture files, and every export is a new file.
- **Plain words.** Menus and messages say what they mean.

**Status:** version 0.1.0, stop 1a of Phase 1. You can create, save and open projects and choose their size and frame rate. Importing media, the preview, the timeline and exporting come in the next stops (see [docs/Roadmap.md](docs/Roadmap.md)).

## How it works

PixelPhantΩ Studio is an Electron app (React and TypeScript). Video is decoded and encoded by WebCodecs, which is built into Electron and uses your graphics card where it can. [Mediabunny](https://github.com/Vanilagy/mediabunny) reads and writes the video files. There is no separate FFmpeg program; the reasons and the measurements are in [docs/Phase0_Plan.md](docs/Phase0_Plan.md).

Projects are `.pphant` files: readable JSON, with times on the timeline counted in whole frames so they can't drift.

## Running it from source

You need Node.js 24 or later, on Windows.

```bash
npm install
```

Trial mode runs the app with its own data folder (`%APPDATA%\PixelPhant Studio Trial`), so trying things never touches your real settings:

```bash
npm run trial
```

To delete the trial data and start fresh:

```bash
npm run trial:reset
```

## Checks

| Command | What it does |
|---|---|
| `npm run typecheck` | TypeScript, with no errors allowed |
| `npm test` | Unit tests, including the style rules and every theme's contrast |
| `npm run fixtures` | Makes the test media in `tests/fixtures/out` (generated, never real footage), then reads back every frame to check it |
| `npm run e2e` | Builds the app and runs the whole-app tests |
| `npm run e2e:packaged` | Builds the installed version and runs every whole-app test on it |
| `npm run icons` | Draws the app icon (`build/`) and its contact sheet (`docs/icon-sheet.png`) |
| `npm run notices` | Rewrites `THIRD-PARTY-NOTICES.md` from the installed packages |
| `npm run dist` | Builds the installer in `release/` |

Test windows open on the left-most monitor and never take keyboard focus, so you can keep working while they run.

## Installing

`npm run dist` makes `release/PixelPhant-Studio-Setup-<version>.exe`. The installer isn't signed yet, so Windows may show "Windows protected your PC". Choose **More info**, then **Run anyway**, if you trust where the file came from.

Settings, the cache and recovery files live in `%APPDATA%\PixelPhant Studio`. Uninstalling the app never deletes your projects.

## How it's built

The BC6 way: a plan first, then small stops, each tested and reviewed before it's committed. Start with [docs/PixelPhant_Claude_Code_Prompt.md](docs/PixelPhant_Claude_Code_Prompt.md), [docs/PixelPhant_Video_Master_Outline.md](docs/PixelPhant_Video_Master_Outline.md) and [docs/Roadmap.md](docs/Roadmap.md). Manual test scripts are in [docs/manual-tests](docs/manual-tests).

## Licence

Apache License 2.0. See [LICENSE](LICENSE) and [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
