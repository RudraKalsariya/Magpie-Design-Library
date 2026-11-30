// Magpie on the web. Before the library UI starts, this decides which screen
// to show: the browser can't do it (Safari, Firefox, Brave by default), you
// haven't picked a folder yet, or Chrome needs a click to reconnect to it.

import '../../public/styles.css';
import './gate.css';
import * as db from './backend/db.js';
import { loadSettings } from './backend/settings.js';

const RELEASES = 'https://github.com/RudraKalsariya/Magpie-Design-Library/releases/latest';
const CHOOSING = 'magpie:choose-library'; // set by Settings › Switch library
const IGNORABLE = ['.DS_Store', 'Thumbs.db', 'desktop.ini'];

const gate = document.getElementById('gate');
const appEl = document.getElementById('app');

// ---------- tiny DOM helper (text is always set as text, never HTML) ----------

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (k in node) node[k] = v;
    else node.setAttribute(k, v);
  }
  for (const c of children.flat(Infinity)) if (c != null && c !== false) node.append(c instanceof Node ? c : String(c));
  return node;
}

function mark() {
  // The Magpie mark: six rounded tiles, as in brand/magpie-mark.svg.
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '262 262 500 500');
  svg.setAttribute('class', 'gate-mark');
  svg.setAttribute('aria-hidden', 'true');
  for (const [x, y, h, faded] of [[262, 262, 290], [262, 584, 178, 1], [437, 262, 178, 1], [437, 472, 290], [612, 262, 230], [612, 524, 238, 1]]) {
    const r = document.createElementNS(ns, 'rect');
    Object.entries({ x, y, width: 150, height: h, rx: 34 }).forEach(([k, v]) => r.setAttribute(k, v));
    if (faded) r.setAttribute('class', 'faded');
    svg.append(r);
  }
  return svg;
}

function screen(...children) {
  gate.replaceChildren(el('div', { class: 'gate-card' }, mark(), ...children));
}

const footnote = () =>
  el('p', { class: 'gate-foot' }, 'Nothing is uploaded. Your files stay in the folder you pick, and the page only talks to Anthropic when auto-sorting is on. ', el('a', { href: RELEASES, target: '_blank', rel: 'noopener' }, 'Get the desktop app'), '.');

// ---------- theme (before anything paints) ----------

function applyTheme(theme) {
  document.documentElement.dataset.theme = ['light', 'dark'].includes(theme) ? theme : 'system';
}
try {
  applyTheme(localStorage.getItem('theme'));
} catch {}

// ---------- screens ----------

async function showUnsupported() {
  const brave = Boolean(navigator.brave && (await navigator.brave.isBrave().catch(() => false)));
  if (brave) {
    const flag = 'brave://flags/#file-system-access-api';
    const copy = el('button', { class: 'pill', onclick: () => navigator.clipboard.writeText(flag).then(() => (copy.textContent = 'Copied')) }, 'Copy');
    return screen(
      el('h1', {}, 'Turn on folder access in Brave'),
      el('p', { class: 'muted' }, 'Magpie saves your library straight into a folder on your computer. Brave switches that off by default, but you can turn it on:'),
      el(
        'ol',
        { class: 'gate-steps' },
        el('li', {}, 'Paste this into the address bar: ', el('span', { class: 'gate-code' }, el('code', {}, flag), copy)),
        el('li', {}, 'Set ', el('b', {}, 'File System Access API'), ' to ', el('b', {}, 'Enabled'), '.'),
        el('li', {}, 'Restart Brave and come back to this page.'),
      ),
      el('p', { class: 'muted' }, 'Or open Magpie in Chrome or Edge, where it works straight away.'),
      el('div', { class: 'gate-actions' }, el('a', { class: 'pill', href: RELEASES, target: '_blank', rel: 'noopener' }, 'Get the desktop app')),
    );
  }
  screen(
    el('h1', {}, 'Open Magpie in Chrome or Edge'),
    el(
      'p',
      { class: 'muted' },
      'Magpie on the web saves your library straight into a folder on your computer. Safari and Firefox don’t let websites do that, so it only works in Chrome, Edge, Arc, Opera and other Chromium browsers on a computer.',
    ),
    el('div', { class: 'gate-actions' }, el('a', { class: 'pill solid', href: RELEASES, target: '_blank', rel: 'noopener' }, 'Get the desktop app')),
    el('p', { class: 'gate-foot' }, 'The desktop app works the same way and runs on Mac, Windows and Linux.'),
  );
}

function showWelcome({ current = null, message = null } = {}) {
  screen(
    el('h1', {}, 'Your design library, in a folder you own'),
    el('p', { class: 'muted' }, 'Pick a folder on your computer. Everything you add to Magpie is saved there as ordinary files, sorted into folders. The desktop app can open the same folder.'),
    message,
    el(
      'div',
      { class: 'gate-actions' },
      el('button', { class: 'pill solid', onclick: () => run(openExisting) }, 'Open my Magpie folder'),
      el('button', { class: 'pill', onclick: () => run(createNew) }, 'Create a new library'),
    ),
    current && el('p', { class: 'gate-back' }, el('button', { class: 'linkish', onclick: () => run(() => launch(current)) }, `Back to ${current.name}`)),
    el('p', { class: 'hint' }, 'Tip: use a folder just for Magpie, such as Documents/Magpie.'),
    footnote(),
  );
}

function showReconnect(handle) {
  screen(
    el('h1', {}, 'Welcome back'),
    el('p', { class: 'muted' }, `Your browser needs your OK to open ${handle.name} again.`),
    el(
      'div',
      { class: 'gate-actions' },
      el('button', { class: 'pill solid', onclick: () => run(() => launch(handle)) }, `Open ${handle.name}`),
      el('button', { class: 'pill', onclick: () => showWelcome({ current: handle }) }, 'Use a different folder'),
    ),
    el('p', { class: 'hint' }, 'To skip this next time, choose “Allow on every visit” when your browser asks.'),
    footnote(),
  );
}

function showNotLibrary(handle) {
  screen(
    el('h1', {}, `${handle.name} isn’t a Magpie library yet`),
    el('p', { class: 'muted' }, 'There’s no .library.json in it. You can start a new library inside it, in a folder called Magpie, or pick another folder.'),
    el(
      'div',
      { class: 'gate-actions' },
      el('button', { class: 'pill solid', onclick: () => run(async () => launch(await handle.getDirectoryHandle('Magpie', { create: true }))) }, 'Start a library inside it'),
      el('button', { class: 'pill', onclick: () => run(openExisting) }, 'Pick another folder'),
    ),
    el('p', { class: 'gate-back' }, el('button', { class: 'linkish', onclick: () => showWelcome() }, 'Back')),
  );
}

function showOpening(name) {
  screen(el('p', { class: 'muted gate-opening' }, `Opening ${name}…`));
}

function showError(err, handle) {
  screen(
    el('h1', {}, 'Magpie couldn’t open that folder'),
    el('p', { class: 'form-error' }, err.message || String(err)),
    el('div', { class: 'gate-actions' }, handle && el('button', { class: 'pill solid', onclick: () => run(() => launch(handle)) }, 'Try again'), el('button', { class: 'pill', onclick: () => showWelcome() }, 'Pick a folder')),
  );
}

/** Runs a button's action; a cancelled picker does nothing, anything else is shown. */
async function run(fn) {
  try {
    await fn();
  } catch (err) {
    if (err?.name === 'AbortError') return;
    console.error(err);
    showError(err);
  }
}

// ---------- picking a folder ----------

const pick = () => window.showDirectoryPicker({ id: 'magpie-library', mode: 'readwrite', startIn: 'documents' });

async function hasIndex(dir) {
  try {
    await dir.getFileHandle('.library.json');
    return true;
  } catch {
    return false;
  }
}

async function child(dir, name) {
  try {
    return await dir.getDirectoryHandle(name);
  } catch {
    return null;
  }
}

async function isEmpty(dir) {
  for await (const [name] of dir.entries()) if (!IGNORABLE.includes(name)) return false;
  return true;
}

async function openExisting() {
  const dir = await pick();
  if (await hasIndex(dir)) return launch(dir);
  // Picked the folder that holds the library (e.g. Documents) instead of the library itself.
  const inner = await child(dir, 'Magpie');
  if (inner && (await hasIndex(inner))) return launch(inner);
  showNotLibrary(dir);
}

async function createNew() {
  const dir = await pick();
  if ((await hasIndex(dir)) || (await isEmpty(dir))) return launch(dir);
  // Never mix the library into a folder that already holds other things.
  const inner = await dir.getDirectoryHandle('Magpie', { create: true });
  return launch(inner);
}

// ---------- starting the library ----------

async function launch(handle) {
  const mode = { mode: 'readwrite' };
  if ((await handle.queryPermission(mode)) !== 'granted' && (await handle.requestPermission(mode)) !== 'granted') {
    return showReconnect(handle);
  }
  showOpening(handle.name);
  try {
    const { openLibrary } = await import('./backend/api.js');
    window.magpie = await openLibrary(handle, { switchLibrary });
  } catch (err) {
    console.error(err);
    return showError(err, handle);
  }
  await db.set('library', handle);
  sessionStorage.removeItem(CHOOSING);
  gate.remove();
  appEl.hidden = false;
  // The desktop UI, unchanged. It starts as soon as it loads.
  await import('../../public/app.js');
}

function switchLibrary() {
  sessionStorage.setItem(CHOOSING, '1');
  location.reload();
}

async function start() {
  if (!('showDirectoryPicker' in window)) return showUnsupported();
  const s = await loadSettings();
  applyTheme(s.theme);
  const saved = await db.get('library').catch(() => null);
  if (!saved) return showWelcome();
  if (sessionStorage.getItem(CHOOSING)) return showWelcome({ current: saved });
  if ((await saved.queryPermission({ mode: 'readwrite' })) === 'granted') return launch(saved);
  showReconnect(saved);
}

start().catch((err) => {
  console.error(err);
  showError(err);
});
