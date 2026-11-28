import { useEffect, useState } from 'react';
import { sizeText } from '../../../shared/media';
import { AUTOSAVE_MINUTES, CACHE_LIMIT_GB, type Settings as SettingsType, type SettingsChange } from '../../../shared/settings';
import { cssVariables, PRESETS, THEME_CHOICES, type TextSize } from '../../../shared/themes';

const TEXT_SIZES: { value: TextSize; label: string }[] = [
  { value: 'small', label: 'Small' },
  { value: 'default', label: 'Default' },
  { value: 'large', label: 'Large' },
];

const api = window.pixelphant;

export function Settings({
  settings,
  onChange,
  onClearCache,
}: {
  settings: SettingsType;
  onChange: (change: SettingsChange) => void;
  onClearCache: () => Promise<void>;
}) {
  const [usage, setUsage] = useState<{ bytes: number; items: number } | null>(null);
  useEffect(() => {
    void api.cacheUsage().then(setUsage);
  }, []);
  return (
    <div className="pp-screen pp-settings">
      <h1>Settings</h1>

      <fieldset className="pp-section">
        <legend>
          <h2>Theme</h2>
        </legend>
        <div className="pp-theme-grid">
          {THEME_CHOICES.map((choice) => {
            const preset = PRESETS.find((p) => p.id === choice.id);
            return (
              <label key={choice.id} className="pp-theme-choice">
                <input type="radio" name="theme" value={choice.id} checked={settings.theme === choice.id} onChange={() => onChange({ theme: choice.id })} />
                <span
                  className="pp-theme-preview"
                  aria-hidden="true"
                  style={preset ? (cssVariables(preset.tokens) as React.CSSProperties) : undefined}
                  data-system={preset ? undefined : 'true'}
                >
                  <span className="pp-theme-preview-accent" />
                  <span className="pp-theme-preview-text">Aa</span>
                </span>
                <span>
                  <span className="pp-strong">{choice.name}</span>
                  <span className="pp-muted pp-block">{choice.description}</span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <fieldset className="pp-section">
        <legend>
          <h2>Text size</h2>
        </legend>
        <div className="pp-row">
          {TEXT_SIZES.map(({ value, label }) => (
            <label key={value} className="pp-choice">
              <input type="radio" name="text-size" value={value} checked={settings.textSize === value} onChange={() => onChange({ textSize: value })} />
              {label}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="pp-section">
        <legend>
          <h2>Recent projects</h2>
        </legend>
        <label className="pp-choice">
          <input type="checkbox" checked={settings.rememberRecent} onChange={(e) => onChange({ rememberRecent: e.target.checked })} />
          Remember the projects I open and save
        </label>
        <p className="pp-muted">File names can say a lot. Turning this off also clears the list.</p>
      </fieldset>

      <fieldset className="pp-section">
        <legend>
          <h2>Autosave and cache</h2>
        </legend>
        <label className="pp-field">
          <span>Save a recovery copy every</span>
          <select value={settings.autosaveMinutes} onChange={(e) => onChange({ autosaveMinutes: Number(e.target.value) as SettingsType['autosaveMinutes'] })} data-testid="autosave-minutes">
            {AUTOSAVE_MINUTES.map((m) => (
              <option key={m} value={m}>
                {m === 1 ? '1 minute' : `${m} minutes`}
              </option>
            ))}
          </select>
        </label>
        <label className="pp-field">
          <span>Keep thumbnails, waveforms and preview copies up to</span>
          <select value={settings.cacheLimitGb} onChange={(e) => onChange({ cacheLimitGb: Number(e.target.value) as SettingsType['cacheLimitGb'] })} data-testid="cache-limit">
            {CACHE_LIMIT_GB.map((g) => (
              <option key={g} value={g}>
                {g} GB
              </option>
            ))}
          </select>
        </label>
        <label className="pp-check">
          <input type="checkbox" checked={settings.previewCopies} data-testid="preview-copies" onChange={(e) => onChange({ previewCopies: e.target.checked })} />
          Make preview copies of footage bigger than 1080p by themselves
        </label>
        <p className="pp-muted">
          A preview copy is a smaller copy of a video, kept in the cache, so scrubbing 4K is quick. Only the preview uses it: the export always uses your own files. Any video can have one: choose Make
          preview copy in Project media.
        </p>
        <p className="pp-muted">Recovery copies are kept apart from your project files and never replace them.</p>
        <div className="pp-row">
          <span data-testid="cache-usage">
            {usage === null ? 'Working out the cache size…' : usage.items === 0 ? 'The cache is empty.' : `The cache holds ${usage.items === 1 ? '1 item' : `${usage.items} items`}: thumbnails, waveforms and preview copies (${sizeText(usage.bytes)}).`}
          </span>
          <button
            type="button"
            className="pp-button"
            disabled={!usage || usage.items === 0}
            onClick={() => void onClearCache().then(() => api.cacheUsage().then(setUsage))}
          >
            Clear cache
          </button>
        </div>
        <p className="pp-muted">Clearing the cache never changes a project or your media. Thumbnails, waveforms and preview copies are simply made again.</p>
      </fieldset>
    </div>
  );
}
