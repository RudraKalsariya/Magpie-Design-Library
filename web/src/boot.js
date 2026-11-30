// The app's own address (/): straight into your library. Nothing to read first.
//
// - This browser can't do it, or hasn't been set up yet -> /start (onboarding).
// - The folder is remembered and still allowed          -> the library opens.
// - Chrome wants a click to allow the folder again      -> one small "Welcome back" screen.

import { el, page, intro, actions, button, textLink } from './ui.js';
import { savedFolder, permission, regrant, hasIndex, isEmpty } from './folder.js';

let gate;

export async function bootApp(gateEl, appEl) {
  gate = gateEl;
  if (!('showDirectoryPicker' in window) || !window.isSecureContext) return location.replace('/start');
  const saved = await savedFolder();
  if (!saved) return location.replace('/start?mode=open');
  if ((await permission(saved)) === 'granted') return open(saved, appEl);
  welcomeBack(saved, appEl);
}

/** Chrome keeps folder access only for the visit unless you chose "Allow on every visit". */
function welcomeBack(dir, appEl) {
  page(gate, {
    body: [
      ...intro({
        eyebrow: 'Welcome back',
        title: ['Pick up where', 'you left off.'],
        lede: el('p', {}, `Your browser needs your OK to open ${dir.name} again. Choose “Allow on every visit” and next time Magpie opens straight away.`),
      }),
      actions(
        button(
          `Open ${dir.name}`,
          async () => {
            if (await regrant(dir)) open(dir, appEl);
          },
          true,
        ),
      ),
      el('p', { class: 'g-fine' }, textLink('Open a different library', '/start?mode=switch')),
    ],
  });
}

async function open(dir, appEl) {
  try {
    // A remembered folder that was emptied or moved since: say so instead of making a new library there.
    // (Onboarding remembers a brand-new library before its .library.json exists, so empty is fine.)
    if (!(await hasIndex(dir)) && !(await isEmpty(dir))) return missing(dir);
    const { openLibrary } = await import('./backend/api.js');
    window.magpie = await openLibrary(dir, { switchLibrary: () => location.assign('/start?mode=switch') });
  } catch (err) {
    console.error(err);
    return failed(err, dir, appEl);
  }
  gate.remove();
  appEl.hidden = false;
  // The desktop UI, unchanged. It starts as soon as it loads.
  await import('../../public/app.js');
}

function missing(dir) {
  page(gate, {
    body: [
      ...intro({
        eyebrow: dir.name,
        title: ['Your library isn’t', 'there anymore.'],
        lede: el('p', {}, `${dir.name} no longer has a Magpie library in it. It may have been moved or renamed. Open it from where it is now.`),
      }),
      actions(button('Find my library', () => location.assign('/start?mode=open'), true)),
      el('p', { class: 'g-fine' }, textLink('Start a new library', '/start')),
    ],
  });
}

function failed(err, dir, appEl) {
  page(gate, {
    body: [
      ...intro({ eyebrow: 'Something went wrong', title: ['Magpie couldn’t', 'open your library.'], lede: el('p', { class: 'g-error' }, err?.message || String(err)) }),
      actions(button('Try again', () => open(dir, appEl), true), button('Open a different library', () => location.assign('/start?mode=switch'))),
    ],
  });
}
