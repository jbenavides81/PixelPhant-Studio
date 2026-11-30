// Writing files safely: the BC6 app kit's (src/kit/fileWrite.ts). Never over an existing file by
// accident, and never half a file.
import { writeSafely as kitWriteSafely } from '../kit/fileWrite';

export { samePath, uniquePath } from '../kit/fileWrite';

/** Writes to `<target>.pixelphant-saving` first, then puts it in place, so a failed save never leaves half a file. */
export function writeSafely(target: string, bytes: Uint8Array): void {
  kitWriteSafely(target, bytes, 'pixelphant');
}
