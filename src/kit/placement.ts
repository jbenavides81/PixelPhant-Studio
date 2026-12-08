// BC6 app kit: where the window appears. Normal use: centred on the main display, shown when ready.
// Test runs set <PREFIX>_TEST_WINDOW=left: the window opens on the left-most monitor, never takes
// keyboard focus, and lets the real mouse pass through it, so you can keep working on another
// screen while tests run. (The tests drive the window directly, not through Windows' mouse. A real
// mouse move crossing the window mid-drag used to end a test's text selection early.)
import { screen, type BrowserWindow } from 'electron';
import { leftMost, testWindowBounds } from './placementRules';

/** `prefix` names the settings: 'SCRIBEFORGE' reads SCRIBEFORGE_TEST_WINDOW and SCRIBEFORGE_TEST_SCREEN. */
export function windowPlacement(prefix: string) {
  const isTestWindow = (): boolean => process.env[`${prefix}_TEST_WINDOW`] === 'left';

  const placeAndShow = (win: BrowserWindow): void => {
    if (!isTestWindow()) {
      win.once('ready-to-show', () => win.show());
      return;
    }
    const left = leftMost(screen.getAllDisplays());
    const [w, h] = win.getSize();
    win.setBounds(testWindowBounds(left.workArea, [w, h], process.env[`${prefix}_TEST_SCREEN`]));
    win.setIgnoreMouseEvents(true);
    win.once('ready-to-show', () => win.showInactive());
  };

  return { isTestWindow, placeAndShow };
}
