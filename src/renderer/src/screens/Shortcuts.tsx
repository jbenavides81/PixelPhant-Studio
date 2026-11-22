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
      ['[ and ]', "Trim the selected clip's start or end to the playhead"],
      ['S', 'Split at the playhead (the selected clips, or every clip there)'],
      ['Delete', 'Delete the selected clips, leaving a gap'],
      ['Shift+Delete', 'Delete the selected clips and close the gap'],
      ['Ctrl+L', "Unlink a clip from its sound, or link them again"],
      ['N', 'Turn snapping on or off'],
      ['= and -', 'Zoom in or out'],
      ['\\', 'Zoom to fit the whole timeline'],
    ],
  },
  {
    group: 'Project',
    keys: [
      ['Ctrl+Z', 'Undo'],
      ['Ctrl+Y or Ctrl+Shift+Z', 'Redo'],
      ['Ctrl+I', 'Import media'],
      ['Ctrl+N, Ctrl+O, Ctrl+S', 'New, open, save'],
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
