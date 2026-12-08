# PixelPhantΩ Studio

An open-source, offline video editor for Windows. A BC6 app.

- **Offline.** It never connects to the internet. Tests check that it makes no network requests at all.
- **Your footage is never changed.** A project only points at your video, sound and picture files, and every export is a new file.
- **Plain words.** Menus and messages say what they mean.

**Version 3.4.0:** a layered video editor with colour and captions, keeping backups of your projects and rendering from the command line, now published on GitHub with checksums for every download. Bring in your footage, cut it on a timeline of up to 10 video and 10 sound tracks, place and crop pictures anywhere in the frame, draw volume, pan and opacity envelopes, crossfade between clips with five transitions, add titles, change a clip's speed with the sound's pitch kept, adjust each clip's colour or give it a LUT and judge it on scopes, import or type captions, or make them from speech on your PC, and export an MP4 or a WebM, with the captions burned in or as a file beside it. 4K footage gets small preview copies, so it edits smoothly. What changed in each version is in [CHANGELOG.md](CHANGELOG.md), and what comes next in [docs/Roadmap.md](docs/Roadmap.md).

## What it does

### Projects

- **New project** asks for the size and frame rate: 720p, 1080p, 4K or vertical (1080 × 1920), at 24, 25, 29.97, 30 or 60 frames a second. You can change them later in the editor.
- **Save** (Ctrl+S), **Save as** (Ctrl+Shift+S) and **Open** (Ctrl+O). Projects are `.pphant` files.
- The Start screen lists your **recent projects**. Settings can clear the list or turn it off.

### Media

- **Import media** (Ctrl+I), or drag files in from Windows' File Explorer.
- Or use the built-in **Explorer** tab, which shows your folders and previews a file before you add it.
- **Project media** shows each file's thumbnail or waveform, length, size, frame rate and format.
- **Video:** MP4, MOV, M4V, WebM and MKV, with H.264, HEVC (including 10-bit), VP9 or AV1, up to 4K.
- **Sound:** WAV, MP3, M4A and AAC, Ogg, Opus and FLAC.
- **Pictures:** PNG, JPEG, WebP, GIF and BMP.
- Formats it can't play yet, such as ProRes, get a plain message naming the format.
- Damaged files get a plain message too, and the app keeps working.
- If a file is moved or deleted, it shows as **offline**, and **Find file** links it again. A clip is never dropped silently.

### The timeline

- **Up to 10 video tracks and 10 sound tracks.** A new project has one of each; **Add track** (above the track names) adds more.
- **Pictures stack up:** a higher video track is drawn over the ones below. A fade on a higher track fades to the tracks below it; on Video 1, to black.
- **Each track's name** can be changed (double-click it, or F2). Each has **Lock** (its clips can't be changed), and video tracks have **Hide** (left out of the preview and the export). Sound tracks have **Mute** and **Solo**.
- **The track menu** (right-click a track's name) renames, moves a track up or down, adds tracks and removes one. Removing a track removes its clips, and can be undone.
- Drag clips onto any track from Project media, the Explorer tab or File Explorer. A video's own sound comes with it, linked, on the sound track with the same number (Video 2's sound goes on Sound 2, which is added if needed); you can unlink it.
- **Drag a clip up or down** to move it to another track (or Alt+Up and Alt+Down). Its sound goes to the sound track with the same number.
- Move clips, trim either end, split (S), delete, and delete while closing the gap.
- Dropping a clip onto another never covers it: the later clips move along to make room, on every track (locked ones too), so nothing drifts out of sync. Every drag shows where it will land before you let go.
- Snapping and zoom.
- Undo and redo for every edit, up to 200 steps.
- The ruler shows short times, such as `0:05`, `1:30`, and `15f` (frames) when zoomed in.
- On a tall window (such as a maximized one on a 1080p screen), the timeline starts with room for two video tracks and two sound tracks; on a smaller one, it starts smaller, so the media and preview keep their room. Drag the bar above it to make it taller. The tracks grow with it, and the height is remembered. With more tracks than fit, the tracks scroll up and down (Shift and the mouse wheel), and the ruler stays at the top.
- Clips of 29.97, 30 and 60 frames a second mix in one project: each frame of the timeline shows the source frame closest to it.

### Picture layers

- **The Clip tab** shows the selected video or picture clip's settings:
  - **position** (where its middle is, in pixels from the frame's top left) and **size** (100% fills the frame);
  - **crop**: each edge cut in by a number of the picture's own pixels, without moving or resizing the rest;
  - **opacity**: how solid it is, 0 to 100%.
- **In the preview**, the selected picture has an outline. Drag it to move the picture, or a corner to resize it, keeping its shape. It snaps to the frame's edges and middle (hold Shift to stop it). Click the outline and the arrow keys move it a pixel (Shift: 10).
- **Each video track** has an opacity and a **blend mode**: Normal, Add, Multiply or Screen. Choose **Opacity and blend mode…** from its menu.
- **Put back to fill the frame** in the Clip tab undoes a picture's position, size, crop and opacity.
- **Numbers slide:** press on any number in the Clip tab (or its name) and drag right or up for more, left or down for less. Shift is 10 times faster, Alt 10 times finer, and the pointer is held in place so it never runs into the edge of the screen. A click lets you type; a double-click puts the number back. Size and opacity also have sliders.
- **Position and crop** (like VEGAS's Event Pan/Crop) opens in the preview from the small crop button on a picture clip, its clip menu, the Clip tab, or Ctrl+Shift+C:
  - **Position:** the frame, with the area around it dimmed so a picture partly outside it can still be seen. Drag the picture to move it, a corner to resize it, an edge to crop that side. Rule-of-thirds and safe-area guides, zoom from Fit to 200%, and **Fill the frame**, **Fit in the frame**, **Centre** and **Put back**.
  - **Crop:** the whole picture, with the kept part bright. Drag its edges or corners, or the kept part itself; **Keep the frame's shape** crops to the frame's shape, so it fills the frame without black bars. **Zoom to the crop** makes the kept part fill the frame.
  - **Done** or Escape goes back to the timeline. The numbers are in the Clip tab beside it.
- The export draws the layers with the same code as the preview, so they look the same.

### Levels and fades

- **The Mixer tab:**
  - a fader, a meter, mute, solo and **pan** (left to right) for each sound track;
  - a master fader.
- **Pan:** the centre leaves the sound as it is. Turning it towards one side keeps that side as it is and turns the other side down: 3 dB down halfway, silent at the end. It never makes anything louder.
- **Each sound clip** has a level line you drag up or down.
- **Each clip** has fade handles on its top corners. Pictures fade from and to black.
- **The clip menu** (right-click):
  - chooses a fade's shape: smooth, linear, fast or slow;
  - can **Normalize** a clip, so its loudest point is at −1 dB.

### Envelopes

- **Envelopes** are lines across a clip with points, so a value changes over time: **volume** and **pan** on sound clips, **opacity** on video and picture clips. They work on top of the clip's level, opacity and fades.
- Choose which to show with the envelope choice above the timeline, next to Snapping (No envelopes, Volume, Pan, Opacity), or press **E** to go through them. You can also right-click a clip and choose **Show the … envelope**, or use the **Opacity over time** row in the Clip tab and the **Volume** and **Pan over time** rows in the Mixer.
- A clip with an envelope that isn't showing has a small **envelope mark** in its bottom corner. Click it to show that envelope.
- **Double-click** a clip to add a point on the line; **drag** a point to change it (its value shows while you drag). Click a point and **Delete** removes it.
- **Keyboard:** Tab to a point, then Up and Down change its value and Left and Right move it a frame (Shift: 10 times). **Insert** adds a point at the playhead on the selected clip.
- **Curves:** each section between two points has a shape: **Straight** (the default), **Smooth**, **Fast**, **Slow** or **Hold** (stays level, then jumps at the next point). Right-click the line or a point to choose one, or select a point and press **C**.
- Points stay with their clips: moving, trimming and splitting keep the line's shape. A cut through a curved section keeps the value exact, and both halves keep the shape. The clip menu removes a whole envelope.
- The preview and the export use the same envelopes: volume and pan are smooth to the sample, and opacity is exact to the frame.

### Crossfades and transitions

- **A crossfade is two clips overlapping on a track.** Hold **Ctrl** while dragging a clip onto the end of another (or a file from Project media onto a clip) and they overlap instead of making room. Without Ctrl, a drop still never covers anything; while you drag a clip over another, a note reminds you to hold Ctrl.
- **The Transitions tab** has five transitions: **Dissolve**, **Dip to black**, **Dip to white**, **Wipe** and **Push** (Wipe and Push go left, right, up or down). Drag one onto the cut between two clips: the clips after the cut move back so the two overlap by one second, or as long as the clips allow. Drop one on a crossfade to change it. **Add at playhead** does the same at the cut nearest the playhead, and **Ctrl+T** adds a Dissolve there.
- A video's own sound crossfades too, over the same frames. A sound crossfade keeps the level steady through the middle (**equal power**), or you can choose **Straight**, which dips a little.
- **On the timeline** a crossfade is a box with a cross over the overlap. Drag either end to make it longer or shorter, or Tab to it and press **Left** or **Right** (Shift: 10 frames); **Delete** removes it. Right-click it (or press the Menu key) for its transition, which way it goes, its length, and Remove.
- At most two clips overlap at once, and never one inside the other. Nothing is split inside a crossfade.
- The preview and the export draw the transitions with the same code, so they match to the frame.

### Speed

- **A clip's speed**, from 25% to 400%: in the Clip tab (select a video or a sound clip), or hold **Ctrl+Alt** and drag a clip's end to stretch it. Slower makes the clip longer, and the clips after it move along; faster makes it shorter and leaves a gap.
- The clip keeps showing the same part of its file. Each timeline frame shows the file's frame closest to it. A clip at another speed has a mark on it, such as "50%".
- **A video's sound changes speed with it,** and stays in sync, within a frame.
- **The sound keeps its pitch** by default, so voices don't sound high or low. Untick **Keep the sound's pitch** for the sound to go lower when slower and higher when faster, like a tape.
- Fades and envelope points stretch with the clip. The preview and the export use the same speed code, so they match.

### Titles

- **The Titles tab** has four styles: **Plain**, **Heading** (large, bold, centred), **Lower third** (a name with a smaller line below it, near the bottom left, on a box) and **Credits** (lines that roll up the screen). Drag one onto a video track, or use **Add at playhead**. **Ctrl+Shift+T** adds a Plain title at the playhead.
- A title added at the playhead goes over everything: on the highest video track if it's free there, or on a new video track above it, so it never pushes your video along.
- **Type its text** in the Clip tab, which opens on a new title ready to type. Several lines are fine, and so are letters like Ω and é, and emoji.
- **Its look**, in the Clip tab: the font (Inter or Inter Display) and weight (Thin to Black), size, colour, a line around the letters, a box behind the text (its colour and how solid), lining the lines up left, centre or right, and where it sits. Or drag it in the preview, and drag a corner to make the letters bigger or smaller.
- A title is a clip like any other: move it, trim or stretch it, split it, fade it, give it an opacity envelope, crossfade into it, or change its track's blend mode.
- **Safe areas:** the button under the preview shows two guides: keep important things inside the outer one, and text inside the inner one, so no screen cuts them off. They're never in the export.
- The preview and the export draw titles with the same code and the same fonts, which ship with the app.

### Colour

- **The Clip tab's Colour part,** for video, picture and title clips:
  - **Exposure** (brighter or darker, in stops), **Contrast**, **Saturation** (0% is black and white), **Temperature** (warmer or cooler) and **Tint** (greener or more magenta);
  - **Shadows, Midtones and Highlights:** each has a level and a colour wheel. Drag the dot towards a colour (further out is more), or Tab to it and use the arrow keys.
- **Looks:** Black and white, Warm, Cool, Faded and Punchy. Each just sets the numbers, so you can change them afterwards. **Put back** removes a clip's colour changes.
- **A whole video track** can have colour too, in the Clip tab under the track, laid on after each clip's own: one look over everything on that track.
- **Copy colour** and **Paste colour** (Ctrl+Alt+C and Ctrl+Alt+V, or the clip menu) copy every colour setting to other clips.
- **Before and after:** the button under the preview shows the picture without colour changes on the left, with them on the right. Drag the line, or Tab to it and press Left or Right. It's never in the export.
- Colour is worked out on the graphics card (WebGL 2), by the same code in the preview and the export, so they match. Clips without colour changes are drawn exactly as before.

### LUTs

A LUT (look-up table) is a `.cube` file that turns every colour into another one: colourists share them as looks, and cameras supply them to turn a flat "log" picture into normal colours.

- **Import a LUT** like media, with Ctrl+I or by dragging the `.cube` file in. LUTs are listed in Project media under their own heading, **LUTs**.
- **Put one on a clip** by dragging it onto the clip, or choosing it under **LUT** in the Clip tab's Colour part. Drag it onto a video track where there's no clip, or choose it in **Colour for all of** the track, for every clip on that track.
- **Strength** mixes the LUT's look with the picture, from 0 to 100%.
- **The LUT goes after the clip's other colour settings.** Tick **Before the other colour settings** for a camera LUT, which expects the picture as the camera recorded it.
- **Both kinds of `.cube` file** are read: 3D LUTs up to 65 × 65 × 65 points, and 1D LUTs up to 65,536. A file that's damaged, too big or isn't a LUT gets a plain message.
- **The project points at the LUT file**, as it does with media, and only ever reads it. A LUT that's moved shows as offline, with **Find file**; until it's found the clip is drawn without it, and exporting waits for it.
- A look keeps the LUT; **Put back** takes it off with everything else. Copy colour copies the LUT too. Removing a LUT from the project takes it off the clips and tracks it's on (Ctrl+Z puts it back).

### Scopes

The **Scopes** tab, next to Mixer, shows the timeline's picture at the playhead as three graphs, so you can judge colour by more than eye.

- **Waveform:** brightness across the picture, from left to right. The top is white (100%), the bottom black (0%).
- **Vectorscope:** how strong each colour is. Grey sits in the middle and stronger colour further out, each point drawn in its own colour. The squares are colour bars, the outline is the strongest colour video can hold, and the line is where skin tones fall.
- **Histogram:** how much of the picture is at each level, for red, green and blue.
- They update as you change the colour, and up to 15 times a second while the preview plays, without slowing playback. With Before and after on, they show the finished picture.

### Captions

Caption tracks sit below the sound tracks: up to 4, one for each language. Every way to add them is in the **Captions** menu: **Add a caption**, **Import captions…**, **Make captions from speech…** and **Export captions…**.

- **Import captions** (Captions > Import captions, Ctrl+Shift+I, or drag the file onto the timeline) reads **SRT** (`.srt`) and **WebVTT** (`.vtt`) files onto a new caption track, named after the file. You choose whether they start at the start of the timeline (their times as in the file) or at the playhead. Times are rounded to the nearest frame. The file is only ever read.
- **Awkward files** are read too: UTF-8 and UTF-16 text, older files in Windows' Western European encoding (with a note saying so), missing blank lines, captions that overlap (each is cut short where the next starts), and emoji and Ω. Bold and slanted text (`<b>`, `<i>`) is kept; colours, fonts and positions are left out, with a note. A damaged file gets a plain message naming the line that's wrong.
- **Type captions yourself:** **Ctrl+Shift+K** adds an empty caption at the playhead (two seconds long, or up to the next caption; nothing else moves), and its text box opens in the Clip tab. **Enter** ends it, **Tab** goes on to the next one (or adds one at the playhead), **Shift+Enter** starts a second line, and **Escape** goes back to the timeline. **F2** types into the selected caption.
- **A caption is a clip:** move it, trim it, split it and delete it like any other, with the mouse or the keys. Captions on a track never overlap.
- **Reading speed marks:** a caption on screen too briefly for its words (more than 20 letters a second), with a line over 42 letters, or with more than two lines, gets a small mark on the timeline, and the Clip tab says why. Nothing is changed for you.
- **Each caption track has one style**, in the track's menu under **Caption style and language**: the font, weight, size and colour, a line around the letters, a box behind each line, and whether they sit at the bottom or the top, inside the safe area for text. It also says the track's language.
- **In the preview,** captions are drawn over everything, in the track's style. Hide a caption track with its eye button.
- **In the export** (File > Export), the **Captions** part chooses a caption track and how it goes with the video:
  - **burned into the picture:** drawn exactly as in the preview, so they show everywhere and can't be turned off;
  - **as a separate file** (ticked at first): an `.srt` file next to the video, with the same name (`My film.mp4` and `My film.srt`). Video players that find it show it when captions are turned on, and websites such as YouTube take it.
  - Both can be chosen at once. The `.srt` file is written as `.srt.partial` until the video is finished, and a caption file that's already there is replaced only after asking.
- **Captions > Export captions** (Ctrl+Shift+E) writes one caption track as an **SRT** or **WebVTT** file, without making a video. The name starts as the project's, with the track's language (`My film.en.srt`).
- **Exported caption files** have their times from the start of the timeline, to the thousandth of a second, so reading one back puts each caption on the same frame. Bold and slanted text is kept. SRT files are UTF-8 with Windows line ends, which Windows programs and most players read; WebVTT files follow the W3C WebVTT rules.

### Captions from speech

- **Make captions from speech** listens to the speech and writes captions onto a new caption track, **From speech**. It's in the **Captions** menu (from the sound clip selected, if one is, or else from all the sound), in every track's menu (right-click a track's name, or press the Menu key on it), and in a sound clip's menu as **Make captions from this clip's speech**.
- **It listens to the timeline's mix** (what you hear: muted tracks aren't heard), **or to one sound clip on its own**, chosen when it starts. The captions go where the speech is on the timeline.
- **The language** is found by itself, from the first speech it hears, or you choose it from the list. The new caption track is set to that language.
- **Words are grouped into captions** of up to two lines of 42 letters and at most 7 seconds, ending at pauses and at the end of sentences. Each caption starts where the speech starts and ends where it stops, measured from the sound itself. A caption shorter than a second is made a second long where there's room.
- **A progress bar and Cancel** sit above the timeline while it works, and you can keep working meanwhile: it never holds up the preview. Cancel stops it at once, and nothing is added. When it's done, the captions are one step to undo.
- **It all happens on this PC.** Nothing is sent anywhere, and the tests check it. The speech-to-text model (OpenAI's Whisper base, 77 MB) comes with the app.
- **About 5 times faster than the speech plays** on the build PC (10 minutes of speech in under 2 minutes), using up to 8 of the processor's threads and about 1.2 GB of memory while it runs.
- **Check the captions afterwards:** speech to text makes mistakes, especially with names, and it writes numbers as digits ("20") and some words in American spelling. The reading speed marks help.

### Picture and sound apart

- A fade handle changes only the clip you grab. Hold **Alt** to change both the picture and its sound.
- **Match fades** in the clip menu copies the fades across.
- Hold **Alt** while dragging a clip's edge to trim just that clip. The sound can then start before its picture (a J-cut) or carry on after it (an L-cut).
- Where another clip touches the edge, Alt-dragging moves the cut between them.
- Alt+[ and Alt+] do the same by keyboard.
- The picture and its sound stay linked and in sync, and a small mark shows where one runs past the other.

### Preview

- Play the timeline, or any one file.
- **Keys:**
  - Space plays and pauses;
  - J, K and L shuttle backwards, pause and forwards;
  - the arrow keys step one frame;
  - Home and End go to the start and the end.
- A timecode shows where you are. The timeline plays from clip to clip with no gap.
- A volume slider and a mute button change only what you hear while editing, never the project or the export.
- **Preview quality** (Full, Half or Quarter, next to the timecode): lower draws the timeline's picture smaller, which is smoother on a slower PC. It never changes the export.

### Preview copies

- Footage bigger than 1080p, such as 4K, gets a **preview copy** by itself: a smaller copy (at most 1920 × 1080) with a keyframe every 10 frames, so scrubbing is quick. Project media shows it being made, then **Preview copy ready**.
- **Only the preview uses copies.** The export always uses your own files.
- Any video can have one: **Make preview copy** in Project media. Making them by themselves can be turned off in Settings.
- **Stop** next to a copy being made (or waiting its turn) stops it and deletes the part made so far; the next one in line starts. A stopped copy isn't started again by itself until the project is opened again: **Make preview copy** starts it. Removing a file from the project stops its copy too.
- Copies are kept in the cache, and count towards its size limit. **Clear cache** deletes them; they're made again when needed. A project never depends on them, and your footage is only ever read.

### Export

- **File > Export** (Ctrl+E), or the **Export…** button, makes a video file. **Kind of file:**
  - **MP4** with H.264 video and AAC sound, the default: it plays everywhere;
  - **WebM** with **VP9** video and Opus sound: plays in web browsers, and is free of patent fees;
  - **WebM** with **AV1** video and Opus sound: smaller files than VP9 at the same quality, but slower to make.
  - The file's name follows: `.mp4` or `.webm`. On the build PC, VP9 and AV1 are made on the processor, because its graphics card doesn't offer them to the app.
- **Presets:**
  - the project's own size and frame rate;
  - 1080p at 30 or 60 frames a second;
  - 4K at 30.
  - Where the graphics card can make HEVC, a smaller 4K HEVC file is offered too (MP4 only).
- The file looks and sounds like the preview: the same frames, fades and mix.
- A progress bar shows the time left, and **Cancel** stops it.
- The file is written as `<name>.mp4.partial` (or `.webm.partial`) until it's finished, so a cancelled or failed export leaves nothing behind.
- A file that's already there is replaced only after asking, and a file the project uses is never replaced.
- On the build PC, 10 minutes of 1080p30 exports as MP4 in about 2 minutes, and 4K at about 1.5 times real time. 30 seconds of 1080p30 takes about 6 seconds as VP9 and about 9 seconds as AV1.

### Backups

- **Settings, Backups:** choose a folder, and each time you save a project with changes, a copy is kept there: `<folder>\PixelPhant Studio backups\<project name>\<project name> 2026-11-30 14.05.32.pphant`. Choose a folder that OneDrive or Google Drive syncs (**Use OneDrive** appears when Windows has one), and the copies are in your cloud account too. A USB drive works as well.
- **Off at first.** Saving with nothing changed adds no copy. The newest 20 copies of each project are kept (5 to 100); older ones are removed, and nothing else in the folder is ever touched.
- **Only the project file is copied,** never your videos, sounds, pictures or LUT files: they're far bigger, and already wherever you keep them.
- **If the folder isn't there** (a drive unplugged, OneDrive signed out), the project still saves at once, and a message says why the backup couldn't be made.
- **File > Open a backup…** lists the open project's backups, newest first, with how many clips each has. The one you choose opens as a copy, so your project file isn't changed; saving it asks where, starting with a name beside the project.
- **On another PC,** open a backup like any project. Its media paths are worked out from where the backup is, so media in the same synced folder is found by itself; anything else shows as offline, with **Find file**.
- **What a synced folder shows:** a project file holds your media files' names and folders, your titles' and captions' text, and your edits. They aren't encrypted: they're in your own cloud account, as readable as on this PC.

### Command line

The installer puts `pixelphant.cmd` next to the program, normally in `%LOCALAPPDATA%\Programs\PixelPhant Studio`. It renders a project to a video file without opening the window, with the same export as File > Export, so the file is the same.

```bash
"%LOCALAPPDATA%\Programs\PixelPhant Studio\pixelphant.cmd" --render "My film.pphant" --out "My film.mp4"
```

| Choice | What it does |
|---|---|
| `--render FILE` | The project to render |
| `--out FILE` | Where the video goes. Without it, next to the project, named after it (`My film.mp4`) |
| `--preset NAME` | `project` (the project's own size and frame rate; the usual), `1080p30`, `1080p60`, `4k30`, or `4k30-hevc` (MP4 only, where the PC can make HEVC) |
| `--kind NAME` | `mp4` (H.264 and AAC; the usual), `webm-vp9` or `webm-av1` (with Opus sound) |
| `--captions TRACK` | Burns that caption track into the picture (its name, as on the timeline) |
| `--caption-file TRACK` | Writes that caption track as an `.srt` file next to the video |
| `--replace` | Replaces the video (and its `.srt`) if they're already there. Without it, nothing is ever replaced |
| `--help`, `--version` | The help, and the version |

- **A line of progress** every couple of seconds, then what was made.
- **Exit codes,** for scripts: 0 made; 1 the words couldn't be followed; 2 a problem with a file (the project, its media, or where the video goes); 3 the video couldn't be made.
- **The same rules as the window:** no network requests, the project and its media only ever read, and the video written as `<name>.partial` until it's finished. Ctrl+C stops it. _Needs verification:_ that a `.partial` file is never left behind then (if one is, it can simply be deleted).
- **It can run while the app is open,** and never touches the app's settings, cache or recent projects.
- **Media that's moved** is found by its path relative to the project, as the app does; anything still missing is named, and nothing is rendered.
- The installer doesn't change your PATH. To type just `pixelphant` from any folder, add the install folder to your PATH yourself: Windows **Settings > System > About > Advanced system settings > Environment Variables**, then edit **Path** under your user's variables.
- From the source code, after `npm run build`: `npx electron . --cli --render "My film.pphant"`.

### Autosave and recovery

- While a project has changes you haven't saved, a recovery copy is written about every minute (Settings, **Autosave and cache**), and straight away after a big edit such as adding media, and just before captions are made from speech.
- The copy goes in the app's data folder, never over or next to your project. Saving removes it, and so does choosing not to keep the changes.
- If the app crashes or is forced to close, the next launch offers to **Recover** your work, showing when the copy was saved.
- If the window starts over while the app keeps running (trial mode's development server can do this), the Start screen offers the work under **Recover** straight away.
- **Decide later** keeps the copies on the Start screen until you recover or discard them.
- Closing the window, closing the project or opening another one with unsaved changes asks first.

### Settings, keyboard and themes

- **Themes:** BC6's seven themes (Graphite, Void, Signal, Eclipse, Neon District, Mask and Emergence), Megalopolis, High Contrast, and Match system. Each passes a contrast test.
- **Three text sizes.**
- **Small windows and screens** (such as a 1366 × 768 laptop or a 1024 × 768 projector): the menu on the left shows only its icons, with each name when you point at it; the editor's header fits on one line; and the panel with the tabs gets wider. The timeline is shortened when it needs to be, so the panels above it keep about 300 pixels, and the height you chose comes back in a bigger window. If a panel is still too short, it scrolls. In a bigger window (from the app's first size, 1280 × 860) nothing changes.
- Everything you can do by dragging, you can also do with the keyboard. **Help > Keyboard shortcuts** (F1) lists every shortcut.
- **About** shows the version, the licence, the third-party notices, and whether this PC decodes and encodes video on its graphics card.

**AMD:** video is decoded and encoded on the graphics card where it can be. On the build PC (Ryzen 9 5900X, Radeon RX 7900 XTX) that's:
- decoding H.264, HEVC, VP9 and AV1;
- encoding H.264 and HEVC.

Other graphics cards, and PCs without one, work too.

## Installing

1. Download `PixelPhant-Studio-Setup-3.4.0.exe` from **Releases**, on the right of this project's page on GitHub, and run it. To make it yourself, see [Building the installer](#building-the-installer).
2. The installer isn't signed yet, so Windows may say "Windows protected your PC". If you trust where the file came from, choose **More info**, then **Run anyway**.
3. Keep **Only for me**: it needs no administrator permission, and installs into `%LOCALAPPDATA%\Programs\PixelPhant Studio`. You can choose another folder.
4. Start **PixelPhantΩ Studio** from the Start menu or the desktop.

**Checking your download:** each release has a checksum file, `PixelPhant-Studio-<version>-SHA256SUMS.txt`, and its notes give the installer's checksum. In PowerShell, in the folder you downloaded it to:

```powershell
Get-FileHash ".\PixelPhant-Studio-Setup-3.4.0.exe"
```

The Hash it shows should match the one in the release's notes. The checksum file also lists the program, `app.asar` and the speech model as installed. The program and `app.asar` come out the same every time a version is built, so anyone can rebuild them from the source and compare.

**New versions:** PixelPhantΩ Studio never checks for them itself. They're on the releases page, which **About** opens in your web browser.

You need Windows 10 or 11, 64-bit. A graphics card makes 4K editing and exporting much faster, but isn't required. Making captions from speech uses about 1.2 GB of memory while it runs. The installer is about 155 MB, most of it Electron and the speech-to-text model.

## Uninstalling

Open Windows **Settings > Apps > Installed apps**, find **PixelPhantΩ Studio**, and choose **Uninstall**.

- **Your projects and footage are never touched.** They stay wherever you saved them.
- **Your settings, cache and recovery copies are kept too**, in case you install it again. They're in `%APPDATA%\PixelPhant Studio`. To remove them as well, delete that folder after uninstalling.

## Where things are kept

| What | Where |
|---|---|
| The app | `%LOCALAPPDATA%\Programs\PixelPhant Studio` (or the folder you chose), with `pixelphant.cmd` for the command line |
| The speech-to-text model | Inside the app's folder, in `resources\models`; uninstalling removes it |
| Settings | `%APPDATA%\PixelPhant Studio\settings.json` |
| Recovery copies | `%APPDATA%\PixelPhant Studio\Recovery` |
| Thumbnails, waveforms and preview copies | `%APPDATA%\PixelPhant Studio\Cache` (5 GB by default; **Clear cache** in Settings) |
| Trial mode's data | `%APPDATA%\PixelPhant Studio Trial` |
| Backups, when turned on | The folder you choose, in `PixelPhant Studio backups` (uninstalling leaves them) |
| Projects and exports | Wherever you save them |

A project never depends on the cache: clearing it only means thumbnails, waveforms and preview copies are made again.

## If something goes wrong

- **A clip shows as offline.** Its file was moved, renamed or deleted. Choose **Find file** in Project media to link it again. Exporting waits until every file on the timeline is found.
- **A file won't import.** The message names the reason, such as a damaged file or a format it can't play yet (ProRes, for example). Converting the file to H.264 MP4 in another program works.
- **The app closed unexpectedly.** Start it again and choose **Recover**.
- **Captions from speech says the speech model isn't with the app.** Its files in the app's folder are missing or damaged. Installing again puts them back.
- **Captions from speech gets a word wrong.** It often will, especially names: click the caption and type the right word in the Clip tab.
- **Playback stutters on 4K.** Check About: if the graphics card isn't used for video, updating its driver usually helps.

## How it works

PixelPhantΩ Studio is an Electron app (React and TypeScript).

- **Video** is decoded and encoded by WebCodecs, which is built into Electron and uses your graphics card where it can, and the processor where it can't. [Mediabunny](https://github.com/Vanilagy/mediabunny) reads and writes the video files.
- **No FFmpeg.** There's no separate FFmpeg program; the reasons and the measurements are in [docs/Phase0_Plan.md](docs/Phase0_Plan.md).
- **Projects** are readable JSON, format version 11 (older projects still open; a project saved by a newer version says so plainly in an older one). Times on the timeline are counted in whole frames, so they can't drift. Each media file's path is also saved relative to the project, so moving a project folder together with its footage still works.
- **Edits** are plain functions in `src/shared/timeline.ts`, tracks in `src/shared/tracks.ts`, levels, pan and fades in `src/shared/mix.ts`, envelopes in `src/shared/envelopes.ts`, crossfades and transitions in `src/shared/transitions.ts`, titles in `src/shared/titles.ts` (drawn by `src/renderer/src/media/titles.ts`), speed in `src/shared/speed.ts` (the sound is stretched by `src/shared/stretch.ts`, keeping its pitch), and colour in `src/shared/colour.ts` (worked out on the graphics card by `src/renderer/src/media/colour.ts`), with `.cube` LUTs read by `src/shared/lut.ts`, the scopes worked out by `src/shared/scopes.ts` (in a worker, so they never hold up playback), and captions in `src/shared/captions.ts`, with SRT and WebVTT files read and written by `src/shared/captionFiles.ts` and drawn by `src/renderer/src/media/captions.ts`, and captions from speech grouped by `src/shared/speech.ts`. Each is tested on its own, along with its undo.
- **Sound** is mixed by Chromium's built-in sound engine (the Web Audio API): each clip's level and fades, then its track's fader and pan, then the master. Every sound track plays at once.
- **Pictures** from every video track that isn't hidden are decoded at once and drawn from Video 1 up (`src/renderer/src/media/draw.ts`), by the same code in the preview and the export, each with its position, size, crop, opacity and blend mode (`src/shared/layers.ts`). Blend modes are the canvas's own, drawn on the graphics card.
- **The export** uses the same mixing code, rendered offline, and draws each picture, and any burned-in captions, with the same code as the preview. WebCodecs encodes the video (H.264, HEVC, VP9 or AV1) and the sound (AAC or Opus), and Mediabunny writes the MP4 or WebM in pieces that the app saves to disk.
- **Preview copies** are made by Mediabunny too, from your file into the cache (`src/renderer/src/media/copies.ts`). Making them waits while the preview plays, so it never makes playback stutter.
- **Speech to text** runs [Transformers.js](https://github.com/huggingface/transformers.js) and ONNX Runtime Web on the processor, in a worker (`src/renderer/src/media/speechWorker.ts`), with OpenAI's Whisper base model. The model's files are read from the app's own folder through the bridge; nothing is ever downloaded by the app.
- **Media files are only ever read.** The app's main process opens them read-only and hands the window only the pieces it asks for, so a 20 GB file is never loaded whole.
- **The BC6 app kit** in `src/kit/` holds the parts BC6's apps share: the network block, window placement, safe file writing, the settings store, the style rules, BC6's themes and the contrast check, and trial mode. It's an exact copy of the `bc6-app-kit` repo, checked by a test against its `kit.json`: a file changed by hand there makes the test fail. To change the kit, change it in `bc6-app-kit` and copy the new version in, with that repo next to this one:

  ```bash
  npm run kit:update
  ```

## Running it from source

You need Node.js 24 or later, on Windows.

```bash
npm install
```

Then get the speech-to-text model (77 MB, once) into `models/`, which git ignores. Each file is checked against its checksum, so it's always exactly the version the app was tested with:

```bash
npm run models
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
| `npm test` | Unit tests, including the style rules, every theme's contrast, and that the notices list everything that ships |
| `npm run fixtures` | Makes the test media in `tests/fixtures/out` (generated, never real footage), then reads back every frame to check it |
| `npm run e2e` | Builds the app and runs the whole-app tests |
| `npm run e2e:packaged` | Builds the installed version and runs every whole-app test on it |
| `npm run e2e:installer` | Builds the installer, installs the app for this Windows user into a throwaway folder, starts it (also in trial mode), then uninstalls it and checks your projects and the app's data are still there. It doesn't run if PixelPhantΩ Studio is already installed. |
| `npm run icons` | Draws the app icon (`build/`) and its contact sheet (`docs/icon-sheet.png`) |
| `npm run notices` | Rewrites `THIRD-PARTY-NOTICES.md` from the installed packages |
| `npm run models` | Gets the speech-to-text model into `models/`, or checks the one there |

Test windows open on the left-most monitor and never take keyboard focus, so you can keep working while they run.

## Building the installer

```bash
npm run dist
```

This gets the speech model first if it isn't in `models/` yet, then makes `release/PixelPhant-Studio-Setup-<version>.exe`. The file name has no spaces and no Ω, so it uploads cleanly to GitHub.

A release (the installer, the checksum file and the notes, after every test) is made with `npm run release`, and published only when the owner chooses: see [docs/Releasing.md](docs/Releasing.md). `npm run release -- --practice` tries the build steps without the checks.

## How it's built

The BC6 way: a plan first, then small stops, each tested and reviewed before it's committed.

- Start with [docs/PixelPhant_Claude_Code_Prompt.md](docs/PixelPhant_Claude_Code_Prompt.md), [docs/PixelPhant_Video_Master_Outline.md](docs/PixelPhant_Video_Master_Outline.md) and [docs/Roadmap.md](docs/Roadmap.md).
- Manual test scripts are in [docs/manual-tests](docs/manual-tests). [v3-full.md](docs/manual-tests/v3-full.md) covers all of version 3.0 on the installed app, [v2-full.md](docs/manual-tests/v2-full.md) version 2.0, and [v1-full.md](docs/manual-tests/v1-full.md) version 1.0.

## Contributing

Problem reports, ideas and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) says how to build and test the app, and the rules every change keeps. Please never attach personal footage to an issue. Security problems are reported privately: see [SECURITY.md](SECURITY.md). Everyone taking part follows the [code of conduct](CODE_OF_CONDUCT.md).

## Licence

Apache License 2.0. See [LICENSE](LICENSE) and [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
