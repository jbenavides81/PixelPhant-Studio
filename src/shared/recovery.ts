import { MAX_PROJECT_BYTES, parseProject, serializeProject, type Project } from './project';

// Recovery files (stop 1d, the Custodian). While a project has unsaved changes, autosave writes a
// copy of it to `Recovery\<id>.recovery` in the app's data folder, never next to the real project
// and never over it. Saving, or choosing to discard the changes, removes the copy. If the app
// crashes or is forced to close, the copy is still there, and the next launch offers it back.

export const RECOVERY_FORMAT = 'pixelphant-recovery';
export const RECOVERY_VERSION = 1;
export const RECOVERY_EXTENSION = 'recovery';
/** Changes since the last autosave that count as a big edit: autosave runs straight away. */
export const BIG_EDIT_CHANGES = 25;

const ID = /^[A-Za-z0-9-]{8,64}$/;

/** A recovery id: letters, digits and dashes only, so it's always a safe file name. */
export function isRecoveryId(id: unknown): id is string {
  return typeof id === 'string' && ID.test(id);
}

export interface RecoveryCopy {
  /** When autosave wrote it, as an ISO time. */
  savedAt: string;
  /** The project file it belongs to, or null if the project was never saved. */
  projectPath: string | null;
  project: Project;
}

export function serializeRecovery(copy: RecoveryCopy): string {
  // serializeProject checks the project first: an invalid project is never written.
  const project = JSON.parse(serializeProject(copy.project)) as unknown;
  return `${JSON.stringify({ format: RECOVERY_FORMAT, version: RECOVERY_VERSION, savedAt: copy.savedAt, projectPath: copy.projectPath, project })}\n`;
}

export type RecoveryParse = { ok: true; copy: RecoveryCopy } | { ok: false; problem: string };

const DAMAGED = "This recovery copy is damaged, so it can't be recovered.";

/** Reads a recovery file's text. Never throws. */
export function parseRecovery(text: string): RecoveryParse {
  if (text.length > MAX_PROJECT_BYTES) return { ok: false, problem: DAMAGED };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, problem: DAMAGED };
  }
  const r = raw as Record<string, unknown> | null;
  if (typeof r !== 'object' || r === null || r.format !== RECOVERY_FORMAT || r.version !== RECOVERY_VERSION) return { ok: false, problem: DAMAGED };
  if (typeof r.savedAt !== 'string' || Number.isNaN(Date.parse(r.savedAt))) return { ok: false, problem: DAMAGED };
  const projectPath = r.projectPath;
  if (projectPath !== null && (typeof projectPath !== 'string' || projectPath.length === 0 || projectPath.length > 4096)) return { ok: false, problem: DAMAGED };
  const parsed = parseProject(JSON.stringify(r.project ?? null));
  if (!parsed.ok) {
    // A copy made by a newer version says so; anything else is damaged.
    return { ok: false, problem: parsed.problem.includes('newer version') ? parsed.problem : DAMAGED };
  }
  return { ok: true, copy: { savedAt: r.savedAt, projectPath, project: parsed.project } };
}

/** How many clips a project has, for the recovery list. */
export function clipCount(project: Project): number {
  return project.tracks.reduce((n, t) => n + t.clips.length, 0);
}
