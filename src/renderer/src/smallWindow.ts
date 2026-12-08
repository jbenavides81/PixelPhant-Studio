import { useSyncExternalStore } from 'react';

// Small windows (docs/Plan_SmallScreens.md): narrower than 1180 or shorter than 760 pixels inside
// the window, as on a 1366 × 768 laptop or a 1024 × 768 projector. The app's first window size
// (1280 × 860, 1266 × 797 inside) isn't small. The same query is in styles.css, under "small windows".

/** The media query for a small window, in CSS pixels (Windows' own pixels at any display scaling). */
export const SMALL_WINDOW_QUERY = '(max-width: 1179px), (max-height: 759px)';

/** The least room (pixels) the panels and preview keep above the timeline in a small window. */
export const SMALL_ROOM_ABOVE_PX = 300;

export function isSmallWindow(): boolean {
  return window.matchMedia(SMALL_WINDOW_QUERY).matches;
}

function subscribe(onChange: () => void): () => void {
  const query = window.matchMedia(SMALL_WINDOW_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

/** True while the window is small; changes as it's resized. */
export function useSmallWindow(): boolean {
  return useSyncExternalStore(subscribe, isSmallWindow);
}
