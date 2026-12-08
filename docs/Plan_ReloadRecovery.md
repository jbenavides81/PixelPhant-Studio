# Plan: work lost when trial mode's window started over

_2026-12-06, found by the owner while testing 4e. **Approved with "go" on 2026-12-06,** folded into 3.4.0 (question 1)._

## What happened

In trial mode, you added a clip (`2026-11-21 15-55-05.mkv`, 1 GB) and chose **Make captions from speech**, then pressed play. The window went back to Start, and your work wasn't offered for recovery.

## Why

Two separate problems, one after the other.

**1. Trial mode's window reloaded itself.** It wasn't a crash. Trial mode runs the app from a development server, which prepares each library the first time it's used. The speech library is only used once you make captions. At 10:57:18 the terminal shows the server preparing it ("dependency optimized: @huggingface/transformers"), then "reloading". The server restarted the whole window to use it.
- **This happens only in trial mode** (`npm run trial`), and only the first time captions are made after the packages change. The 3.4.0 version change counted as a change. The installed app has no development server, and nothing in it can reload the window, so your testers can't hit this.

**2. The recovery copy was hidden, then deleted.** Autosave had written a copy of your project. But the app treats copies written during the current run as its own. It doesn't offer them on Start while still running, because it assumes the window is still showing that project. After the reload the window wasn't showing it any more, so Start didn't list the copy. When you closed the app, it removed "its own" copies, as it does after a normal close. That deleted the only copy of your work.
- **This could happen in the installed app too,** wherever the window starts over without the app closing. Trial mode's reload is the only way today, but recovery shouldn't depend on that.

## The fix

1. **Trial mode prepares the speech library before the window opens,** so the development server never needs to reload partway through. (One line in `electron.vite.config.ts`: `optimizeDeps.include`.)
2. **When the window starts over, its copies are handed back.** The app notices the window loading again while the app is still running. It then stops treating that run's copies as its own, so Start offers them under **Recover**. Closing the app leaves them alone.
3. **The first copy is written sooner.** Today a new project's first copy waits up to a minute. It would be written as soon as the first file is added, and again just before captions from speech starts, since that's long and uses a lot of memory.

## A check I'll do, but can't promise

With your clip in the packaged app, I'll make captions from speech while it plays, and watch the memory. The terminal points to the reload, not a crash. But a 1 GB clip and the speech model together are large, and I'd rather know. If it does crash, I'll tell you what I find before changing anything for it.

## Required checks

- A whole-app test: add a file, reload the window, and check Start offers **Recover** with the file in it. Recover it, and check the project is back.
- The same test, closing the app after the reload instead: the copy is still there at the next start.
- A whole-app test that the first copy is written right after the first file is added, without waiting a minute.
- A unit test for handing copies back.
- Every existing recovery test still passes, including "closing normally removes the copy".
- The usual checks: typecheck, unit tests, and whole-app tests on the development build and the packaged app, at both sizes.

Fix version: **3.4.1**, after 3.4.0 is published. Or, if you'd rather, folded into 3.4.0 before it's published (question 1).

## Questions

1. **3.4.0 or 3.4.1?** Put the fix into 3.4.0 (it isn't published yet), or keep 3.4.0 as tested and make this 3.4.1?
   _I recommend putting it into 3.4.0. It's a loss-of-work bug, the release isn't out yet, and your testers would get the fix from the start._

Say "go" to accept, or answer the question.
