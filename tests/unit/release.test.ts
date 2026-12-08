// Stop 4e's required checks (docs/Plan_Phase4.md, section 7): the release script refuses
// uncommitted changes, another branch, a version already released, a missing changelog section,
// out-of-date notices and a speech model that isn't the measured one; the checksum file is in the
// usual layout; the release is only the installer, the checksum file and the notes, with no update
// files; nothing personal goes into them. (That the program and app.asar come out the same on two
// builds is checked by the release script itself.) Adapted from ScribeForge's tests/unit/release.test.ts.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { changelogSection, checksumFile, isUpdateFile, personalDetails, refusals, releaseFileNames, releaseNotes } from '../../scripts/release-checks.mjs';
import { RELEASES_URL } from '../../src/shared/links';

const ROOT = path.resolve(import.meta.dirname, '../..');
/** A file's text, with Windows line endings (as Git checks files out on Windows) made plain. */
const read = (file: string) => readFileSync(path.join(ROOT, file), 'utf8').replace(/\r\n/g, '\n');
const { version } = JSON.parse(read('package.json')) as { version: string };
const changelog = read('CHANGELOG.md');
const ready = { version: '3.4.0', changes: [] as string[], branch: 'main', tags: ['v3.3.0'], changelog: '## 3.4.0 (2026-12-04)\n\n- New things.\n\n## 3.3.0\n\n- Old things.\n', noticesFresh: true, modelProblems: [] as string[] };
const sums = [
  { name: 'PixelPhant-Studio-Setup-3.4.0.exe', sha256: 'a'.repeat(64) },
  { name: 'PixelPhant Studio.exe', sha256: 'b'.repeat(64) },
  { name: 'resources/app.asar', sha256: 'c'.repeat(64) },
  { name: 'resources/models/whisper-base/config.json', sha256: 'd'.repeat(64) },
];

describe('the changelog', () => {
  it('has a section for this version, and a dated section for every version back to 0.1.0, newest first', () => {
    expect(changelogSection(changelog, version)).toBeTruthy();
    const versions = [...changelog.matchAll(/^## (\d+)\.(\d+)\.(\d+) \((\d{4}-\d{2}-\d{2})\)$/gm)].map((m) => [Number(m[1]), Number(m[2]), Number(m[3])]);
    expect(versions.length).toBe([...changelog.matchAll(/^## /gm)].length);
    expect(versions.at(-1)).toEqual([0, 1, 0]);
    for (let i = 1; i < versions.length; i++) {
      const [a, b] = [versions[i - 1], versions[i]];
      expect(a[0] * 1e6 + a[1] * 1e3 + a[2], `${a.join('.')} before ${b.join('.')}`).toBeGreaterThan(b[0] * 1e6 + b[1] * 1e3 + b[2]);
    }
  });

  it('a section is the text under its heading, up to the next one', () => {
    expect(changelogSection(ready.changelog, '3.4.0')).toBe('- New things.');
    expect(changelogSection(ready.changelog, '3.3.0')).toBe('- Old things.');
    expect(changelogSection(ready.changelog, '3.4.1')).toBeNull();
    expect(changelogSection('## 3.40.0\n\n- Other.\n', '3.4.0')).toBeNull(); // not 3.40.0
    expect(changelogSection('## 4.0.0\n\n', '4.0.0')).toBeNull(); // empty
  });
});

describe('the release script refuses', () => {
  it('nothing, when everything is ready', () => {
    expect(refusals(ready)).toEqual([]);
  });

  it('uncommitted changes, another branch, a version already released, no changelog section, out-of-date notices and a different speech model', () => {
    expect(refusals({ ...ready, changes: [' M README.md'] })).toEqual([expect.stringMatching(/changes that aren't committed \(1 file\)/)]);
    expect(refusals({ ...ready, branch: 'phase-4' })).toEqual([expect.stringMatching(/"phase-4" branch\. Releases are made from main/)]);
    expect(refusals({ ...ready, tags: ['v3.3.0', 'v3.4.0'] })).toEqual([expect.stringMatching(/3\.4\.0 is already released/)]);
    expect(refusals({ ...ready, changelog: '## 3.3.0\n\n- Old.\n' })).toEqual([expect.stringMatching(/CHANGELOG\.md has no section for 3\.4\.0/)]);
    expect(refusals({ ...ready, noticesFresh: false })).toEqual([expect.stringMatching(/THIRD-PARTY-NOTICES\.md is out of date/)]);
    expect(refusals({ ...ready, modelProblems: ['tokenizer.json'] })).toEqual([expect.stringMatching(/speech model isn't the one measured and tested \(tokenizer\.json is missing or different\)\. Run "npm run models"/)]);
    expect(refusals({ ...ready, modelProblems: ['a', 'b'] })).toEqual([expect.stringMatching(/\(2 files are missing or different\)/)]);
    expect(refusals({ ...ready, version: '3.4' })).toHaveLength(2); // not three numbers, and no section
    expect(refusals({ ...ready, changes: ['?? a', ' M b'], branch: 'x', noticesFresh: false })).toHaveLength(3);
  });
});

describe('the release files', () => {
  it('have names without spaces or Ω, which GitHub keeps as they are; the installer is named as the build names it', () => {
    const names = releaseFileNames('3.4.0');
    expect(names).toEqual({ installer: 'PixelPhant-Studio-Setup-3.4.0.exe', sums: 'PixelPhant-Studio-3.4.0-SHA256SUMS.txt', notes: 'PixelPhant-Studio-3.4.0-notes.md' });
    for (const name of Object.values(names)) expect(name).toMatch(/^[\w.-]+$/);
    const artifact = /^ {2}artifactName: (.+)$/m.exec(read('electron-builder.yml'))?.[1];
    expect(artifact?.replace('${version}', '3.4.0').replace('${ext}', 'exe')).toBe(names.installer);
  });

  it('the checksum file is in the layout sha256sum and Get-FileHash comparisons expect', () => {
    const text = checksumFile(sums);
    expect(text.split('\n').filter(Boolean)).toEqual([
      `${'a'.repeat(64)}  PixelPhant-Studio-Setup-3.4.0.exe`,
      `${'b'.repeat(64)}  PixelPhant Studio.exe`,
      `${'c'.repeat(64)}  resources/app.asar`,
      `${'d'.repeat(64)}  resources/models/whisper-base/config.json`,
    ]);
  });

  it("the notes give what's new, how to install, and how to check the download, with the installer's checksum as PowerShell shows it", () => {
    const notes = releaseNotes('3.4.0', '- New things.', sums);
    expect(notes).toMatch(/^# PixelPhantΩ Studio 3\.4\.0\n\n- New things\.\n/);
    expect(notes).toContain('Get-FileHash ".\\PixelPhant-Studio-Setup-3.4.0.exe"');
    expect(notes).toContain('**PixelPhant-Studio-3.4.0-SHA256SUMS.txt**');
    expect(notes).toContain('A'.repeat(64));
    expect(notes).toContain(`| \`resources/app.asar\` | \`${'c'.repeat(64)}\` |`);
    expect(notes).toContain(`| \`resources/models/whisper-base/config.json\` | \`${'d'.repeat(64)}\` |`);
    expect(notes).toContain('Windows protected your PC');
    expect(personalDetails(notes, 'pat')).toEqual([]);
  });

  it("this version's notes, from the real changelog, hold nothing personal", () => {
    expect(personalDetails(releaseNotes(version, changelogSection(changelog, version)!, sums), 'nobody')).toEqual([]);
  });

  it('nothing personal: a user folder path, an email address or the user name is found', () => {
    expect(personalDetails('Built in C:\\Users\\Pat\\repos\\PixelPhant-Studio', 'nobody')).toEqual(['a path in a user folder (C:\\Users\\Pat)']);
    expect(personalDetails('Write to someone@example.com', 'nobody')).toEqual(['an email address']);
    expect(personalDetails('Made by Pat', 'pat')).toEqual(['the user name "pat"']);
    expect(personalDetails('Plain release notes', 'pat')).toEqual([]);
  });

  it('only the installer, the checksum file and the notes: the build makes no update files', () => {
    expect(['latest.yml', 'PixelPhant-Studio-Setup-3.4.0.exe.blockmap'].every(isUpdateFile)).toBe(true);
    expect(['PixelPhant-Studio-Setup-3.4.0.exe', 'PixelPhant-Studio-3.4.0-SHA256SUMS.txt'].some(isUpdateFile)).toBe(false);
    const builder = read('electron-builder.yml');
    expect(builder).toMatch(/^publish: null$/m);
    expect(builder).toMatch(/^ {2}differentialPackage: false$/m);
    expect(JSON.parse(read('package.json')).scripts.release).toBe('node scripts/release.mjs');
  });
});

describe('the releases page', () => {
  it("is this project's page on GitHub, over https", () => {
    expect(RELEASES_URL).toMatch(/^https:\/\/github\.com\/[\w-]+\/PixelPhant-Studio\/releases$/);
  });

  it('the main process opens only that address, never one from the screens', () => {
    const main = read('src/main/index.ts');
    expect([...main.matchAll(/shell\.openExternal\(([^)]*)\)/g)].map((m) => m[1])).toEqual(['RELEASES_URL']);
  });
});
