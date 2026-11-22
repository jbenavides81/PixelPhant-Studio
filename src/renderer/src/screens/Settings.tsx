import { AUTOSAVE_MINUTES, CACHE_LIMIT_GB, type Settings as SettingsType, type SettingsChange } from '../../../shared/settings';
import { cssVariables, PRESETS, THEME_CHOICES, type TextSize } from '../../../shared/themes';

const TEXT_SIZES: { value: TextSize; label: string }[] = [
  { value: 'small', label: 'Small' },
  { value: 'default', label: 'Default' },
  { value: 'large', label: 'Large' },
];

export function Settings({ settings, onChange }: { settings: SettingsType; onChange: (change: SettingsChange) => void }) {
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
          <span>Keep thumbnails and waveforms up to</span>
          <select value={settings.cacheLimitGb} onChange={(e) => onChange({ cacheLimitGb: Number(e.target.value) as SettingsType['cacheLimitGb'] })} data-testid="cache-limit">
            {CACHE_LIMIT_GB.map((g) => (
              <option key={g} value={g}>
                {g} GB
              </option>
            ))}
          </select>
        </label>
        <p className="pp-muted">Recovery copies are kept apart from your project files and never replace them.</p>
      </fieldset>
    </div>
  );
}
