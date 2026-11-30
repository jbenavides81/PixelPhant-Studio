import { SettingsStore as KitSettingsStore } from '../kit/settingsStore';
import { DEFAULT_SETTINGS, validateSettings, type Settings } from '../shared/settings';

/**
 * settings.json in the data folder, with the BC6 app kit's store (src/kit/settingsStore.ts):
 * written safely, and a file that can't be read is set aside (renamed, never deleted) and the
 * defaults are used, with a notice for the person.
 */
export class SettingsStore extends KitSettingsStore<Settings> {
  constructor(dir: string, now: () => Date = () => new Date()) {
    super(dir, { appName: 'PixelPhantΩ Studio', defaults: () => ({ ...DEFAULT_SETTINGS, recentProjects: [] }), validate: validateSettings }, now);
  }
}
