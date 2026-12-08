// BC6 app kit: trial mode. Runs the app from source with its own data folder, so trying things
// out never touches your real settings or files. An app's scripts/trial.mjs calls runTrial:
//   npm run trial         start it (reloads when the code changes)
//   npm run trial:reset   delete the trial data folder
import { spawn } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import path from 'node:path';

/** The trial data folder: `%APPDATA%\<folder>`. */
export function trialFolder(appData, folder) {
  return path.join(appData, folder);
}

/**
 * @param {{ folder: string, envVar: string, argv?: string[] }} trial
 *   folder: the data folder's name in %APPDATA%, such as 'ScribeForge Trial';
 *   envVar: set to 1 while the app runs, so it uses that folder, such as 'SCRIBEFORGE_TRIAL'.
 */
export function runTrial({ folder, envVar, argv = process.argv }) {
  if (!process.env.APPDATA) {
    console.error('APPDATA is not set, so the trial folder could not be found.');
    process.exit(1);
  }
  const trialDir = trialFolder(process.env.APPDATA, folder);

  if (argv.includes('--reset')) {
    if (existsSync(trialDir)) {
      rmSync(trialDir, { recursive: true, force: true });
      console.log(`Trial data deleted: ${trialDir}`);
    } else {
      console.log('There was no trial data to delete.');
    }
    process.exit(0);
  }

  console.log(`Trial mode. Data folder: ${trialDir}`);
  const child = spawn('npx electron-vite dev', { stdio: 'inherit', shell: true, env: { ...process.env, [envVar]: '1' } });
  child.on('exit', (code) => process.exit(code ?? 0));
}
