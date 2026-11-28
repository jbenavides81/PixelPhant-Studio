# Manual test: stop 2a, several tracks

About 25 minutes, in trial mode. You'll add tracks, move clips between them, stack pictures, and mix two sound tracks. Use headphones or speakers for the sound steps.

Each step says what to do, then **what you should see**. If something doesn't match, note the step number and what you saw.

## What you agreed to for this stop

From [the Phase 2 plan](../Plan_Phase2.md) (section 2.1 and its questions), approved with "go" on 2026-11-24:

- **Up to 10 picture tracks and 10 sound tracks:** add, remove, rename and reorder them (question 2).
- **Each track's name, with Lock;** picture tracks also have Show or hide, and sound tracks Mute and Solo (section 2.1).
- **Pictures higher in the list are drawn over the ones below** (section 2.1).
- **A video's sound goes to the sound track with the same number:** a video on picture track 2 puts its sound on sound track 2, which is added if needed (question 3).
- **Dropping still never covers anything:** later clips move along, by the same amount on every track, locked tracks included, so nothing drifts out of sync (section 2.1).
- **The Mixer has a strip for every sound track,** each with pan, using the −3 dB pan law already approved in the mixing plan (section 2.1).
- **Keyboard:** Alt+Up and Alt+Down move clips between tracks; the track menu (Menu key or Shift+F10) adds, removes, renames and reorders; Alt+Up and Alt+Down on a track's name move the track (section 2.1).
- **The timeline scrolls up and down** when the tracks don't fit (section 2.1).

## Checklist

Tick these off as you go; the step numbers are below.

- [ ] Adding, renaming and undoing a rename (steps 2 and 3)
- [ ] The tracks scroll when they don't fit, with the ruler staying at the top (step 4)
- [ ] A video's sound goes with it to the track with the same number (steps 5 and 6)
- [ ] Alt+Up and Alt+Down move clips between tracks (step 7)
- [ ] The top track is drawn over the ones below; hiding a track shows what's under it (steps 9 and 10)
- [ ] Moving a track down and back up, from its menu and with Alt+Up (step 11)
- [ ] A fade-in on an upper track fades over the picture below, not from black (step 12)
- [ ] A locked track's clips can't be changed (steps 13 and 14)
- [ ] The Mixer has a strip, pan, mute and solo for each sound track (steps 16 to 18)
- [ ] Removing a track can be undone (step 19)
- [ ] Tracks survive saving and reopening (step 20)
- [ ] The export looks and sounds like the preview (step 21)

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

## 1. Tracks (about 5 minutes)

1. Press **Ctrl+N** and choose **1080p, 30 frames a second**. Press **Ctrl+I** and choose `a-1080p30.mp4`, `i-still.png`, `g-tone.wav` and `j-tone-loud.wav` from `tests\fixtures\out`. **Left of the timeline, the track names: Video 1 and Sound 1, each with its buttons.**
2. Click **Add track** (above the names) and choose **Add a video track**. **Video 2 appears above Video 1.** Add a sound track the same way. **Sound 2 appears below Sound 1.**
3. Double-click **Video 2**, type **Overlay**, and press **Enter**. **It's called Overlay.** Press **Ctrl+Z**. **It's Video 2 again.** Press **Ctrl+Y**.
4. Make the window smaller, or add tracks until they don't fit. **The tracks scroll up and down (Shift and the mouse wheel, or the scrollbar), the names scroll with them, and the ruler stays at the top.** Remove the extra tracks with **Ctrl+Z**.

## 2. Moving clips between tracks (about 5 minutes)

5. Drag `a-1080p30.mp4` onto **Video 1**, at the start. **Its sound comes too, on Sound 1.**
6. Drag the picture up onto **Overlay**. **The picture moves to Overlay, and its sound to Sound 2.** Press **Ctrl+Z**. **Both are back on track 1.**
7. Click the picture and press **Alt+Up arrow**. **Up to Overlay, with its sound on Sound 2.** Press **Alt+Down arrow**. **Back down.** Press **Alt+Down arrow** again. **A message says it can't move down a track.**
8. Drag `a-1080p30.mp4` up to **Overlay** again. Drag `i-still.png` onto **Video 1**, at the start.

## 3. Stacked pictures (about 5 minutes)

9. Click the timeline at about 0:01. **The preview shows `a` (Overlay is on top).**
10. Click the eye on **Overlay**'s name. **Its clips go faint, and the preview shows the still picture.** Click it again. **`a` is back.**
11. Right-click **Overlay** and choose **Move down**. **Overlay is now under Video 2, and the preview shows the still picture.** Press **Alt+Up arrow** while Overlay's name is selected (click it first). **It moves back up, and `a` shows again.**
12. Drag the fade handle on the top left of `a`'s picture to the right, about a second, and play from the start. **`a` fades in over the still picture, not from black.**

## 4. Locking (about 3 minutes)

13. Click the padlock on **Video 1**. **The track looks different and its clip has a dotted edge.** Try to drag the still picture. **"Video 1 is locked. Unlock it to change its clips." It doesn't move.**
14. Press **Ctrl+A**, then **Delete**. **Nothing on Video 1 is deleted.** Press **Ctrl+Z** if anything else was. Click the padlock again to unlock it.

## 5. Two sound tracks (about 5 minutes)

15. Drag `g-tone.wav` onto **Sound 1** after the other clips, and `j-tone-loud.wav` onto **Sound 2** straight after it.
16. Open the **Mixer** tab. **A strip for Sound 1 and one for Sound 2, each with a fader, Pan, Mute and Solo, and the Master.**
17. Play across the two tones. **Both meters move as their tone plays.** Drag **Sound 2**'s **Pan** all the way left. **"Left 100", and `j`'s tone is heard only on the left.** Double-click the pan. **"Centre".**
18. Click **Solo** on Sound 1 and play `j`'s part. **Silence.** Click it again. Click the speaker on **Sound 2**'s name (Mute). **Silence there too.** Click it again.

## 6. Removing a track, saving and exporting (about 5 minutes)

19. Right-click **Sound 2** and choose **Remove Sound 2 and its clips**. **They're gone, and the message says Ctrl+Z undoes it.** Press **Ctrl+Z**. **They're back.**
20. Press **Ctrl+S** and save the project. Close it, and open it again from **Recent projects**. **Every track, its name, the pan and the clips are as you left them.**
21. Press **Ctrl+E** and export. Play the file in Media Player. **The still picture with `a` over it, `a` fading in over the picture, then the two tones, as in the preview.**

Close the app, and run `npm run trial:reset`.

Note anything that didn't match, with the step number. When you're happy, reply "commit 2a".
