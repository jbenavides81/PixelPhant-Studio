// BC6 app kit: which addresses an app may load, and which file an app:// address means. Plain
// functions with no Electron, so they can be tested on their own. network.ts uses them.
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/**
 * The file an address like app://<host>/screens/index.html means, inside `root`; null for another
 * host or anything outside `root`. The bare address means index.html.
 */
export function appFilePath(root: string, address: string, host: string): string | null {
  const base = path.resolve(root);
  const url = new URL(address);
  if (url.host !== host) return null;
  const rel = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
  const full = path.resolve(path.join(base, rel));
  return full.startsWith(base + path.sep) ? full : null;
}

/**
 * Whether an address may be loaded: the app's own address, data:, blob: and devtools: addresses,
 * the app's own files on disk, and the trial-mode server (`devServer`, http://localhost:...) with
 * its live-reload socket. Everything else is blocked.
 */
export function addressRule(origin: string, rendererDir: string, devServer: string | undefined): (address: string) => boolean {
  const fileRoot = pathToFileURL(path.resolve(rendererDir)).toString().toLowerCase();
  const devOrigin = devServer ? new URL(devServer).origin : null;
  const devSocket = devOrigin ? devOrigin.replace(/^http/, 'ws') : null;
  return (address) => {
    if (address.startsWith(`${origin}/`)) return true;
    if (address.startsWith('data:') || address.startsWith('blob:') || address.startsWith('devtools:')) return true;
    if (address.toLowerCase().startsWith(fileRoot)) return true;
    if (devOrigin && (address.startsWith(devOrigin) || (devSocket !== null && address.startsWith(devSocket)))) return true;
    return false;
  };
}
