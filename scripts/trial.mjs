// Trial mode: runs PixelPhantΩ Studio from source with its own data folder, so trying things out
// never touches your real settings, recent projects, cache or recovery files. The BC6 app kit's
// (src/kit/trial.mjs).
//   npm run trial         start it (reloads when the code changes)
//   npm run trial:reset   delete the trial data folder
import { runTrial } from '../src/kit/trial.mjs';

runTrial({ folder: 'PixelPhant Studio Trial', envVar: 'PIXELPHANT_TRIAL' });
