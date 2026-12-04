import { networkGuard } from '../kit/network';

// PixelPhantΩ Studio never uses the network. The block itself is the BC6 app kit's (src/kit/network.ts):
// the screens are served from the app's own files at app://pixelphant, with this
// Content-Security-Policy, and every other request is cancelled and recorded. Tests read the
// record to prove nothing was attempted.

export const CONTENT_SECURITY_POLICY = [
  "default-src 'none'",
  // WebAssembly runs ONNX Runtime, for speech to text (stop 3f); no other code can be evaluated.
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  // Media is read through the bridge into memory and played from blob: addresses.
  "media-src 'self' blob:",
  "font-src 'self' data:",
  "connect-src 'self' data: blob:",
  "worker-src 'self' blob:",
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

/**
 * Headers that make the window cross-origin isolated: nothing from another origin can be loaded
 * or open it. So speech to text can use several threads (stop 3f). Trial mode gets them too.
 */
export const ISOLATION_HEADERS = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
  'Cross-Origin-Resource-Policy': 'same-origin',
} as const;

const guard = networkGuard({
  host: 'pixelphant',
  contentSecurityPolicy: CONTENT_SECURITY_POLICY,
  headers: ISOLATION_HEADERS,
  recordName: '__pixelphantBlocked',
});

export const APP_ORIGIN = guard.origin;
/** Requests that were cancelled. Read by the whole-app tests. */
export const blockedRequests = guard.blocked;
/** Must run before the app is ready. */
export const registerAppScheme = guard.registerAppScheme;
export const serveApp = guard.serveApp;
export const blockNetwork = guard.blockNetwork;
