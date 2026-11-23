# Plan: mixing and envelopes

_2026-11-22, at the owner's request after stop 1c. **Approved by the owner with "go" on 2026-11-22**, with every recommended answer below. Step A was built in stop 1c; step B is stop 1c2; steps C and D go into the Phase 2 plan; step E gets its own plan later._

## Why

The owner noticed the preview was louder than expected, and asked for a mixer and envelope control for fades, volume, compositing and other mixing, for both sound and picture.

Right now every clip plays at its file's own level, straight to the speakers. There is no level control anywhere, not even for the preview. That's why loud footage sounds loud.

## What it adds

**1. Preview volume** (not part of the project)
- A volume slider next to the timecode, and a mute button. It changes only what you hear while editing, never the export.
- It's remembered in Settings.

**2. The mixer**
- A **Mixer** tab next to Project media and Explorer. It has a strip for each sound track and a master strip, each with:
  - a level fader, in decibels (dB); 0 dB leaves the sound as it is;
  - mute and solo;
  - a meter showing how loud the sound is as it plays, turning to the warning colour when it's too loud (clipping), with a peak marker that holds for a moment.
- Faders can be dragged, or nudged with the arrow keys once focused.

**3. Clip levels and fades**
- **Volume:** each sound clip has a level, set by dragging a line across the clip up or down. The line is a "gain line", as in other editors.
- **Fades:** fade handles on a clip's top corners, dragged in to fade sound in or out. Picture clips get the same handles to fade from or to black.
- **Fade shapes:** a few curves, chosen by right-clicking the fade: linear, smooth, fast and slow.
- **Normalize:** one command raises or lowers a clip so its loudest point is at a chosen level (−1 dB by default).

**4. Envelopes**
Envelopes are lines across a clip with points you add and drag, so a value changes over time.
- **Sound:** volume and pan (left to right).
- **Picture:** opacity (how see-through the clip is).
- **Editing them:** double-click a line to add a point, drag a point to move it, and press Delete to remove the selected point. Moving or trimming a clip takes its envelope points with it.
- **Keyboard:** Tab moves to the next point, the arrows move it, and Insert adds a point at the playhead.

**5. Compositing** (needs several video tracks, Phase 2)
- Each video track's picture is laid over the ones below. Each track has an opacity, and a blend mode: normal, add, multiply or screen.
- Opacity envelopes on clips work on top of the track's opacity.

**6. Later sound effects** (Phase 2 or after, its own decision)
- EQ (bass and treble), a compressor, and noise reduction. Not part of this plan's first steps.

## How it works

**Sound**
- Each clip plays through its own gain and pan, then its track's fader, then the master fader. All of these are built into Chromium's sound engine (the Web Audio API).
- Envelopes and fades become scheduled ramps on those gains, so they're smooth to the sample, not stepped per frame.

**The export does exactly the same.** It uses the same mixing code in an offline render, which runs as fast as the processor can. That way what you hear in the preview is what you get in the file.

**Meters** read the level after the master fader, and show it in dB (peak).

**Picture:** opacity and fades are drawn with the canvas's opacity setting (`globalAlpha`), and blend modes with its blend setting (`globalCompositeOperation`). Both are done by the graphics card.

_Needs verification:_ whether three or more 4K tracks with blending stay smooth this way on the RX 7900 XTX. If they don't, a WebGL drawing path is the fallback. It's built into Chromium, so no new package is needed.

**The project file:** format version 2 adds the following. A version 1 project opens unchanged, with all of them at their defaults, and a test checks this.
- each clip's gain, fades and envelopes, with points stored as (frame, value);
- each track's level, pan, mute, solo, opacity and blend mode;
- the master level.

**Undo:** every change is undoable. A fader dragged in one movement counts as one step.

**No new packages.** Everything above is built into Electron.

## Suggested order

| Step | What | When |
|---|---|---|
| A | Preview volume and mute | **Done in stop 1c** (the owner said yes to question 1) |
| B | Mixer (track and master faders, mute, solo, meters), clip volume, sound and picture fades, normalize | **Built in stop 1c2: levels and fades** (v0.4.0), before export (1e), so exports include it |
| C | Envelopes with points (volume, pan, opacity) | Phase 2, with several tracks |
| D | Compositing: track opacity and blend modes | Phase 2, with several video tracks |
| E | Sound effects (EQ, compressor, noise reduction) | Its own plan, later |

Each step ends with the usual checks (build prompt, section 6), plus these:
- **Levels:** levels measured from the export match what was set, within 0.1 dB.
- **Fades:** a fade-in starts silent and ends at full level, on the exact frames it should.
- **Same as the preview:** the export's mix matches the preview's.
- **Envelopes:** they move and trim with their clips, and every change undoes.
- **Old projects:** version 1 projects still open.

## Questions for the owner (answered: every recommendation accepted)

1. **Preview volume now?** _Answered: yes, built in stop 1c._ Should the preview volume and mute (step A) go into stop 1c before it's committed? _Recommended: yes. It's small, and it fixes "too loud" straight away without changing any project._
2. **Where do levels and fades go?** _Recommended: a new stop 1c2 (step B) before autosave (1d) and export (1e), so the first exports already include levels and fades. Envelopes with points and compositing stay in Phase 2, where several tracks make them useful._
3. **Units:** _Recommended: decibels, from silent (−∞) to +12 dB, with 0 dB as the default for everything. A double-click on a fader resets it to 0 dB._
4. **Fade shapes:** _Recommended: smooth by default, with linear, fast and slow as choices, as in VEGAS._
5. **Meters:** _Recommended: peak meters with a short peak hold and a warning colour above −1 dB. A loudness meter (LUFS) for online platforms can come later._
6. **Pan law** (how loud a centred sound is compared with one panned to a side): _Recommended: −3 dB at the centre, the common default._
