import notices from '../../../../THIRD-PARTY-NOTICES.md?raw';
import { Icon } from '../components/Icon';

export function About({ version, trial }: { version: string; trial: boolean }) {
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
      <p>PixelPhantΩ Studio is open-source software under the Apache License 2.0.</p>
      <details className="pp-section pp-notices">
        <summary>Third-party notices</summary>
        <pre data-testid="notices">{notices}</pre>
      </details>
    </div>
  );
}
