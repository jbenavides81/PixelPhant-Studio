// Drag and drop between the app's own panels, and from Windows' File Explorer.
import { DIRECTIONS, TRANSITIONS, type Direction, type TransitionKind } from '../../../shared/transitions';
import { TITLE_STYLES, type TitleStyle } from '../../../shared/titles';
const api = window.pixelphant;

/** The app's own drag type: a JSON list of file paths (from the Explorer tab). */
export const PATHS_TYPE = 'application/x-pixelphant-paths';

/** Project media dragged from the Project media list: a JSON list of media ids. */
export const MEDIA_TYPE = 'application/x-pixelphant-media';

/**
 * What the app itself is dragging right now. A drop target can't read a drag's data until the
 * drop, but the timeline wants to show where the clips will land while you drag.
 */
export let dragging: { mediaIds?: string[]; paths?: string[]; transition?: DraggedTransition; title?: TitleStyle } | null = null;

/** A title style dragged from the Titles tab (stop 2e). */
export const TITLE_TYPE = 'application/x-pixelphant-title';

export function setDraggedTitle(event: React.DragEvent, style: TitleStyle): void {
  event.dataTransfer.setData(TITLE_TYPE, style);
  event.dataTransfer.effectAllowed = 'copy';
  dragging = { title: style };
}

export function carriesTitle(event: React.DragEvent): boolean {
  return [...event.dataTransfer.types].includes(TITLE_TYPE);
}

/** The title style a drop carries, checked. */
export function droppedTitle(event: React.DragEvent): TitleStyle | null {
  const s = event.dataTransfer.getData(TITLE_TYPE);
  return TITLE_STYLES.some((t) => t.id === s) ? (s as TitleStyle) : null;
}

/** A transition dragged from the Transitions tab (stop 2d). */
export interface DraggedTransition {
  kind: TransitionKind;
  dir?: Direction;
}

export const TRANSITION_TYPE = 'application/x-pixelphant-transition';

export function setDraggedTransition(event: React.DragEvent, t: DraggedTransition): void {
  event.dataTransfer.setData(TRANSITION_TYPE, JSON.stringify(t));
  event.dataTransfer.effectAllowed = 'copy';
  dragging = { transition: t };
}

export function carriesTransition(event: React.DragEvent): boolean {
  return [...event.dataTransfer.types].includes(TRANSITION_TYPE);
}

/** The transition a drop carries, checked: only the five there are, and the four ways. */
export function droppedTransition(event: React.DragEvent): DraggedTransition | null {
  try {
    const t = JSON.parse(event.dataTransfer.getData(TRANSITION_TYPE) || 'null') as Partial<DraggedTransition> | null;
    if (!t || !TRANSITIONS.some((x) => x.id === t.kind)) return null;
    return { kind: t.kind!, ...(DIRECTIONS.some((d) => d.id === t.dir) ? { dir: t.dir } : {}) };
  } catch {
    return null;
  }
}
document.addEventListener('dragend', () => (dragging = null));
document.addEventListener('drop', () => setTimeout(() => (dragging = null)));

export function setDraggedMedia(event: React.DragEvent, ids: string[]): void {
  event.dataTransfer.setData(MEDIA_TYPE, JSON.stringify(ids));
  event.dataTransfer.effectAllowed = 'copy';
  dragging = { mediaIds: ids };
}

export function carriesMedia(event: React.DragEvent): boolean {
  return [...event.dataTransfer.types].includes(MEDIA_TYPE);
}

export function droppedMedia(event: React.DragEvent): string[] {
  try {
    const list = JSON.parse(event.dataTransfer.getData(MEDIA_TYPE) || '[]');
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function setDraggedPaths(event: React.DragEvent, paths: string[]): void {
  dragging = { paths };
  event.dataTransfer.setData(PATHS_TYPE, JSON.stringify(paths));
  event.dataTransfer.setData('text/plain', paths.join('\n'));
  event.dataTransfer.effectAllowed = 'copy';
}

/** Whether a drag carries files (from the Explorer tab or from Windows). */
export function carriesFiles(event: React.DragEvent): boolean {
  const types = [...event.dataTransfer.types];
  return types.includes(PATHS_TYPE) || types.includes('Files');
}

/** The file paths a drop carries, from either source. */
export function droppedPaths(event: React.DragEvent): string[] {
  const own = event.dataTransfer.getData(PATHS_TYPE);
  if (own) {
    try {
      const list = JSON.parse(own);
      if (Array.isArray(list)) return list.filter((p): p is string => typeof p === 'string');
    } catch {
      return [];
    }
  }
  return [...event.dataTransfer.files].map((f) => api.pathForFile(f)).filter((p) => p.length > 0);
}
