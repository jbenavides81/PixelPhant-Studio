import type { PixelPhantApi } from '../../shared/api';

declare global {
  interface Window {
    pixelphant: PixelPhantApi;
  }
}

export {};
