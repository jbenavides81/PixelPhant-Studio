import { app } from 'electron';
import path from 'node:path';

// Where PixelPhantΩ Studio keeps its settings, cache and recovery files. This must run before
// the app is ready. (The folder names have no Ω, so they're easy to type and find.)
//   PIXELPHANT_USER_DATA  a test run's own throwaway folder
//   PIXELPHANT_TRIAL=1    trial mode: %APPDATA%\PixelPhant Studio Trial
//   otherwise             %APPDATA%\PixelPhant Studio
export const isTrial = process.env.PIXELPHANT_TRIAL === '1';

if (process.env.PIXELPHANT_USER_DATA) {
  app.setPath('userData', path.resolve(process.env.PIXELPHANT_USER_DATA));
} else if (isTrial) {
  app.setPath('userData', path.join(app.getPath('appData'), 'PixelPhant Studio Trial'));
} else {
  app.setPath('userData', path.join(app.getPath('appData'), 'PixelPhant Studio'));
}

export function dataDir(): string {
  return app.getPath('userData');
}
