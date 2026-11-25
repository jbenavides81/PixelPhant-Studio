// The real installer (release/PixelPhant-Studio-Setup-<version>.exe, from "npm run dist"):
// installs the app for this Windows user only, into a throwaway folder, starts it (also in trial
// mode), then uninstalls it and checks that the owner's projects and the app's data are still
// there. It never runs if PixelPhantΩ Studio is already installed, so a real install is never
// touched. Run with "npm run e2e:installer".
import { expect, test } from '@playwright/test';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { answerDialogs, blockedRequests, FIXTURES, goTo, hashes, launch, newProject, ROOT, tempDir, VERSION } from './helpers';

const INSTALLER = path.join(ROOT, 'release', `PixelPhant-Studio-Setup-${VERSION}.exe`);

interface Installed {
  entry: { DisplayName: string; DisplayVersion: string; Publisher: string | null; QuietUninstallString: string } | null;
  startMenu: string[];
  desktop: string[];
}

/** What Windows knows about PixelPhantΩ Studio: its "Installed apps" entry and its shortcuts. */
function installed(): Installed {
  const script = `
    [Console]::OutputEncoding = [Text.Encoding]::UTF8
    $e = Get-ChildItem 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall' | Get-ItemProperty | Where-Object { $_.DisplayName -like 'PixelPhant*' } | Select-Object -First 1 DisplayName, DisplayVersion, Publisher, QuietUninstallString
    $s = @(Get-ChildItem (Join-Path $env:APPDATA 'Microsoft\\Windows\\Start Menu\\Programs') -Filter 'PixelPhant*.lnk' | ForEach-Object Name)
    $d = @(Get-ChildItem ([Environment]::GetFolderPath('Desktop')) -Filter 'PixelPhant*.lnk' | ForEach-Object Name)
    @{ entry = $e; startMenu = $s; desktop = $d } | ConvertTo-Json -Compress -Depth 3`;
  const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8' });
  const found = JSON.parse(out) as Installed;
  // Windows PowerShell writes "nothing found" as {}.
  return { ...found, entry: found.entry?.DisplayName ? found.entry : null };
}

const sha = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');

/** Waits for the uninstaller, which runs a copy of itself from the temp folder and returns at once. */
async function waitUntilGone(dir: string): Promise<void> {
  for (let i = 0; i < 120 && (existsSync(path.join(dir, 'PixelPhant Studio.exe')) || installed().entry); i++) await new Promise((r) => setTimeout(r, 500));
}

test('install, start, trial mode and uninstall: the owner’s projects and data stay', async ({}, info) => {
  test.setTimeout(300_000);
  test.skip(!existsSync(INSTALLER), `Run "npm run dist" first (${path.basename(INSTALLER)}).`);
  test.skip(installed().entry !== null, 'PixelPhantΩ Studio is installed on this PC; the installer test never touches a real install.');

  const before = hashes(FIXTURES);
  // A folder without spaces: the installer's /D= option takes the rest of the line as the path.
  const dir = path.join(mkdtempSync(path.join(tmpdir(), 'pixelphant-install-')), 'PixelPhant Studio');
  const exe = path.join(dir, 'PixelPhant Studio.exe');
  // The uninstaller must leave the app's own data folders (settings, recovery copies) alone.
  // Where they don't exist yet, the test makes them with a marker file, and removes them after.
  const made: string[] = [];
  const marks: string[] = [];
  for (const name of ['PixelPhant Studio', 'PixelPhant Studio Trial']) {
    const d = path.join(process.env.APPDATA ?? '', name);
    if (!process.env.APPDATA || existsSync(d)) continue;
    mkdirSync(d);
    made.push(d);
    const f = path.join(d, 'installer-test.txt');
    writeFileSync(f, 'kept');
    marks.push(f);
  }
  try {
    // Silent, for this user only: no administrator prompt.
    const run = spawnSync(INSTALLER, ['/S', '/currentuser', `/D=${dir}`], { timeout: 240_000 });
    expect(run.status).toBe(0);

    // What it put on the PC.
    expect(existsSync(exe)).toBe(true);
    for (const f of ['Uninstall PixelPhant Studio.exe', 'LICENSES.chromium.html', 'resources/THIRD-PARTY-NOTICES.md', 'resources/LICENSE', 'resources/app.asar']) {
      expect(existsSync(path.join(dir, f)), f).toBe(true);
    }
    expect(readFileSync(path.join(dir, 'resources/THIRD-PARTY-NOTICES.md'), 'utf8')).toBe(readFileSync(path.join(ROOT, 'THIRD-PARTY-NOTICES.md'), 'utf8'));
    const now = installed();
    expect(now.entry).toMatchObject({ DisplayName: 'PixelPhantΩ Studio', DisplayVersion: VERSION, Publisher: 'BC6' });
    expect(now.entry?.QuietUninstallString).toContain(dir);
    expect(now.startMenu).toEqual(['PixelPhantΩ Studio.lnk']);
    expect(now.desktop).toEqual(['PixelPhantΩ Studio.lnk']);

    // It starts, shows its version and notices, and saves a project.
    const projects = tempDir();
    const project = path.join(projects, 'Kept after uninstall Ω.pphant');
    const data = tempDir();
    {
      const { app, win } = await launch(info.project.name, data, {}, exe);
      await goTo(win, 'About');
      await expect(win.getByTestId('about-version')).toHaveText(`Version ${VERSION}`);
      await win.getByText('Third-party notices', { exact: true }).click();
      await expect(win.getByTestId('notices')).toContainText('mediabunny 1.66.2');
      await newProject(win, '1080p, 30 frames a second');
      await answerDialogs(app, { saveAs: project });
      await win.getByRole('button', { name: 'Save project' }).click();
      await expect(win.getByTestId('save-state')).toHaveText('All changes saved');
      expect(await blockedRequests(app)).toEqual([]);
      await app.close();
    }
    // Trial mode, on the installed app.
    {
      const { app, win } = await launch(info.project.name, tempDir(), { PIXELPHANT_TRIAL: '1' }, exe);
      await expect(win.getByTestId('trial-badge')).toHaveText('Trial mode: separate test data');
      expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getTitle())).toBe('PixelPhantΩ Studio (trial)');
      expect(await blockedRequests(app)).toEqual([]);
      await app.close();
    }
    const projectHash = sha(project);

    // Uninstall, silently.
    const un = spawnSync(path.join(dir, 'Uninstall PixelPhant Studio.exe'), ['/currentuser', '/S'], { timeout: 120_000 });
    expect(un.status).toBe(0);
    await waitUntilGone(dir);
    expect(existsSync(exe)).toBe(false);
    expect(installed()).toEqual({ entry: null, startMenu: [], desktop: [] });
    // The owner's project and the app's data folder are left alone.
    expect(sha(project)).toBe(projectHash);
    expect(existsSync(data)).toBe(true);
    for (const f of marks) expect(readFileSync(f, 'utf8'), f).toBe('kept');
    expect(hashes(FIXTURES)).toEqual(before);
  } finally {
    for (const d of made) rmSync(d, { recursive: true, force: true });
    // If anything failed half-way, never leave an install behind.
    const left = installed().entry;
    if (left && existsSync(path.join(dir, 'Uninstall PixelPhant Studio.exe'))) {
      spawnSync(path.join(dir, 'Uninstall PixelPhant Studio.exe'), ['/currentuser', '/S'], { timeout: 120_000 });
      await waitUntilGone(dir);
    }
    rmSync(path.dirname(dir), { recursive: true, force: true, maxRetries: 3 });
  }
});
