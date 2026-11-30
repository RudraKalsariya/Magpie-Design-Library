// Magpie on the web. Before the library UI starts, this decides which screen
// to show: the browser can't do it (Safari, Firefox, Brave by default), you
// haven't picked a folder yet, or Chrome needs a click to reconnect to it.
// These screens share the website's look (magpie-library.vercel.app), so going
// from the landing page to the app feels like one place.

import '../../public/styles.css';
import './gate.css';
import * as db from './backend/db.js';
import { loadSettings } from './backend/settings.js';
import { LOGO_VIEWBOX, LOGO_PATHS } from './logo.js';

// The landing page. Its "Open web app" buttons lead here; the logo and links here lead back.
const SITE = 'https://magpie-library.vercel.app';
const DOWNLOAD = `${SITE}/#download`;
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

const SVG = 'http://www.w3.org/2000/svg';
function svg(viewBox, cls, paths, attrs = {}) {
  const node = document.createElementNS(SVG, 'svg');
  node.setAttribute('viewBox', viewBox);
  node.setAttribute('class', cls);
  node.setAttribute('aria-hidden', 'true');
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  for (const d of paths) {
    const p = document.createElementNS(SVG, 'path');
    p.setAttribute('d', d);
    node.append(p);
  }
  return node;
}

const external = (href, ...children) => el('a', { href, rel: 'noopener' }, ...children);

// ---------- page chrome (same header and footer as the website) ----------

function header() {
  return el(
    'header',
    { class: 'g-header' },
    el(
      'div',
      { class: 'g-wrap' },
      el('a', { class: 'g-brand', href: SITE, 'aria-label': 'Magpie website' }, svg(LOGO_VIEWBOX, 'g-logo', LOGO_PATHS, { fill: 'currentColor' })),
      el('span', { class: 'g-badge' }, 'Web'),
      el('nav', { class: 'g-nav', 'aria-label': 'Main' }, external(`${SITE}/#features`, 'Features'), external(DOWNLOAD, 'Desktop app')),
    ),
  );
}

function footer() {
  return el(
    'footer',
    { class: 'g-footer' },
    el(
      'div',
      { class: 'g-wrap' },
      el('span', {}, `© ${new Date().getFullYear()} Magpie · Made by Rudra Kalsariya`),
      el('nav', { 'aria-label': 'Footer' }, external(SITE, 'Website'), external(DOWNLOAD, 'Download'), external(`${SITE}/privacy`, 'Privacy'), external(`${SITE}/support`, 'Support')),
    ),
  );
}

/** One screen: the website's header, a centred hero, optional extras, the footer. */
function screen({ eyebrow, title, lede, actions = [], fine, extra }) {
  gate.replaceChildren(
    header(),
    el(
      'main',
      { class: 'g-main', id: 'main' },
      el(
        'section',
        { class: 'g-hero' },
        el(
          'div',
          { class: 'g-wrap' },
          eyebrow && el('span', { class: 'g-eyebrow' }, eyebrow),
          el('h1', {}, (Array.isArray(title) ? title : [title]).map((line) => el('span', {}, line))),
          lede && el('div', { class: 'g-lede' }, lede),
          actions.length > 0 && el('div', { class: 'g-cta' }, actions),
          fine && el('p', { class: 'g-fine' }, fine),
        ),
      ),
      extra,
    ),
    footer(),
  );
  window.scrollTo(0, 0);
}

const button = (label, onclick, solid = false) => el('button', { class: `g-btn ${solid ? 'g-btn-solid' : 'g-btn-line'}`, type: 'button', onclick }, label);
const linkButton = (label, href, solid = false) => el('a', { class: `g-btn ${solid ? 'g-btn-solid' : 'g-btn-line'}`, href, rel: 'noopener' }, label);
const textButton = (label, onclick) => el('button', { class: 'g-text', type: 'button', onclick }, label);

function steps() {
  const step = (num, title, text) => el('div', { class: 'g-step' }, el('span', { class: 'g-num' }, num), el('h3', {}, title), el('p', {}, text));
  return el(
    'section',
    { class: 'g-section' },
    el(
      'div',
      { class: 'g-wrap' },
      el(
        'div',
        { class: 'g-steps' },
        step('01', 'Pick a folder', 'Open the Magpie folder you already have, or start a new one. A folder just for Magpie, such as Documents/Magpie, works best.'),
        step('02', 'Add anything', 'Drop, paste or add images, fonts, PDFs, links and notes. Pick a folder, or turn on auto-sorting in Settings.'),
        step('03', 'Same library everywhere', 'Everything is saved as ordinary files in that folder, so the desktop app can open the same library any time.'),
      ),
      el('p', { class: 'g-note' }, 'Nothing is uploaded. Your files stay in the folder you pick, and the page only talks to Anthropic when auto-sorting is on.'),
    ),
  );
}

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
    const copy = el('button', { class: 'g-copy', type: 'button', onclick: () => navigator.clipboard.writeText(flag).then(() => (copy.textContent = 'Copied')) }, 'Copy');
    return screen({
      eyebrow: 'You’re using Brave',
      title: ['Turn on folder', 'access in Brave.'],
      lede: [
        el('p', {}, 'Magpie saves your library straight into a folder on your computer. Brave switches that off by default, but it takes a minute to turn on:'),
        el(
          'ol',
          { class: 'g-list' },
          el('li', {}, 'Paste this into the address bar: ', el('span', { class: 'g-code' }, el('code', {}, flag), copy)),
          el('li', {}, 'Set ', el('b', {}, 'File System Access API'), ' to ', el('b', {}, 'Enabled'), '.'),
          el('li', {}, 'Restart Brave and come back to this page.'),
        ),
      ],
      actions: [linkButton('Download the desktop app', DOWNLOAD, true), linkButton('Back to the website', SITE)],
      fine: 'Or open this page in Chrome or Edge, where it works straight away.',
    });
  }
  screen({
    eyebrow: 'Magpie on the web',
    title: ['Open Magpie in', 'Chrome or Edge.'],
    lede: el('p', {}, 'Magpie on the web saves your library straight into a folder on your computer. Safari and Firefox don’t let websites do that, so it works in Chrome, Edge, Arc, Opera and other Chromium browsers on a computer.'),
    actions: [linkButton('Download the desktop app', DOWNLOAD, true), linkButton('Back to the website', SITE)],
    fine: 'The desktop app works the same way, on Windows, Mac and Linux.',
  });
}

function showWelcome({ current = null } = {}) {
  screen({
    eyebrow: 'Magpie on the web',
    title: ['Your library,', 'in your browser.'],
    lede: el('p', {}, 'Pick a folder on your computer and Magpie keeps everything you add there, sorted into real folders. No account, no upload.'),
    actions: [button('Open my Magpie folder', () => run(openExisting), true), button('Create a new library', () => run(createNew))],
    fine: current ? textButton(`Back to ${current.name}`, () => run(() => launch(current))) : 'Free. Works in Chrome, Edge and other Chromium browsers.',
    extra: steps(),
  });
}

function showReconnect(handle) {
  screen({
    eyebrow: 'Welcome back',
    title: ['Pick up where', 'you left off.'],
    lede: el('p', {}, `Your browser needs your OK to open ${handle.name} again.`),
    actions: [button(`Open ${handle.name}`, () => run(() => launch(handle)), true), button('Use a different folder', () => showWelcome({ current: handle }))],
    fine: 'Tip: choose “Allow on every visit” when your browser asks, and you’ll go straight to your library next time.',
  });
}

function showNotLibrary(handle) {
  screen({
    eyebrow: handle.name,
    title: ['This folder isn’t', 'a library yet.'],
    lede: el('p', {}, 'There’s no Magpie library in it. You can start a new one inside it, in a folder called Magpie, or pick another folder.'),
    actions: [
      button('Start a library inside it', () => run(async () => launch(await handle.getDirectoryHandle('Magpie', { create: true }))), true),
      button('Pick another folder', () => run(openExisting)),
    ],
    fine: textButton('Back', () => showWelcome()),
  });
}

function showOpening(name) {
  screen({ eyebrow: 'Opening', title: [name], lede: el('p', {}, 'Reading your library…') });
}

function showError(err, handle) {
  screen({
    eyebrow: 'Something went wrong',
    title: ['Magpie couldn’t', 'open that folder.'],
    lede: el('p', { class: 'g-error' }, err?.message || String(err)),
    actions: [handle && button('Try again', () => run(() => launch(handle)), true), button('Pick a folder', () => showWelcome(), !handle)].filter(Boolean),
  });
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
