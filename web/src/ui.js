// Shared building blocks for the screens around the library (onboarding,
// reconnect, errors). They use the website's look, so going from the landing
// page to setting up to the app feels like one place.

import { LOGO_VIEWBOX, LOGO_PATHS } from './logo.js';

// The landing page. Its "Get started" and "Log in" buttons lead here.
export const SITE = 'https://magpie-library.vercel.app';
export const DOWNLOAD = `${SITE}/#download`;

// ---------- tiny DOM helper (text is always set as text, never HTML) ----------

export function el(tag, props = {}, ...children) {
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
export function svg(viewBox, cls, paths, attrs = {}) {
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

export const external = (href, ...children) => el('a', { href, rel: 'noopener' }, ...children);

export const button = (label, onclick, solid = false) =>
  el('button', { class: `g-btn ${solid ? 'g-btn-solid' : 'g-btn-line'}`, type: 'button', onclick }, label);
export const linkButton = (label, href, solid = false) => el('a', { class: `g-btn ${solid ? 'g-btn-solid' : 'g-btn-line'}`, href, rel: 'noopener' }, label);
export const textButton = (label, onclick) => el('button', { class: 'g-text', type: 'button', onclick }, label);
export const textLink = (label, href) => el('a', { class: 'g-text', href }, label);

const CHECK = ['m5.5 12.5 4.2 4.2 8.8-9.4'];
const ALERT = ['M12 8v5', 'M12 16.5v.5', 'M10.3 3.9 2.6 17.3A2 2 0 0 0 4.3 20h15.4a2 2 0 0 0 1.7-2.7L13.7 3.9a2 2 0 0 0-3.4 0z'];
export const checkIcon = () => svg('0 0 24 24', 'g-icon', CHECK, { fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
export const alertIcon = () => svg('0 0 24 24', 'g-icon', ALERT, { fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });

/** A value with a Copy button (a link or a brave:// address). */
export function copyable(value) {
  const copy = el(
    'button',
    {
      class: 'g-copy',
      type: 'button',
      onclick: () => navigator.clipboard.writeText(value).then(() => ((copy.textContent = 'Copied'), setTimeout(() => (copy.textContent = 'Copy'), 2000))),
    },
    'Copy',
  );
  return el('span', { class: 'g-code' }, el('code', {}, value), copy);
}

// ---------- page chrome ----------

/** The website's header. `right` replaces the default nav (e.g. a step counter). */
export function header(right) {
  return el(
    'header',
    { class: 'g-header' },
    el(
      'div',
      { class: 'g-wrap' },
      el('a', { class: 'g-brand', href: SITE, 'aria-label': 'Magpie website' }, svg(LOGO_VIEWBOX, 'g-logo', LOGO_PATHS, { fill: 'currentColor' })),
      el('div', { class: 'g-nav' }, right ?? external(SITE, 'Back to website')),
    ),
  );
}

export function footer() {
  return el(
    'footer',
    { class: 'g-footer' },
    el(
      'div',
      { class: 'g-wrap' },
      el('span', {}, `© ${new Date().getFullYear()} Magpie`),
      el('nav', { 'aria-label': 'Footer' }, external(SITE, 'Website'), external(DOWNLOAD, 'Desktop app'), external(`${SITE}/privacy`, 'Privacy'), external(`${SITE}/support`, 'Support')),
    ),
  );
}

/**
 * Puts a page into #gate: header, a centred column, footer.
 * `progress` is { step, of } for onboarding; `body` is the column's content.
 */
export function page(gate, { headerRight, progress, body }) {
  gate.hidden = false;
  gate.replaceChildren(
    header(headerRight),
    el(
      'main',
      { class: 'g-main', id: 'main' },
      progress && el('div', { class: 'g-progress', role: 'progressbar', 'aria-valuemin': 1, 'aria-valuemax': progress.of, 'aria-valuenow': progress.step, 'aria-label': `Step ${progress.step} of ${progress.of}` }, Array.from({ length: progress.of }, (_, i) => el('span', { class: i < progress.step ? 'on' : '' }))),
      el('div', { class: 'g-wrap g-column' }, body),
    ),
    footer(),
  );
  window.scrollTo(0, 0);
  gate.querySelector('h1')?.focus?.({ preventScroll: true });
}

/** Eyebrow, two-line heading and lede, as on the website. */
export function intro({ eyebrow, title, lede }) {
  return [
    eyebrow && el('span', { class: 'g-eyebrow' }, eyebrow),
    el('h1', { tabIndex: -1 }, (Array.isArray(title) ? title : [title]).map((line) => el('span', {}, line))),
    lede && el('div', { class: 'g-lede' }, lede),
  ];
}

/** A numbered list of plain steps. Each item is a string or an array of nodes. */
export const steps = (items) => el('ol', { class: 'g-steps-list' }, items.map((item) => el('li', {}, item)));

export const actions = (...buttons) => el('div', { class: 'g-cta' }, buttons.filter(Boolean));

// ---------- theme (before anything paints) ----------

export function applyTheme(theme) {
  document.documentElement.dataset.theme = ['light', 'dark'].includes(theme) ? theme : 'system';
}
