# Plan: an editor that fits small screens

**Status:** approved with "go" on 2026-11-30, with both recommendations: done in stop 4d.

This plan comes from the first runs of the GitHub checks (stop 4d). It isn't in the approved plans, so it needs its own "go". The owner asked for it on 2026-11-30: "Can you make the screen adaptive".

## What's wrong

GitHub's machines have a 1024 by 768 screen, as some laptops and projectors still do. The app lets its window be as small as 900 by 600, but in a window that size the editor doesn't fit:

- **The header** wraps onto two lines (the project's name, then Save project under it).
- **The tabs** (Project media, Explorer, Mixer, Scopes, Clip, Transitions, Titles) wrap onto three rows.
- **The timeline** keeps the height it has in a big window.
- **So the panel above the timeline is about 200 pixels tall.** The file lists in Project media and the Explorer tab shrink to nothing, and the notes under them sit on top of them. Clicks and drags land on the wrong thing.

13 of the whole-app tests fail on GitHub because of it, and I can make 9 of them fail on this PC in a window that size.

## What changes

The editor adapts to the window's size. In a big window (the app's first size, 1280 by 860, or larger) **nothing changes**. In a smaller one:

1. **The left-hand menu gets narrow.** It shows only its icons (Start, Project, Settings, About), with each name on hover and to screen readers, giving the editor about 170 pixels more width. The logo shows without its name.
2. **The header fits on one line.** Less space around it, and the line under the name ("Not saved yet.", or the file's place) moves into the name's tooltip. The words "Size and frame rate" go too (the list keeps its tooltip, and screen readers still hear the words).
3. **The tabs need fewer rows,** because the panel they're in gets wider (up to half the window instead of 38%). They still wrap rather than hide; no tab is ever out of sight.
4. **The timeline starts shorter.** Its default height and its limits follow the window's height, so the preview and the panels above it always keep at least about 300 pixels. If you had dragged it taller, it's shortened to fit, and grows back when the window is bigger again. The setting you chose isn't changed.
5. **Nothing ever sits on top of anything else.** When the panel above the timeline is still too short (Large text, say), it scrolls as a whole. Its lists always keep room for at least three rows: Project media shows every row and the panel scrolls; the Explorer tab's list, which can be long, scrolls on its own, so its Add button stays in view.

"Small" means the inside of the window is narrower than 1180 pixels or shorter than 760 (in Windows' own pixels, so it also works with display scaling). The app's first window, 1280 by 860, is 1266 by 797 inside, so it isn't small; a maximized window on a 1366 by 768 laptop is. The change is instant when you resize the window or maximize it.

## What doesn't change

- Everything you can do, and every keyboard shortcut.
- The style rules: Inter, the theme colours, nothing smaller than 13 px.
- The project file and the settings file.

## The speed checks on GitHub (already agreed)

GitHub's machines have no graphics card, so playback and export there can't reach the speed targets set for one. On GitHub, the 7 tests that check speed still check everything else, and only skip the speed figures, with a note saying why. The export speed test makes a 1-minute export there instead of a 10-minute one, and checks it's whole. On a PC with a graphics card they check speed as before.

## Checks

- **Every whole-app test also passes in a 1024 by 728 window** on this PC (`PIXELPHANT_TEST_SCREEN=1024x728`), as well as at the usual size, on the development build and the packaged app.
- **A new whole-app test** checks, in a small window, at every text size: the header is on one line, no two controls overlap, the lists show at least three rows, and the panel scrolls when it needs to. It also checks that a big window looks as it does today.
- **Screenshots** of every screen in every theme, at both sizes, for you to look at.
- **On GitHub:** the checks pass on the pull request.

## Questions for you

1. **Is the narrow menu all right?** Icons only, with the names on hover, in small windows.
   _I recommend yes: it's the biggest gain, and the menu has only four items._
2. **Where does it go?** Into stop 4d with no new version, as the decoding fix did, so 4e's release (3.4.0) carries both.
   _I recommend yes._
