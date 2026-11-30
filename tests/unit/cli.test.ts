import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CLI_HELP, cliWords, EXIT, parseCli } from '../../src/shared/cli';

// Stop 4b: rendering from the command line (docs/Plan_Phase4.md section 4). Which words start the
// command line, and what each asks for. The render itself is checked in tests/e2e/cli.spec.ts.

const exe = 'C:\\Programs\\PixelPhant Studio\\PixelPhant Studio.exe';
const ok = (words: string[]) => {
  const r = parseCli(words);
  if (!r.ok) throw new Error(r.error);
  return r.command;
};
const error = (words: string[]) => {
  const r = parseCli(words);
  if (r.ok) throw new Error('expected an error');
  return r.error;
};

describe('which words start the command line', () => {
  it('the launcher always starts with --cli; --render, --help and --version work straight on the program', () => {
    expect(cliWords([exe, '--cli', '--render', 'a.pphant'], false)).toEqual(['--render', 'a.pphant']);
    expect(cliWords([exe, '--cli'], false)).toEqual([]);
    expect(cliWords([exe, '--render', 'a.pphant'], false)).toEqual(['--render', 'a.pphant']);
    expect(cliWords([exe, '--version'], false)).toEqual(['--version']);
    expect(cliWords([exe, '/?'], false)).toEqual(['/?']);
  });

  it('opens the app as usual otherwise: no words, a project file, or test runners\' switches', () => {
    expect(cliWords([exe], false)).toBeNull();
    expect(cliWords([exe, 'C:\\Films\\a.pphant'], false)).toBeNull();
    expect(cliWords([exe, '--inspect=0', '--remote-debugging-port=0'], false)).toBeNull();
    expect(cliWords([exe, '--remote-debugging-port=0', '--cli', '--help'], false)).toEqual(['--help']);
  });

  it('skips the app folder when run from source', () => {
    expect(cliWords(['electron.exe', 'C:\\src\\PixelPhant-Studio', '--cli', '--render', 'a.pphant'], true)).toEqual(['--render', 'a.pphant']);
    expect(cliWords(['electron.exe', 'C:\\src\\PixelPhant-Studio'], true)).toBeNull();
  });
});

describe('what the words ask for', () => {
  it('renders with the usual choices: the project\'s own size, MP4, next to the project, never replacing', () => {
    expect(ok(['--render', 'My film.pphant'])).toEqual({ name: 'render', request: { project: 'My film.pphant', preset: 'match', kind: 'mp4', replace: false } });
  });

  it('takes every choice', () => {
    expect(ok(['--render', 'a.pphant', '--out', 'D:\\Out\\a.webm', '--preset', '1080P60', '--kind', 'webm-av1', '--captions', 'English', '--caption-file', 'French', '--replace'])).toEqual({
      name: 'render',
      request: { project: 'a.pphant', out: 'D:\\Out\\a.webm', preset: '1080p60', kind: 'webm-av1', burn: 'English', captionFile: 'French', replace: true },
    });
    expect(ok(['--render', 'a.pphant', '-o', 'b.mp4', '--preset', '4k30-hevc'])).toMatchObject({ request: { out: 'b.mp4', preset: '4k30-hevc' } });
    expect(ok(['--render=a.pphant', '--out=b.mp4'])).toMatchObject({ request: { project: 'a.pphant', out: 'b.mp4' } });
  });

  it('gives the help and the version', () => {
    expect(ok([])).toEqual({ name: 'help' });
    expect(ok(['--help'])).toEqual({ name: 'help' });
    expect(ok(['--render', 'a.pphant', '-h'])).toEqual({ name: 'help' });
    expect(ok(['/?'])).toEqual({ name: 'help' });
    expect(ok(['--version'])).toEqual({ name: 'version' });
  });

  it('says plainly what it can\'t follow', () => {
    expect(error(['--out', 'a.mp4'])).toBe('Say which project to render: --render "My film.pphant".');
    expect(error(['--render'])).toBe('--render needs a value after it.');
    expect(error(['--render', 'a.pphant', '--colour', 'red'])).toBe('"--colour" isn\'t one of the choices.');
    expect(error(['--render', 'a.pphant', 'b.mp4'])).toContain('"b.mp4" isn\'t one of the choices.');
    expect(error(['--render', 'a.pphant', '--preset', '8k'])).toBe('--preset must be one of: project, 1080p30, 1080p60, 4k30, 4k30-hevc.');
    expect(error(['--render', 'a.pphant', '--kind', 'mov'])).toBe('--kind must be one of: mp4, webm-vp9, webm-av1.');
    expect(error(['--render', 'a.pphant', '--kind', 'webm-vp9', '--preset', '4k30-hevc'])).toBe('The 4k30-hevc preset is for MP4 only.');
    expect(error(['--render', 'a.pphant', '--out', 'a.webm'])).toBe('--out must end in .mp4 for --kind mp4.');
    expect(error(['--render', 'a.pphant', '--kind', 'webm-vp9', '--out', 'a.mp4'])).toBe('--out must end in .webm for --kind webm-vp9.');
  });
});

describe('the help and the launcher', () => {
  it('the help lists every choice and the exit codes', () => {
    for (const word of ['--render', '--out', '--preset', '--kind', '--captions', '--caption-file', '--replace', '--help', '--version']) expect(CLI_HELP).toContain(word);
    expect(CLI_HELP).toContain(`Exit codes: ${EXIT.done} made; ${EXIT.usage} the words couldn't be followed; ${EXIT.file} a problem with a file`);
    for (const line of CLI_HELP.split('\n')) expect(line.length).toBeLessThanOrEqual(100);
  });

  it('pixelphant.cmd runs the program next to it with --cli, keeps Windows line ends, and passes the exit code back', () => {
    const cmd = readFileSync('build/pixelphant.cmd', 'utf8');
    expect(cmd).toContain('"%~dp0PixelPhant Studio.exe" --cli %*');
    expect(cmd).toContain('exit /b %ERRORLEVEL%');
    expect(cmd.split('\r\n').length).toBeGreaterThan(3);
    expect(readFileSync('electron-builder.yml', 'utf8')).toContain('from: build/pixelphant.cmd');
  });
});
