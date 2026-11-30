import { Dialog } from '../components/Dialog';

/** Every keyboard shortcut. Everything you can do by dragging, you can do with these too. */
export const SHORTCUTS: { group: string; keys: [string, string][] }[] = [
  {
    group: 'Preview',
    keys: [
      ['Space', 'Play or pause'],
      ['J, K, L', 'Play backwards, pause, play forwards (press J or L again to go faster)'],
      ['Left arrow, Right arrow', 'Back or forward one frame'],
      ['Home, End', 'Go to the start or the end'],
      ['Tab to the volume, then the arrow keys', 'Turn the preview down or up, 5% a step (never changes the export)'],
    ],
  },
  {
    group: 'Timeline',
    keys: [
      ['Insert', 'Add the media selected in Project media at the playhead'],
      ['Up arrow, Down arrow', 'Move the playhead to the previous or next clip edge'],
      ['Tab', 'Go from clip to clip'],
      ['Enter', 'Select the clip you are on'],
      ['Ctrl+Enter', 'Add the clip you are on to the selection, or take it out'],
      ['Ctrl+A', 'Select every clip (except on locked tracks)'],
      ['Escape', 'Select nothing'],
      ['Alt+Left arrow, Alt+Right arrow', 'Move the selected clips one frame (with Shift, 10 frames)'],
      ['Alt+Up arrow, Alt+Down arrow', "Move the selected clips to the track above or below. A video's sound goes to the sound track with the same number"],
      ['[ and ]', "Trim the selected clip's start or end to the playhead (a video and its sound together)"],
      ['Alt+[ and Alt+]', 'Trim only the picture or only the sound you selected, so the sound can start before its picture or carry on after it'],
      ['Alt while dragging a clip edge', 'Trim only that clip. Where another clip touches the edge, move the cut between them instead'],
      ['S', 'Split at the playhead (the selected clips, or every clip there)'],
      ['Delete', 'Delete the selected clips, leaving a gap'],
      ['Shift+Delete', 'Delete the selected clips and close the gap'],
      ['Ctrl+L', "Unlink a clip from its sound, or link them again"],
      ['N', 'Turn snapping on or off'],
      ['= and -', 'Zoom in or out'],
      ['\\', 'Zoom to fit the whole timeline'],
      ['Tab to the bar above the timeline, then Up or Down arrow', 'Make the timeline taller or shorter; Home and End go to the tallest and the usual height. Double-click the bar to put it back'],
      ['Shift and the mouse wheel', 'Scroll up and down through the tracks'],
    ],
  },
  {
    group: 'Tracks',
    keys: [
      ['Tab to a track name', 'Its buttons: show or hide (video), mute and solo (sound), lock, and the track menu'],
      ['Menu key or Shift+F10 on a track name', 'Open the track menu: rename, move up or down, add a video, sound or caption track, import captions, make captions from speech, remove the track'],
      ['F2 on a track name', 'Rename the track (Enter keeps the name, Escape doesn’t)'],
      ['Alt+Up arrow, Alt+Down arrow on a track name', 'Move the track up or down. The top video track is drawn over the ones below'],
    ],
  },
  {
    group: 'Picture layers (the Clip tab)',
    keys: [
      ['Select a video or picture clip', 'Its outline shows in the preview; the Clip tab shows its position, size, crop and opacity'],
      ['Drag the outline, or a corner', 'Move the picture, or resize it keeping its shape. It snaps to the frame’s edges and middle; hold Shift to stop it snapping'],
      ['Click the outline, then the arrow keys', 'Move the picture one pixel (with Shift, 10)'],
      ['Drag a number (or its name) in the Clip tab', 'Slide it up or down: right or up is more. Shift: 10 times faster; Alt: 10 times finer. Double-click puts it back'],
      ['Click a number, type, then Tab or Enter', 'Set an exact position, size, crop or opacity. Up and Down arrow change it a step (Shift: 10 steps); Page Up and Page Down, 100'],
      ['Ctrl+Shift+C', 'Position and crop the selected video or picture clip (also: the small crop button on the clip, its menu, or the Clip tab)'],
      ['In Position and crop: drag the picture, a corner or an edge', 'Move it, resize it keeping its shape, or crop that side. In the Crop tab, drag the kept part or its edges'],
      ['In Position and crop: Tab to the picture or a handle, then the arrow keys', 'Move it a pixel (Shift: 10). + and − zoom; Escape or Done goes back to the timeline'],
      ['Track menu: Opacity and blend mode', 'How a whole video track is laid over the ones below: Normal, Add, Multiply or Screen'],
    ],
  },
  {
    group: 'Levels and fades',
    keys: [
      ['Ctrl+Up arrow, Ctrl+Down arrow', "Turn the selected sound clip's level up or down 1 dB (a video's own sound counts)"],
      ['Shift+[', "Fade in from the selected clip's start to the playhead (only the picture or the sound you selected)"],
      ['Shift+]', "Fade out from the playhead to the selected clip's end"],
      ['Alt+Shift+[, Alt+Shift+]', 'The same fade on the picture and its sound together'],
      ['Alt while dragging a fade handle', 'Fade the picture and its sound together'],
      ['Menu key or Shift+F10', 'Open the clip menu: fade shapes, match fades, remove fades, Normalize, reset the level, make captions from the clip’s speech'],
      ['E', 'Envelopes: show volume, pan or opacity envelopes on the clips, or none (the Envelopes choice above the timeline)'],
      ['Double-click a clip, with envelopes showing', 'Add a point to its envelope, on the line'],
      ['Insert, with envelopes showing', 'Add a point at the playhead on the selected clip'],
      ['Tab to an envelope point, then the arrow keys', 'Up and Down change its value, Left and Right move it a frame (Shift: 10 times). Delete removes it'],
      ['C on an envelope point', 'The shape of the section after it: Straight, Smooth, Fast, Slow or Hold (stays level, then jumps)'],
      ['Right-click an envelope line or point, or Menu key on a point', "The section's shape; on a point, also Remove this point"],
      ['Right-click a clip: Show the … envelope', 'Show that envelope on the clips. A small mark on a clip means it has an envelope that isn’t showing; click it to show it'],
      ['Tab to a Mixer fader, then the arrow keys', 'Move it 0.5 dB a step; Home and End go to silent and +12 dB. Double-click resets it to 0 dB'],
      ['Tab to a Mixer pan, then the arrow keys', 'Move the sound towards the left or the right; Home and End go all the way. Double-click puts it back in the centre'],
    ],
  },
  {
    group: 'Crossfades and transitions',
    keys: [
      ['Ctrl while dragging a clip onto another', 'Overlap them: a crossfade. Without Ctrl, a drop never covers anything'],
      ['Drag from the Transitions tab onto a cut', 'Dissolve, Dip to black or white, Wipe or Push: the clips after the cut move back to overlap by one second. Onto a crossfade, it changes that one'],
      ['Ctrl+T', 'A one-second Dissolve at the cut nearest the playhead (or the crossfade under the playhead becomes one)'],
      ['Tab to a crossfade, then Left or Right arrow', 'Make it a frame shorter or longer (with Shift, 10). Delete removes it'],
      ['Drag either end of a crossfade', 'Make it shorter or longer (the clips after it move along)'],
      ['Right-click a crossfade, or Menu key on it', 'Its transition, which way a Wipe or Push goes, the sound crossfade’s shape, its length, or remove it'],
    ],
  },
  {
    group: 'Speed',
    keys: [
      ['Ctrl+Alt while dragging a clip’s end', 'Stretch it: slower when longer, faster when shorter (25% to 400%); its sound changes with it'],
      ['Tab to Speed in the Clip tab', 'Type a speed, or Up and Down arrow to change it. Keep the sound’s pitch is on unless you untick it'],
    ],
  },
  {
    group: 'Colour',
    keys: [
      ['Ctrl+Alt+C', 'Copy the selected clip’s colour settings'],
      ['Ctrl+Alt+V', 'Paste them onto the selected clips'],
      ['Tab to a colour wheel, then the arrow keys', 'Left and Right turn its colour 5 degrees, Up and Down change how much by 5 (Shift: 1). Delete puts it back'],
      ['The before-and-after button under the preview', 'Without colour changes on the left, with them on the right. Drag the line, or Tab to it and press Left or Right'],
    ],
  },
  {
    group: 'Captions',
    keys: [
      ['Ctrl+Shift+K', 'Add a caption at the playhead, on the selected caption’s track or caption track 1; its text box opens in the Clip tab, ready to type'],
      ['Enter, in a caption’s text', 'End the caption (Shift+Enter starts a second line)'],
      ['Tab, in a caption’s text', 'Go on to the next caption, or add one at the playhead if there’s none after it (Shift+Tab: back to the one before)'],
      ['Escape, in a caption’s text', 'Back to the caption on the timeline'],
      ['F2, with a caption selected', 'Type its text'],
      ['Ctrl+Shift+I', 'Import captions: an SRT or WebVTT file, onto a new caption track'],
      ['Ctrl+Shift+E', 'Export captions: one caption track as an SRT or WebVTT file, without making a video'],
    ],
  },
  {
    group: 'Titles',
    keys: [
      ['Ctrl+Shift+T', 'Add a Plain title at the playhead, over everything; its text box opens in the Clip tab, ready to type'],
      ['Drag from the Titles tab onto a video track', 'Plain, Heading, Lower third or Credits (they roll up the screen)'],
      ['Select a title, then drag it in the preview', 'Move it; drag a corner to make the letters bigger or smaller. The arrow keys move it a pixel (Shift: 10)'],
      ['The safe-areas button under the preview', 'Show where some screens might cut the picture off (outer line) or text (inner line)'],
    ],
  },
  {
    group: 'Project',
    keys: [
      ['Ctrl+Z', 'Undo'],
      ['Ctrl+Y or Ctrl+Shift+Z', 'Redo'],
      ['Ctrl+I', 'Import media'],
      ['Ctrl+E', 'Export the video'],
      ['Ctrl+N, Ctrl+O, Ctrl+S', 'New, open, save'],
      ['Ctrl+Shift+S', 'Save as'],
      ['Ctrl+W', 'Close the project'],
      ['F1', 'This list'],
    ],
  },
];

export function Shortcuts({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title="Keyboard shortcuts" onCancel={onClose} testId="shortcuts-dialog" wide>
      {SHORTCUTS.map((g) => (
        <section key={g.group} className="pp-section">
          <h2 className="pp-strong">{g.group}</h2>
          <table className="pp-shortcuts">
            <tbody>
              {g.keys.map(([k, what]) => (
                <tr key={k}>
                  <th scope="row">{k}</th>
                  <td>{what}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
      <div className="pp-dialog-buttons">
        <button type="button" className="pp-button pp-primary" onClick={onClose}>
          Close
        </button>
      </div>
    </Dialog>
  );
}
