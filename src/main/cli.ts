// Rendering from the command line (stop 4b, docs/Plan_Phase4.md section 4). The program started
// with --render (through pixelphant.cmd) renders the project and exits, without showing a window:
// a hidden window runs the same export code as File > Export (src/renderer/src/cli/render.ts).
// It has the same network block as the app, only ever reads the project and its media, and writes
// the video as "<name>.partial" until it's finished. Its working data goes in a temporary folder
// that's removed afterwards, so it never touches the app's settings and can run while the app is open.
import { app, BrowserWindow, ipcMain } from 'electron';
import { existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { CliJob, CliReport } from '../shared/api';
import { exportableCaptionTracks } from '../shared/captions';
import { CLI_HELP, EXIT, parseCli, type RenderRequest } from '../shared/cli';
import { exportFileName, captionFileFor, extensionOf, durationText } from '../shared/exportPlan';
import { fileName, sizeText } from '../shared/media';
import { projectName, type Project } from '../shared/project';
import { folderOf, lutsUsed, resolveRelative } from '../shared/projectMedia';
import { allClips } from '../shared/timeline';
import { trackName } from '../shared/tracks';
import { ExportFiles } from './exportFiles';
import { closeMedia, facts, openMedia, readMedia } from './media';
import { APP_ORIGIN, blockedRequests, blockNetwork, registerAppScheme, serveApp } from './network';
import { isTestWindow } from './placement';
import { readProject } from './projects';

const here = import.meta.dirname;

const say = (line: string) => process.stdout.write(`${line}\n`);
const complain = (line: string) => process.stderr.write(`${line}\n`);

/** A problem found before rendering: what to say, and the exit code. */
class Stop extends Error {
  constructor(
    message: string,
    readonly code: number,
  ) {
    super(message);
  }
}

/** Each media file and LUT the project uses, found where it is (or by its path relative to the project, as the app does). */
function findMedia(project: Project, projectPath: string): Project {
  const used = new Set<string>([...allClips(project).flatMap((c) => (c.media ? [c.media] : [])), ...lutsUsed(project, { shownOnly: true })]);
  const missing: string[] = [];
  const media = project.media.map((m) => {
    if (!used.has(m.id)) return m;
    if (existsSync(m.path) && statSync(m.path).isFile()) return m;
    const moved = m.relativePath ? resolveRelative(folderOf(projectPath), m.relativePath) : '';
    if (moved && existsSync(moved) && statSync(moved).isFile()) return { ...m, path: moved };
    missing.push(m.path);
    return m;
  });
  if (missing.length) {
    throw new Stop(`${missing.length === 1 ? "A file the project uses isn't there" : `${missing.length} files the project uses aren't there`}:\n${missing.map((p) => `  ${p}`).join('\n')}\nOpen the project in PixelPhant Studio and use Find file, then save it.`, EXIT.file);
  }
  return { ...project, media };
}

/** A caption track by its name on the timeline (any letter case). */
function captionTrack(project: Project, name: string, choice: string): string {
  const tracks = exportableCaptionTracks(project);
  const t = tracks.find((x) => trackName(project, x).toLowerCase() === name.trim().toLowerCase());
  if (t) return t.id;
  throw new Stop(
    tracks.length ? `${choice}: there's no caption track called "${name}" with captions. The project's caption tracks are: ${tracks.map((x) => `"${trackName(project, x)}"`).join(', ')}.` : `${choice}: the project has no captions.`,
    EXIT.usage,
  );
}

/** The job for the hidden window, after checking everything that can be checked first. */
async function prepare(request: RenderRequest): Promise<{ job: CliJob; projectPath: string }> {
  const projectPath = path.resolve(request.project);
  const opened = await readProject(projectPath);
  if (!opened.ok) throw new Stop(opened.reason === 'cancelled' ? "The project couldn't be read." : opened.message, EXIT.file);
  const project = findMedia(opened.project, projectPath);
  const target = path.resolve(request.out ?? path.join(path.dirname(projectPath), exportFileName(projectName(projectPath), extensionOf(request.kind))));
  if (!existsSync(path.dirname(target))) throw new Stop(`That folder isn't there: ${path.dirname(target)}`, EXIT.file);
  const burn = request.burn !== undefined ? captionTrack(project, request.burn, '--captions') : null;
  const captionFile = request.captionFile !== undefined ? captionTrack(project, request.captionFile, '--caption-file') : null;
  const uses = project.media.map((m) => m.path.toLowerCase());
  if (uses.includes(target.toLowerCase()) || target.toLowerCase() === projectPath.toLowerCase()) throw new Stop("The project uses that file, so it can't be replaced. Choose another name with --out.", EXIT.file);
  if (!request.replace) {
    const there = [target, ...(captionFile ? [captionFileFor(target)] : [])].filter((p) => existsSync(p));
    if (there.length) throw new Stop(`${there.map((p) => fileName(p)).join(' and ')} ${there.length === 1 ? 'is' : 'are'} already there. Add --replace to replace ${there.length === 1 ? 'it' : 'them'}, or choose another name with --out.`, EXIT.file);
  }
  return { job: { project, projectPath, target, preset: request.preset, format: request.kind, burnCaptions: burn, captionFile, software: isTestWindow() && process.env.PIXELPHANT_EXPORT_SOFTWARE === '1' }, projectPath };
}

/** Renders as asked and exits with its code. Must be called before the app is ready. */
export function runCli(words: string[], rendererDir: string, devServer: string | undefined): void {
  const parsed = parseCli(words);
  if (!parsed.ok) {
    complain(parsed.error);
    complain('Type --help for the choices.');
    app.exit(EXIT.usage);
    return;
  }
  if (parsed.command.name === 'help') {
    say(CLI_HELP);
    app.exit(EXIT.done);
    return;
  }
  if (parsed.command.name === 'version') {
    say(`PixelPhant Studio ${app.getVersion()}`);
    app.exit(EXIT.done);
    return;
  }
  const request = parsed.command.request;
  // Its own throwaway data folder: the app's settings, cache and recovery copies are never touched.
  const data = mkdtempSync(path.join(tmpdir(), 'pixelphant-cli-'));
  app.setPath('userData', data);
  registerAppScheme();
  let exportFiles: ExportFiles | null = null;
  const finish = (code: number) => {
    exportFiles?.cancelAll();
    const blocked = blockedRequests.length;
    if (blocked) complain(`${blocked === 1 ? '1 network request was' : `${blocked} network requests were`} blocked.`);
    try {
      rmSync(data, { recursive: true, force: true });
    } catch {
      // Left for Windows to clear with the other temporary files.
    }
    app.exit(code);
  };
  // Ctrl+C: the partial file goes, and nothing is left behind.
  process.on('SIGINT', () => {
    complain('Stopped. Nothing was saved.');
    finish(EXIT.failed);
  });

  void app.whenReady().then(async () => {
    try {
      blockNetwork(rendererDir, devServer);
      serveApp(rendererDir);
      const { job } = await prepare(request);
      exportFiles = new ExportFiles(async () => request.replace);
      exportFiles.approve(job.target, request.replace);
      ipcMain.handle('media:facts', (_e, paths: unknown) => facts(paths));
      ipcMain.handle('media:open', (_e, p: unknown) => openMedia(p));
      ipcMain.handle('media:read', (_e, handle: unknown, start: unknown, end: unknown) => readMedia(handle, start, end));
      ipcMain.handle('media:close', (_e, handle: unknown) => closeMedia(handle));
      ipcMain.handle('export:begin', (_e, target: unknown, mediaPaths: unknown, captions: unknown) => exportFiles!.begin(target, mediaPaths, captions));
      ipcMain.handle('export:write', (_e, j: unknown, position: unknown, bytes: unknown) => exportFiles!.write(j, position, bytes));
      ipcMain.handle('export:finish', (_e, j: unknown) => exportFiles!.finish(j));
      ipcMain.handle('export:cancel', (_e, j: unknown) => exportFiles!.cancel(j));
      ipcMain.handle('cli:job', () => job);

      say(`Rendering ${fileName(job.projectPath)} to ${job.target}`);
      const started = Date.now();
      let lastLine = 0;
      const result = await new Promise<CliReport & { type: 'done' }>((resolve) => {
        const win = new BrowserWindow({
          show: false,
          width: 640,
          height: 360,
          webPreferences: {
            preload: path.join(here, '../preload/index.cjs'),
            sandbox: true,
            contextIsolation: true,
            nodeIntegration: false,
            webSecurity: true,
            spellcheck: false,
            // The hidden window must keep working although it's never shown.
            backgroundThrottling: false,
          },
        });
        win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
        win.webContents.on('will-navigate', (event) => event.preventDefault());
        win.webContents.on('render-process-gone', () => resolve({ type: 'done', ok: false, code: EXIT.failed, message: 'The render stopped unexpectedly. Nothing was saved.' }));
        ipcMain.on('cli:report', (event, report: CliReport) => {
          if (event.sender !== win.webContents || !report || typeof report !== 'object') return;
          if (report.type === 'start') say(report.line);
          else if (report.type === 'progress') {
            // A line every 2 seconds at most.
            if (Date.now() - lastLine < 2000 && report.frame < report.total) return;
            lastLine = Date.now();
            say(`  ${Math.floor((report.frame / Math.max(1, report.total)) * 100)}% (${report.frame} of ${report.total} frames)${report.left ? `, ${report.left}` : ''}`);
          } else if (report.type === 'done') resolve(report);
        });
        const base = devServer ? devServer.replace(/\/$/, '') : APP_ORIGIN;
        void win.loadURL(`${base}/index.html?render=1`);
      });
      if (result.ok) {
        say(`Made ${result.path} (${sizeText(result.bytes)}) in ${durationText(Date.now() - started)}.`);
        if (result.captions) say(result.captions.ok ? `And its captions, ${result.captions.path}.` : `The captions couldn't be written: ${result.captions.message}`);
        finish(result.captions && !result.captions.ok ? EXIT.failed : EXIT.done);
      } else {
        complain(result.message);
        finish(result.code);
      }
    } catch (e) {
      if (e instanceof Stop) {
        complain(e.message);
        finish(e.code);
      } else {
        complain(`The video couldn't be made: ${e instanceof Error ? e.message : String(e)}`);
        finish(EXIT.failed);
      }
    }
  });
}
