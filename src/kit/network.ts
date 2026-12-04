// BC6 app kit: the network block. A BC6 app never uses the network. Its screens are served from
// its own files at app://<host>/, with a strict Content-Security-Policy, and every other request
// is cancelled and recorded. Tests read the record to prove nothing was attempted.
import { net, protocol, session } from 'electron';
import { pathToFileURL } from 'node:url';
import { addressRule, appFilePath } from './networkRules';

export interface AppNetwork {
  /** The app's own address: 'scribeforge' serves the screens at app://scribeforge/. */
  host: string;
  contentSecurityPolicy: string;
  /** Headers added to every file served, and to trial mode's server: cross-origin isolation, for example. */
  headers?: Readonly<Record<string, string>>;
  /** The name of the global the whole-app tests read the record from, e.g. '__scribeforgeBlocked'. */
  recordName: string;
}

export function networkGuard(app: AppNetwork) {
  const origin = `app://${app.host}`;
  const extra = Object.entries(app.headers ?? {});
  /** Requests that were cancelled. */
  const blocked: string[] = [];
  (globalThis as Record<string, unknown>)[app.recordName] = blocked;

  return {
    origin,
    blocked,

    /** Must run before the app is ready. */
    registerAppScheme(): void {
      protocol.registerSchemesAsPrivileged([
        { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
      ]);
    },

    /** Serves files from `rendererDir` at app://<host>/..., never anything outside it. */
    serveApp(rendererDir: string): void {
      protocol.handle('app', async (request) => {
        const full = appFilePath(rendererDir, request.url, app.host);
        if (full === null) return new Response('Not found', { status: 404 });
        const res = await net.fetch(pathToFileURL(full).toString());
        const headers = new Headers(res.headers);
        headers.set('Content-Security-Policy', app.contentSecurityPolicy);
        headers.set('X-Content-Type-Options', 'nosniff');
        for (const [k, v] of extra) headers.set(k, v);
        if (full.endsWith('.mjs') || full.endsWith('.js')) headers.set('Content-Type', 'text/javascript');
        if (full.endsWith('.wasm')) headers.set('Content-Type', 'application/wasm');
        return new Response(res.body, { status: res.status, headers });
      });
    },

    /**
     * Cancels every request that isn't the app's own files. `devServer` is the trial-mode
     * address (http://localhost:...), allowed only while trial mode runs from source.
     */
    blockNetwork(rendererDir: string, devServer: string | undefined): void {
      const allowed = addressRule(origin, rendererDir, devServer);
      session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
        if (allowed(details.url)) {
          callback({});
        } else {
          blocked.push(details.url);
          callback({ cancel: true });
        }
      });

      // Trial mode's window gets the same extra headers as the built app's: the dev server's own
      // headers don't reach the window, so they're added here.
      if (devServer && extra.length > 0) {
        const devOrigin = new URL(devServer).origin;
        session.defaultSession.webRequest.onHeadersReceived({ urls: [`${devOrigin}/*`] }, (details, callback) => {
          const responseHeaders = { ...(details.responseHeaders ?? {}) };
          for (const [k, v] of extra) responseHeaders[k] = [v];
          callback({ responseHeaders });
        });
      }

      // No camera, microphone, notifications, location or anything else a page could ask for.
      session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
      session.defaultSession.setPermissionCheckHandler(() => false);
    },
  };
}
