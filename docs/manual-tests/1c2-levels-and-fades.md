# Manual test: stop 1c2, levels and fades

About 30 minutes. Everything runs in **trial mode**, so your real settings are never touched. Step 22 uses one of your own videos; it's only read, never changed, and never added to the repo.

Each step says what to do, then **what you should see**. If something doesn't match, note the step number and what you saw.

Use headphones or speakers at a comfortable level: some steps make the sound louder.

## Setup

Do these first, in a terminal in the `PixelPhant-Studio` folder.

A. Make the test media again, because this stop adds a louder tone, `j-tone-loud.wav`:
```bash
npm run fixtures
```
B. Start from clean trial data, then start trial mode:
```bash
npm run trial:reset
```
```bash
npm run trial
```
C. Press **Ctrl+N** and create a **1080p, 30 frames a second** project. Press **Ctrl+I** and import `a-1080p30.mp4`, `g-tone.wav` and `j-tone-loud.wav` from `tests\fixtures\out`.

## The Mixer

1. Drag `g-tone.wav` onto the **Sound** track at the start. Click the **Mixer** tab (next to Explorer). **Two strips: Sound and Master. Each has a meter, a fader at 0.0 dB, and "Peak –". Sound also has Mute and Solo. Under them, a note says the faders change the project, and points to the preview volume for turning down only what you hear.**
2. Press **Home**, then **Space**. **You hear the tone. Both meters rise to about two thirds of the way up, and "Peak" shows about −14.0 dB.**
3. While it plays, drag the **Master** fader down. **The tone gets quieter at once, with no click or restart, and the value shows the level, for example −10.0 dB. The Master meter drops; the Sound meter doesn't (it's before the master).**
4. Press **Space** to stop. Press **Ctrl+Z** once. **The Master fader goes all the way back to 0.0 dB: the whole drag was one step.**
5. Click the Master fader, then press **Down arrow** a few times. **It moves 0.5 dB a step.** Press **Home**. **It says Silent.** Double-click the fader. **Back to 0.0 dB.**
6. Click the preview picture, press **Space** to play, and click **Mute** on Sound. **The tone stops, the button is highlighted, and the meters drop to the bottom, but playback carries on.** Click **Mute** again. **The tone is back.**
7. Drag the **Sound** fader up to the top (+12 dB) and play. **It's louder, and the meters turn to the warning colour once the peak is above −1 dB.** Double-click the fader to reset it.
8. Turn the **preview volume** (right of the timecode) down to 30%. Play. **You hear it quieter, but the meters show the same peak as before (about −14.0 dB): the preview volume isn't part of the mix.** Set it back to 100%.

## Clip levels

9. Press **Escape**. Point at the line near the top of the `g-tone.wav` clip. **The pointer becomes an up-down arrow.** Drag the line down. **The level shows on the clip as you drag, for example −8.4 dB.** Let go and play. **The tone is quieter.**
10. Click the clip, then press **Ctrl+Up arrow** three times. **A message says the clip level each time, going up 1 dB a step.** Press **Ctrl+Z** a few times until the line is back at the top quarter (0 dB).
11. Drag `j-tone-loud.wav` onto the Sound track after `g-tone.wav`. Right-click it and choose **Normalize (loudest point at −1.0 dB)**. **"Measuring the loudest point…", then "Normalized…". The clip's line moves up: its level is +5.0 dB (point at the clip to check it in its description, or play it and watch the meter peak at about −1.0 dB).**
12. Right-click it again and choose **Reset the level to 0 dB**. **The line goes back.**

## Fades

13. Drag `a-1080p30.mp4` onto the Video track after the two tones. **Its picture and its sound each have two small squares on their top corners: the fade handles.**
14. Drag the picture's **left** handle to the right, about a second. **A curve shades the start of both the picture and the sound clip, and the clip shows "Fade in 1.00 s (30 frames)" while you drag.**
15. Put the playhead at the clip's first frame. **The picture is black.** Press **Right arrow** step by step. **It gets brighter each frame, and is as normal 30 frames in.** Play across it. **The sound fades in with the picture.**
16. Click the clip, put the playhead about a second before its end, and press **Shift+]**. **A fade-out appears from the playhead to the end, on picture and sound.** Go to its last frame. **Black.**
17. Right-click the clip. **The clip menu shows Fade in shape (Smooth, chosen) and Fade out shape.** Choose **Fast** under Fade in shape. **The curve on the clip changes shape.**
18. Keyboard: press **Tab** until the clip has the focus outline, then **Shift+F10** (or the Menu key). **The menu opens with the first choice focused.** Use **Down arrow** to reach **Slow** under Fade out shape and press **Enter**. Open it again and press **Escape**. **It closes.**
19. Trim the clip's end in by a few seconds (drag its right edge). **The fade-out stays the same length and moves with the end.** Split the clip in the middle (**S**). **The first half keeps the fade-in, the second half keeps the fade-out.**
20. Right-click the first half and choose **Remove fades**. **Its fade is gone.** Press **Ctrl+Z** repeatedly. **Each change is undone in order, back to no fades.**

## Saving, and your files

21. Make a fade and a level change, then press **Ctrl+S** and save as `Test 1c2.pphant` in a test folder. Press **Ctrl+W**, then open it from Recent projects. **The fades, the clip levels and the Mixer faders are as you left them.**
22. Drag one of your own videos onto the timeline, give it a fade-in and a fade-out, and play across them. **The picture fades from and to black, and the sound fades with it, smoothly.**
23. Open a project you saved with stop 1c (if you have one). **It opens as before, with every level at 0 dB and no fades.**
24. Press **F1**. **The list has a "Levels and fades" group with the new keys.** Press **Escape**.

## The ruler and the timeline's height

25. Look at the ruler above the tracks. **The times are short (`0:00`, `0:02`…) on a row of their own, centred over tall tick marks, with short tick marks between them. No two labels touch.** Press **=** several times. **Labels never touch. Zoomed far in, the marks between seconds show frames, like `15f`.** Press **\\** to fit the whole timeline again.
26. Find the bar between the preview and the timeline (a small grip in the middle). Point at it. **The pointer becomes an up-down arrow and the line lights up.** Drag it up. **The timeline gets taller, the preview smaller, and the tracks grow (up to twice their size).** Drag a fade handle and a level line. **They still work, and are bigger targets.**
27. Click the bar (or **Tab** to it) and press **Up arrow** a few times, then **Home**, then **End**. **Each press moves it; Home makes the timeline as tall as it goes, End puts it back to its usual height.**
28. Make it taller again, close the app, start it again (`npm run trial`), and open a project. **The timeline is the same height.** Double-click the bar. **It goes back to its usual height.**

## Finish

29. Close the app. Run `npm run trial:reset` if you want to delete the trial data. Delete your test folder if you like.
