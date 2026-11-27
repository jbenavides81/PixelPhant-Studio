# Manual test: stop 2f, speed changes

About 20 minutes, in trial mode. You'll change clips' speed in the Clip tab and by stretching them, and listen to the sound keep (or not keep) its pitch and stay in sync. Use headphones or speakers.

Each step says what to do, then **what you should see**. If something doesn't match, note the step number and what you saw.

## What you agreed to for this stop

From [the Phase 2 plan](../Plan_Phase2.md) (section 2.6 and its questions), approved with "go" on 2026-11-24, and my report on this stop:

- **Speeds from 25% to 400%** (question 7).
- **Set in the Clip tab, or by Ctrl+Alt-dragging a clip's end,** which stretches it (question 7).
- **The sound keeps its pitch by default,** so voices don't sound high or low, and a box turns that off (section 2.6).
- **Each timeline frame shows the source frame nearest to it** (section 2.6).
- **A video's sound changes speed with its picture, and they stay in sync** (section 2.6).
- **No reverse playback or smooth speed ramps** in this plan; they can have their own plan later (question 7).
- **Slower makes the clip longer and the clips after it move along; faster makes it shorter and leaves a gap** (my decision, like a drop: nothing is ever covered).
- **The clip keeps showing the same part of its file** when its speed changes (my decision).
- **Fades and envelope points stretch with the clip** (my decision).
- **Pictures and titles have no speed,** since they have no time of their own (my decision).
- **A short, sharp sound (a clap) can be heard up to about 20 ms early or late** at another speed while keeping its pitch: less than a frame. That's how pitch-keeping works (my report).

## Checklist

Tick these off as you go; the step numbers are below.

- [ ] Speed 50% in the Clip tab: twice as long, the sound too, the next clip moves along (step 3)
- [ ] It plays in slow motion with the sound at the same pitch (step 4)
- [ ] Unticking Keep the sound's pitch makes it lower (step 5)
- [ ] 200%: half as long, a gap after it, sound faster at the same pitch (step 6)
- [ ] Ctrl+Alt-dragging the end stretches it and changes its speed (step 7)
- [ ] Undo puts the speed back in one step (step 8)
- [ ] The speed mark on the clip (steps 3 and 6)
- [ ] A sound clip on its own can change speed (step 9)
- [ ] Pictures and titles can't (step 10)
- [ ] The beeps stay in sync with the picture (step 11)
- [ ] Speeds survive saving and reopening (step 12)
- [ ] The export sounds and looks like the preview (step 13)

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

1. Press **Ctrl+N** and choose **1080p, 30 frames a second**. Press **Ctrl+I** and choose `a-1080p30.mp4`, `n-beeps.mp4`, `m-tone-1k.wav` and `i-still.png` from `tests\fixtures\out`.
2. Drag `a-1080p30.mp4` onto **Video 1** at the start, and `n-beeps.mp4` straight after it.

## 1. In the Clip tab (about 8 minutes)

3. Click `a`'s picture clip and open the **Clip** tab. Under **Speed**, type `50` and press **Tab**. **The clip and its sound get twice as long; `n-beeps` moves along to after it. Both of `a`'s clips show "50%".**
4. Play `a` from the start. **The numbers count up half as fast, and the tone sounds the same as before, only longer.**
5. Untick **Keep the sound's pitch**, and play it again. **The tone is an octave lower.** Tick it again.
6. Type `200` into Speed. **The clip is now half as long as at first, with a gap after it; it shows "200%". The tone plays at the same pitch, faster.**
7. Hold **Ctrl+Alt** and drag `a`'s end to the right, making it about twice as long. **While you drag, it stretches; let go and a message says the new speed, about 100%.**
8. Press **Ctrl+Z**. **Back to 200% in one step.** Press **Ctrl+Z** until `a` is at 100% again.
9. Drag `m-tone-1k.wav` onto **Sound 1** after the video's sound, click it, and open the **Clip** tab. **It has Speed and Keep the sound's pitch, on their own.** Set it to 50% and play it. **The same pitch, twice as long.**
10. Drag `i-still.png` onto **Video 1**, click it, and open the **Clip** tab. **No Speed for a picture.** Add a title with **Ctrl+Shift+T**. **No Speed for a title either.** Hold Ctrl+Alt and drag the picture's end. **A message says pictures and titles have no speed.**

## 2. Sync, saving and exporting (about 8 minutes)

11. Set `n-beeps` to 50%, and play it. **Each beep comes just as the frame number reaches a whole second of the file (6000, 6030, 6060 and so on), now every two seconds.** Set it to 200%, and play it. **Beeps twice a second, still with those numbers.**
12. Press **Ctrl+S** and save, close the project and open it again. **Every clip's speed and pitch setting is as you left it.**
13. Press **Ctrl+E** and export. Play the file. **The slow and fast parts look and sound as in the preview, the beeps in step with the numbers.**

Close the app, and run `npm run trial:reset`.

Note anything that didn't match, with the step number. When you're happy, reply "commit 2f".
