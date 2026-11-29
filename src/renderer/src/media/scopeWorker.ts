/// <reference lib="webworker" />
// The scopes' work (stop 3c), away from the window's own thread so it never holds up playback:
// reading the frame's small copy back from the graphics card, and working out the waveform, the
// vectorscope and the histogram as pictures (src/shared/scopes.ts). The Scopes tab only puts the
// three pictures on its canvases.

import { HIST_HEIGHT, histogram, histogramImage, LEVELS, vectorscope, vectorscopeImage, waveform, waveformImage } from '../../../shared/scopes';

export interface ScopeResult {
  width: number;
  wave: Uint8ClampedArray<ArrayBuffer>;
  vector: Uint8ClampedArray<ArrayBuffer>;
  hist: Uint8ClampedArray<ArrayBuffer>;
}

let canvas: OffscreenCanvas | null = null;
let g: OffscreenCanvasRenderingContext2D | null = null;

self.onmessage = (e: MessageEvent<{ bitmap: ImageBitmap }>) => {
  const b = e.data.bitmap;
  const { width, height } = b;
  if (!canvas || canvas.width !== width || canvas.height !== height) {
    canvas = new OffscreenCanvas(width, height);
    g = canvas.getContext('2d', { willReadFrequently: true });
  }
  g!.clearRect(0, 0, width, height);
  g!.drawImage(b, 0, 0);
  b.close();
  const image = g!.getImageData(0, 0, width, height);
  const wave = new Uint8ClampedArray(width * LEVELS * 4);
  waveformImage(waveform(image), width, height, wave);
  const vector = new Uint8ClampedArray(LEVELS * LEVELS * 4);
  vectorscopeImage(vectorscope(image, LEVELS), width * height, vector);
  const hist = new Uint8ClampedArray(LEVELS * HIST_HEIGHT * 4);
  histogramImage(histogram(image), HIST_HEIGHT, hist);
  const result: ScopeResult = { width, wave, vector, hist };
  (self as unknown as DedicatedWorkerGlobalScope).postMessage(result, [wave.buffer, vector.buffer, hist.buffer]);
};
