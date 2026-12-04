import { useEffect, useState } from 'react';
import notices from '../../../../THIRD-PARTY-NOTICES.md?raw';
import type { GpuInfo } from '../../../shared/api';
import { RELEASES_URL } from '../../../shared/links';
import { Icon } from '../components/Icon';

const api = window.pixelphant;

interface VideoSupport {
  decode: boolean;
  encode: boolean;
  hevcEncode: boolean;
}

/** Whether H.264 (and HEVC) can be decoded and encoded on the graphics card, as WebCodecs reports it. */
async function videoSupport(): Promise<VideoSupport> {
  const hw = { hardwareAcceleration: 'prefer-hardware' as const };
  const check = async (f: () => Promise<{ supported?: boolean }>) => {
    try {
      return (await f()).supported === true;
    } catch {
      return false;
    }
  };
  return {
    decode: await check(() => VideoDecoder.isConfigSupported({ codec: 'avc1.640028', codedWidth: 1920, codedHeight: 1080, ...hw })),
    encode: await check(() => VideoEncoder.isConfigSupported({ codec: 'avc1.640028', width: 1920, height: 1080, bitrate: 8e6, framerate: 30, ...hw })),
    hevcEncode: await check(() => VideoEncoder.isConfigSupported({ codec: 'hvc1.1.6.L153.B0', width: 3840, height: 2160, bitrate: 3e7, framerate: 30, ...hw })),
  };
}

export function About({ version, trial }: { version: string; trial: boolean }) {
  const [gpu, setGpu] = useState<GpuInfo | null>(null);
  const [support, setSupport] = useState<VideoSupport | null>(null);
  useEffect(() => {
    void api.gpuInfo().then(setGpu);
    void videoSupport().then(setSupport);
  }, []);
  const onCard = (chromium: string | undefined, works: boolean | undefined) =>
    works === undefined ? 'checking…' : works && chromium?.startsWith('enabled') ? 'on the graphics card' : works ? 'on the graphics card where it can, otherwise the processor' : 'on the processor';
  return (
    <div className="pp-screen pp-about">
      <div className="pp-about-head">
        <span className="pp-about-logo">
          <Icon name="logo" size={96} />
        </span>
        <div>
          <h1>PixelPhantΩ Studio</h1>
          <p data-testid="about-version">
            Version {version}
            {trial ? ' (trial mode)' : ''}
          </p>
          <p className="pp-accent">by BC6</p>
        </div>
      </div>
      <p>An open-source, offline video editor for Windows.</p>
      <ul className="pp-plain-list">
        <li>PixelPhantΩ Studio never connects to the internet.</li>
        <li>It never changes your video, sound or picture files. A project only points at them, and every export is a new file.</li>
        <li>Video is read and written with the decoders and encoders already in Windows, your graphics card and the app itself.</li>
      </ul>
      <section className="pp-section" aria-labelledby="about-hardware">
        <h2 id="about-hardware">This PC</h2>
        <dl className="pp-facts" data-testid="hardware">
          <dt>Graphics card</dt>
          <dd data-testid="gpu-name">{gpu ? (gpu.device ?? 'Not reported') : 'Checking…'}</dd>
          <dt>Processor</dt>
          <dd>{gpu ? `${gpu.processorName} (${gpu.processors} threads)` : 'Checking…'}</dd>
          <dt>Video decoding</dt>
          <dd data-testid="gpu-decode">{onCard(gpu?.videoDecode, support?.decode)}</dd>
          <dt>Video encoding</dt>
          <dd data-testid="gpu-encode">
            {onCard(gpu?.videoEncode, support?.encode)}
            {support?.hevcEncode ? ', including HEVC' : ''}
          </dd>
        </dl>
        {gpu?.vendor === 'AMD' && <p className="pp-muted">AMD graphics card found: decoding and encoding use it through Windows' own video support.</p>}
      </section>
      <p>PixelPhantΩ Studio is open-source software under the Apache License 2.0.</p>
      <section className="pp-section" aria-labelledby="about-releases">
        <h2 id="about-releases">New versions</h2>
        <p>PixelPhantΩ Studio never checks for new versions itself. They're published on its releases page, with what's new and how to check the download.</p>
        <button type="button" className="pp-button" onClick={() => void api.openReleasesPage()}>
          Open the releases page in your browser
        </button>
        <p className="pp-muted pp-address" data-testid="releases-address">
          {RELEASES_URL}
        </p>
      </section>
      <details className="pp-section pp-notices">
        <summary>Third-party notices</summary>
        <pre data-testid="notices">{notices}</pre>
      </details>
    </div>
  );
}
