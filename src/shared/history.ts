// Undo and redo (Phase 0 plan, section 10): whole snapshots of the project, which is simple and
// safe at this size, up to 200 steps.
import type { Project } from './project';

export const UNDO_LIMIT = 200;

export interface History {
  past: Project[];
  future: Project[];
}

export const emptyHistory = (): History => ({ past: [], future: [] });

/** Records `before` as the step to go back to, after an edit. A new edit clears redo. */
export function record(h: History, before: Project): History {
  const past = [...h.past, before];
  return { past: past.length > UNDO_LIMIT ? past.slice(past.length - UNDO_LIMIT) : past, future: [] };
}

/** Goes back one step from `now`. */
export function undo(h: History, now: Project): { history: History; project: Project } | null {
  if (h.past.length === 0) return null;
  const project = h.past[h.past.length - 1];
  return { history: { past: h.past.slice(0, -1), future: [now, ...h.future] }, project };
}

/** Goes forward one step from `now`. */
export function redo(h: History, now: Project): { history: History; project: Project } | null {
  if (h.future.length === 0) return null;
  const [project, ...future] = h.future;
  return { history: { past: [...h.past, now], future }, project };
}
