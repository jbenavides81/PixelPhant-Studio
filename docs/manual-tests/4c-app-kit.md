# Manual test: stop 4c, the BC6 app kit

About 15 minutes. Nothing you can see in the app changes in this stop, so this test checks that the kit's checks work and that the app still works as before.

Each step says what to do, then **what you should see**. If something doesn't match, note the step number and what you saw.

## What you agreed to for this stop

From [the Phase 4 plan](../Plan_Phase4.md) (section 5, and section 11, questions 6 to 8), approved with "go" on 2026-11-30:

- **A new repo, `bc6-app-kit`, next to this one,** holding the parts both apps share, with their own tests and a short README: the network block, window placement, safe file writing, the settings store's reading and writing, the style guard and contrast check, BC6's theme presets, and trial mode.
- **This app carries an exact copy in `src/kit/`,** with a `kit.json` naming the kit's version and each file's checksum. A test fails if a copy was changed by hand, and `npm run kit:update` copies a newer version in.
- **Unchanged in what the app does:** every test still passes.
- **ScribeForge isn't touched.** It takes up the kit in its own plan, in its own repo.
- Public and Apache-2.0 when the kit goes on GitHub. It isn't on GitHub yet.

My decisions, within the plan:

- **No packages at all in the kit.** It's plain TypeScript and JavaScript, and its tests use Node's own test runner, so nothing is downloaded and no new dependency is needed.
- **Each file takes the app's name as a setting:** its `app://` address, the test settings' names, the temporary file's name when saving, and the CSS variables' prefix. So both apps carry the very same files.
- **Anything that belongs to one app stays in that app:** this app's Content-Security-Policy and cross-origin headers, Megalopolis, the settings themselves, and BC6's text sizes, because ScribeForge's smallest size is different. The style guard takes the smallest size as a setting.
- **The parts that don't need Electron are in files of their own** (`networkRules.ts`, `placementRules.ts`), so the kit's tests can check them without the app.
- **Checksums don't count line ends,** because Git on Windows can change them when it checks files out.
- **`npm run kit:update` copies the whole kit, or nothing:** it names what changed, removes files the kit no longer has, and copies nothing from a kit that doesn't match its own `kit.json`.
- **The kit starts at version 1.0.0.** Its README says how to number later versions.
- **The kit's repo is on this PC, not committed yet.** When you say "commit 4c", I commit it there too, as its first commit.

## Checklist

Tick these off as you go; the step numbers are below.

- [ ] The kit's own tests (step 1)
- [ ] The app's tests, with the kit's check (step 2)
- [ ] A file changed by hand is caught and put back (steps 3 to 5)
- [ ] The app works as before, in trial mode (step 6)
- [ ] The app works as before, as installed (step 7)

## 1. The kit's checks (about 5 minutes)

1. In a terminal in the `bc6-app-kit` folder (next to `PixelPhant-Studio`):
   ```bash
   npm test
   ```
   **"tests 44", "pass 44", "fail 0".** Nothing was installed first: the kit needs no packages.
2. In a terminal in the `PixelPhant-Studio` folder:
   ```bash
   npm test
   ```
   **"Tests 536 passed", including `tests/unit/kit.test.ts`.**
3. Open `src\kit\themes.ts` in Notepad, add a line at the very end with `// a quick fix`, and save. Run `npm test` again. **One test fails, saying "kit\themes.ts isn't the same as in kit 1.0.0: it was changed by hand. Make the change in bc6-app-kit, then run npm run kit:update."**
4. Run:
   ```bash
   npm run kit:update
   ```
   **"Kit 1.0.0 → 1.0.0.", "Changed or added: themes.ts.", "Now run npm run typecheck and npm test."** `src\kit\themes.ts` no longer has your line.
5. Run `npm test` again. **"Tests 536 passed".**

## 2. The app, as before (about 10 minutes)

6. Run:
   ```bash
   npm run trial:reset
   ```
   ```bash
   npm run trial
   ```
   **The app opens as usual, in Megalopolis.** In **Settings**, choose **Graphite**, then **Mask**, then **High Contrast**, then **Match system**: **each looks as it did before.** Choose **Megalopolis** again. Press **Ctrl+N**, import `a-1080p30.mp4` from `tests\fixtures\out`, drag it onto the timeline, and save the project anywhere as `Kit test`. Close the app and run `npm run trial` again. **Megalopolis is still chosen, and `Kit test` is in the recent projects.** Close the app, run `npm run trial:reset`, and delete `Kit test.pphant`.
7. Run:
   ```bash
   npm run pack
   ```
   Open `release\win-unpacked\PixelPhant Studio.exe`. **The app opens as usual, with your own settings.** Open **Help > About PixelPhantΩ Studio**: **version 3.3.0.** Change the theme, close the app and open it again: **the theme you chose is still there.** Put your theme back, and close the app.

Note anything that didn't match, with the step number. When you're happy, reply "commit 4c".
