// Makes an MP4 bigger than 2 GB from a small fixture, for the file bridge's big-file check,
// without encoding gigabytes of video: zero padding is put at the start of the media data, and
// every chunk offset in the file's index (stco/co64) is moved along by the same amount.
import { closeSync, openSync, readFileSync, writeSync, ftruncateSync } from 'node:fs';

function boxes(buf: Buffer, start: number, end: number): { type: string; start: number; size: number; header: number }[] {
  const out = [];
  let at = start;
  while (at + 8 <= end) {
    let size = buf.readUInt32BE(at);
    const type = buf.toString('latin1', at + 4, at + 8);
    let header = 8;
    if (size === 1) {
      size = Number(buf.readBigUInt64BE(at + 8));
      header = 16;
    } else if (size === 0) size = end - at;
    out.push({ type, start: at, size, header });
    at += size;
  }
  return out;
}

const CONTAINERS = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl']);

function patchOffsets(buf: Buffer, start: number, end: number, add: number): number {
  let patched = 0;
  for (const b of boxes(buf, start, end)) {
    const body = b.start + b.header;
    if (CONTAINERS.has(b.type)) patched += patchOffsets(buf, body, b.start + b.size, add);
    else if (b.type === 'stco') {
      const n = buf.readUInt32BE(body + 4);
      for (let i = 0; i < n; i++) {
        const at = body + 8 + i * 4;
        const v = buf.readUInt32BE(at) + add;
        if (v > 0xffffffff) throw new Error('Offset too big for stco; use less padding');
        buf.writeUInt32BE(v, at);
      }
      patched += n;
    } else if (b.type === 'co64') {
      const n = buf.readUInt32BE(body + 4);
      for (let i = 0; i < n; i++) {
        const at = body + 8 + i * 8;
        buf.writeBigUInt64BE(buf.readBigUInt64BE(at) + BigInt(add), at);
      }
      patched += n;
    }
  }
  return patched;
}

/** Writes `dest`: `src` with `pad` zero bytes added before its media data. Returns the new size. */
export function makeBigMp4(src: string, dest: string, pad: number): number {
  const buf = Buffer.from(readFileSync(src));
  const top = boxes(buf, 0, buf.length);
  const mdat = top.find((b) => b.type === 'mdat');
  const moov = top.find((b) => b.type === 'moov');
  if (!mdat || !moov || moov.start > mdat.start) throw new Error('Expected the index (moov) before the media data (mdat)');
  if (mdat.header !== 8 || mdat.size + pad > 0xffffffff) throw new Error('Expected a small mdat');
  if (patchOffsets(buf, moov.start + moov.header, moov.start + moov.size, pad) === 0) throw new Error('No chunk offsets found');
  buf.writeUInt32BE(mdat.size + pad, mdat.start);
  const headEnd = mdat.start + mdat.header;
  const fd = openSync(dest, 'w');
  try {
    writeSync(fd, buf, 0, headEnd, 0);
    ftruncateSync(fd, headEnd + pad);
    writeSync(fd, buf, headEnd, buf.length - headEnd, headEnd + pad);
  } finally {
    closeSync(fd);
  }
  return buf.length + pad;
}
