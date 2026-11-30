// Magpie on the web.
//
//   /        the app: opens your library directly (src/boot.js)
//   /start   setting up in this browser, and "Log in" (src/onboarding.js)
//
// Both are served by this one page (vercel.json rewrites /start here).

import '../../public/styles.css';
import './gate.css';
import { applyTheme } from './ui.js';
import { loadSettings } from './backend/settings.js';

const gate = document.getElementById('gate');
const appEl = document.getElementById('app');

try {
  applyTheme(localStorage.getItem('theme'));
} catch {}

async function main() {
  loadSettings()
    .then((s) => applyTheme(s.theme))
    .catch(() => {});
  if (location.pathname.replace(/\/+$/, '') === '/start') {
    const { startOnboarding } = await import('./onboarding.js');
    return startOnboarding(gate);
  }
  const { bootApp } = await import('./boot.js');
  return bootApp(gate, appEl);
}

main().catch((err) => {
  console.error(err);
  gate.hidden = false;
  gate.textContent = `Magpie couldn’t start: ${err?.message || err}`;
});
