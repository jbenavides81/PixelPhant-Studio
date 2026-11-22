// Drag and drop between the app's own panels, and from Windows' File Explorer.
const api = window.pixelphant;

/** The app's own drag type: a JSON list of file paths (from the Explorer tab). */
export const PATHS_TYPE = 'application/x-pixelphant-paths';

export function setDraggedPaths(event: React.DragEvent, paths: string[]): void {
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
