import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './fonts.css';
import './styles.css';
import { DEFAULT_SETTINGS } from '../../shared/settings';
import { applyAppearance } from './appearance';
import { App } from './App';

const root = createRoot(document.getElementById('root') as HTMLElement);

if (window.pixelphant && new URLSearchParams(location.search).has('render')) {
  // The command line's hidden window (stop 4b): no screens, only the render.
  void import('./cli/render').then((m) => m.renderFromCommandLine());
} else if (window.pixelphant) {
  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
} else {
  // Opened in an ordinary web browser (for example the trial-mode address), not in the
  // PixelPhantΩ Studio window: the screens can't open files or save settings from here.
  applyAppearance(DEFAULT_SETTINGS);
  root.render(
    <div className="pp-screen" data-testid="outside-app">
      <h1>PixelPhantΩ Studio runs as a Windows app</h1>
      <p>This page is only the screens' development address. Use the PixelPhantΩ Studio window that opened on your desktop.</p>
      <p className="pp-muted">If no window opened, start trial mode with: npm run trial</p>
    </div>,
  );
}
