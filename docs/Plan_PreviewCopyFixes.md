# Plan: stopping preview copies, and finding captions

Status: approved with "go" on 2026-12-03, and done in 4d. Found by the owner while testing 4d.

## What the owner found

1. A preview copy kept being made after its file was removed from Project media. When the file was added back, the copy carried on from where it was.
2. There's no way to stop a preview copy once it has started.
3. Dropping the file on the timeline while its copy was being made sometimes did nothing.
4. It isn't clear how to add captions.

## What's behind each one

1. **Removing doesn't stop the copy.** The app can already stop a copy: it does so when the cache is cleared. Removing a file from the project just doesn't ask it to. Copies are kept by the file's content, not by its place in the list, so the file added back showed the same copy, still going.
2. **No Stop button.** The row shows "Making a preview copy… 5%" with nothing to click.
3. **Dropping during a copy.** I couldn't make it fail. Drops worked 16 times out of 16 while copies were being made, including after removing the file and adding it back. But the test files are only a few seconds long, so their copies finish within seconds, unlike real footage. Two possible causes:
   - The row can't be dragged until the file has been checked. While the graphics card is busy, that check takes longer after the file is added back.
   - Some drops are turned down without a message.
4. **Captions are hard to find.** The ways in are:
   - Ctrl+Shift+K types a caption at the playhead.
   - File > Import captions (Ctrl+Shift+I).
   - Right-click a track's name > Make captions from speech.
   - Right-click a sound clip > Make captions from this clip's speech.

   Only Import is in the File menu, and nothing on screen points to the others.

## The changes

1. **Removing a file stops its copy,** whether the copy is being made or waiting its turn. If the file is still in the project under another row, its copy carries on. Adding the file back starts a fresh copy (for 4K footage) or offers the button again.
2. **A Stop button** sits next to "Making a preview copy… 5%" and "waiting to be made". It stops the copy straight away and deletes the part made so far from the cache. The row then offers **Make preview copy** again. Stopping one copy doesn't stop the others: the next in line starts. A 4K file whose copy was stopped doesn't start a new one by itself until the project is opened again.
3. **Dropping during a copy:**
   - A file still being checked shows "Checking…" on its row, and its tooltip says it can be dragged once that's done. Right now, it just looks dimmed.
   - Every drop that's turned down gets a message saying why.
   - A new test file, 40 seconds of 4K footage (`x-4k30-long.mp4`), made by the fixtures script (2 minutes would make the test files several minutes slower to make on GitHub, and 40 seconds is plenty), so a copy runs long enough to test against. With it, a test that drops the file on the timeline 10 times while its copy is made, and once more after removing it and adding it back.

   If that test finds the real cause, I'll fix it and tell you what it was.
4. **Captions in the menus:** a new **Captions** menu in the menu bar, between Edit and Help:
   - Add a caption (Ctrl+Shift+K)
   - Import captions… (Ctrl+Shift+I, moved from File)
   - Make captions from speech… (on the selected sound clip, or else on all the sound)
   - Export captions… (Ctrl+Shift+E, moved from File)

   An empty timeline's hint gets one more line: "Captions: the Captions menu."

## Tests

- **Unit tests:** removing a file takes its copy out of the queue; stopping one copy lets the next start; a stopped copy leaves nothing in the cache.
- **Whole-app tests:**
  - Stop during a copy: the row offers Make preview copy again and the cache has no part-made file.
  - Remove during a copy: the copy stops, and adding the file back starts afresh.
  - The drop test above.
  - Each Captions menu item does what it says.
- The whole set at both sizes, on the development build and the packaged app, as before.
- README, Roadmap and the 4d manual test updated, with steps for you to try each one.

## Version

Part of 4d, with no new version: these are fixes found while testing it. One commit, pushed to `phase-4`, as with the small-window work.
