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
      ['Ctrl+A', 'Select every clip'],
      ['Escape', 'Select nothing'],
      ['Alt+Left arrow, Alt+Right arrow', 'Move the selected clips one frame (with Shift, 10 frames)'],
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
      ['Menu key or Shift+F10', 'Open the clip menu: fade shapes, match fades, remove fades, Normalize, reset the level'],
      ['Tab to a Mixer fader, then the arrow keys', 'Move it 0.5 dB a step; Home and End go to silent and +12 dB. Double-click resets it to 0 dB'],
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
