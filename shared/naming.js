// Folder and file naming rules for the library on disk. Pure JS, no Node or
// browser APIs, so the desktop app and the web app name things identically.

export const UNSORTED = 'Unsorted';
export const FONTS = 'Fonts';
export const FONT_TYPES = { sans: 'Sans Serif', serif: 'Serif', display: 'Display', script: 'Script', mono: 'Monospace' };

export function slugify(text, max = 48) {
  return (text || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max)
    .replace(/-+$/, '');
}

export function folderSafe(name) {
  const clean = name
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 80)
    .trim();
  return clean || UNSORTED;
}

// "Poster Layout", "poster layouts" and "Poster  Layouts" are the same folder.
export const keyOf = (name) =>
  name
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .map((w) => w.replace(/ies$/, 'y').replace(/(ss|x|ch|sh)es$/, '$1').replace(/([^s])s$/, '$1'))
    .join(' ');

export const labelOf = (cat) => cat.label || cat.name;

/** "poster layouts" -> "Poster Layouts"; names with deliberate casing ("UI Design", "3D") are kept. */
export const titleCase = (name) => (name === name.toLowerCase() ? name.replace(/(^|[\s/&-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()) : name);

/** "My_poster-final.png" -> "My poster final"; generic camera/screenshot names give "". */
export function titleFromName(name) {
  const file = (name || '').split(/[\\/]/).pop();
  const dot = file.lastIndexOf('.');
  const base = dot > 0 ? file.slice(0, dot) : file;
  const t = base.replace(/[_\-.]+/g, ' ').replace(/\s+/g, ' ').trim();
  return /^(image|img|screenshot|untitled|download|file|pasted)?\s*\d*$/i.test(t) ? '' : t;
}

/** Lowercase extension without the dot: "Poster.PNG" -> "png". */
export function extOf(name) {
  const file = (name || '').split(/[\\/]/).pop();
  const dot = file.lastIndexOf('.');
  return dot > 0 ? file.slice(dot + 1).toLowerCase() : '';
}
