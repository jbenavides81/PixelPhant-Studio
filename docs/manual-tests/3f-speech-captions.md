# Manual test: stop 3f, captions from speech

About 25 minutes, in trial mode. You'll make captions from the spoken test sentences, from the whole mix and from one clip, cancel one halfway, and check the captions' words and times. Then, if you like, you'll try it on a video of your own (it stays on your PC; nothing is sent anywhere).

Each step says what to do, then **what you should see**. If something doesn't match, note the step number and what you saw.

## What you agreed to for this stop

From [the Phase 3 plan](../Plan_Phase3.md) (section 4, and section 10, questions 10 and 11), approved with "go" on 2026-11-28, and the packages approved with "Yes, go" on 2026-11-29:

- **Make captions from speech** (in the caption track's menu, or a sound clip's menu) listens to the sound and writes captions onto a new caption track.
- **It listens to the timeline's mix** (what you hear) **or one clip**, chosen when it starts.
- **Language:** found by itself, or chosen from a list.
- **Words are grouped into captions** of up to two lines of 42 letters and at most 7 seconds, breaking at pauses and sentence ends.
- **A progress bar and Cancel.** It runs while you keep working, and never stops the preview.
- **Everything runs on this PC.** Nothing is sent anywhere.
- **The engine:** Transformers.js and ONNX Runtime Web, with Whisper base shipped with the installer. Measured first on this PC; you approved the packages after seeing the measurements.
- **The model comes from a build script** (`npm run models`), checked against its checksums, not kept in the repo.

My decisions, within the plan:

- **The processor, not the graphics card** (a change from the plan's "on the graphics card"): it was just as fast when measured, the model is half the size, and the graphics card stays free for the preview. It uses up to 8 threads, half of this PC's.
- **To use several threads, the app's window is now "cross-origin isolated"** (my decision): it can't load anything from another origin, which it never did anyway. One thread would take twice as long.
- **The menu item is in every track's menu,** next to Import captions, not only a caption track's (my decision: you may not have a caption track yet). In a sound clip's menu it's **Make captions from this clip's speech**; a video clip with linked sound offers it too, for its sound.
- **The new track is called "From speech"**, set to the language heard (my decision).
- **Caption times come from the sound itself:** each caption starts where the speech starts and ends where it stops, not where the model guessed (the model's own ends were often 1 to 2 seconds late). A caption shorter than a second is made a second long where there's room (my decision).
- **The progress strip sits above the timeline's toolbar** (my decision), with the stage (gathering the sound, starting, listening), how much is done, and Cancel.
- **Only one at a time;** a second asks you to wait or cancel first (my decision).
- **Sounds the model writes in brackets,** such as "[Music]", are left out (my decision).

## Checklist

Tick these off as you go; the step numbers are below.

- [ ] Make captions from speech, in a track's menu, with its window (steps 2 and 3)
- [ ] The progress strip, and working while it runs (step 4)
- [ ] The captions' words and times match the speech (steps 5 and 6)
- [ ] One step to undo (step 7)
- [ ] One clip only, from its menu, with a language chosen (steps 8 and 9)
- [ ] Cancel stops it straight away, and nothing is added (step 10)
- [ ] Only one at a time (step 11)
- [ ] With no sound on the timeline, it can't start (step 12)
- [ ] Your own video, if you like (step 13)

## Setup

In a terminal in the `PixelPhant-Studio` folder:

```bash
npm run models
```
```bash
npm run fixtures
```
```bash
npm run trial:reset
```
```bash
npm run trial
```

`npm run models` says the speech model is already there and correct (it's 77 MB; it only downloads if it's missing).

1. Press **Ctrl+N** and choose **1080p, 30 frames a second**. Press **Ctrl+I**, choose `w-speech.wav` and `g-tone.wav` from `tests\fixtures\out`, and drag `w-speech.wav` onto the start of **Sound 1**. Play the first few seconds: **a man's voice says "The morning light came slowly over the hills behind the old farm."** There are 8 sentences in all, 34 seconds, in two voices.

## 1. Captions from the mix (about 8 minutes)

2. Right-click **Sound 1** (its name, at the left of the timeline). **The menu has "Make captions from speech…", under "Import captions…".** Click it.
3. **A window, "Make captions from speech":**
   - "It all happens on this PC: nothing is sent anywhere";
   - **Listen to:** only **The timeline's mix (what you hear)**, chosen;
   - "0:34 of sound. It takes about a minute, and you can keep working meanwhile.";
   - **Spoken in:** **Find it by itself**;
   - a note that speech to text makes mistakes, especially with names.

   Click **Start**.
4. **The window closes, and a strip appears above the timeline's toolbar:** "Making captions from speech. Gathering the sound…", then "Starting speech to text…", then "Listening: 0:00 of 0:34", counting up, with a bar and **Cancel**. While it works, press **Space** to play: **the preview plays smoothly.** Press **Space** again to stop. It's done in about 10 seconds.
5. **The strip goes, and a message says "Made 8 captions from speech, in English, on a new caption track, From speech. Check them: …"** A caption track **From speech** is below the sound tracks, with 8 captions. Right-click its name and choose **Caption style and language…**: **the language is English.**
6. Click each caption in turn and read it in the Clip tab. **The words are the sentences said**, perhaps with a small mistake. Check the first three against the times below (the Clip tab shows each caption's start and end):

   | Caption | Starts | Ends |
   |---|---|---|
   | "The morning light came slowly over the hills behind the old farm." | 00:00:01:00 | 00:00:04:10 |
   | "She opened the window and listened to the birds in the garden." | 00:00:05:04 | 00:00:07:24 |
   | "A small boat was moving across the lake toward the wooden pier." | 00:00:09:03 | 00:00:12:04 |

   **Each is within a frame or so of these times.** Each caption is on two lines of no more than 42 letters. **Most have a reading speed mark:** Windows' test voices speak a little faster than most people read (about 21 letters a second, where 20 is the limit), and the mark says so; nothing is changed for you. Play from the start: **each caption appears as its sentence starts and goes as it ends.**
7. Press **Ctrl+Z** once. **The From speech track and its captions are gone; nothing else changed.**

## 2. One clip, and Cancel (about 7 minutes)

8. Right-click **Sound 1**'s name and choose **Add a sound track**. Drag `g-tone.wav` onto the start of **Sound 2**, then drag the `w-speech.wav` clip on Sound 1 to start at 3 seconds. Play: **you hear the speech with a steady tone under it for the first 3 seconds.**
9. Right-click the `w-speech.wav` clip and choose **Make captions from this clip's speech…**. **Listen to now offers "Only this clip, w-speech.wav", chosen.** Set **Spoken in** to **English** and click **Start**. **8 captions again, now 3 seconds later on the timeline** (the first starts at 00:00:04:00), and the message says English. Press **Ctrl+Z**.
10. Open **Make captions from speech** again, from either menu, and click **Start**. As soon as the strip says **Listening**, click **Cancel**. **The strip goes at once, and the message says "Stopped making captions from speech. Nothing was added."** Wait a few seconds: **no caption track appears.** Press **Ctrl+Z**: **it undoes the clip move from step 8, not anything from speech.** Press **Ctrl+Y** to put it back.
11. Start it again, and while the strip shows, right-click a track's name and choose **Make captions from speech…** once more. **A message says captions are already being made, to wait or cancel first.** Click **Cancel** on the strip.
12. Press **Ctrl+N** for a new project (choose not to save). Right-click **Sound 1**'s name: **Make captions from speech… is greyed out**, because there's no sound on the timeline.

## 3. Your own video (optional, about 5 minutes)

13. If you have a short video with someone speaking clearly (a phone video is fine), import it, drag it onto the timeline, and make captions from speech with **Find it by itself**. **The captions follow what's said, with the language found.** Expect some mistakes with names, and numbers written as digits. The video and its sound are only read: nothing about it leaves your PC.

Close the app, and run `npm run trial:reset`.

Note anything that didn't match, with the step number. When you're happy, reply "commit 3f".
