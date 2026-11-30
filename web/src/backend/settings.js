// Your settings in this browser. Same fields as the desktop app's settings.json.

import * as db from './db.js';
import { DEFAULT_MODEL, MODELS } from '../../../shared/models.js';

export { MODELS };

export const settings = {
  apiKey: '',
  autoSort: true,
  model: DEFAULT_MODEL,
  effort: 'low',
  theme: 'system',
};

export async function loadSettings() {
  const saved = (await db.get('settings').catch(() => null)) || {};
  settings.apiKey = typeof saved.apiKey === 'string' ? saved.apiKey : '';
  settings.autoSort = saved.autoSort ?? true;
  settings.model = MODELS.some((m) => m.id === saved.model) ? saved.model : DEFAULT_MODEL;
  settings.theme = ['light', 'dark'].includes(saved.theme) ? saved.theme : 'system';
  return settings;
}

export async function saveSettings(patch) {
  for (const key of ['apiKey', 'autoSort', 'model', 'theme']) if (key in patch) settings[key] = patch[key];
  const { apiKey, autoSort, model, theme } = settings;
  await db.set('settings', { apiKey, autoSort, model, theme });
  // The theme (only) is mirrored to localStorage so the next visit starts in it without a flash.
  try {
    localStorage.setItem('theme', theme);
  } catch {}
}

/** Claude sorts new things only when you've added a key and left auto-sort on. */
export const aiEnabled = () => Boolean(settings.autoSort && settings.apiKey);
