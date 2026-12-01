// The library index in the browser: categories (= folders on disk) and items
// (= files in them), persisted to .library.json in the folder you picked.
// A port of ../../../src/store.js: same file format, same rules, so the
// desktop app and the web app can open the same library.

import * as fsx from './fsx.js';
import { UNSORTED, FONTS, FONT_TYPES, slugify, folderSafe, keyOf, labelOf, titleCase } from '../../../shared/naming.js';

export { UNSORTED, FONTS, labelOf };

export const INDEX_FILE = '.library.json';
export const THUMBS_DIR = '.thumbs';
export const INBOX_DIR = '.inbox';

// Chrome won't let a web page create, read, move or delete Windows shortcut
// files (.url, .lnk, .local, .scf): it fails with "Name is not allowed". So the
// web app saves links as small .html bookmarks that open the page, and rewrites
// a .url the desktop app saved as .html when it moves that link.
export const SHELL_FILE = /\.(url|lnk|local|scf)$/i;
export const BOOKMARK_EXT = '.html';

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** A bookmark file: opening it in any browser goes to the page. */
export function bookmarkHtml(url, title) {
  const href = /^https?:\/\//i.test(url) ? escapeHtml(url) : '#';
  return [
    '<!doctype html>',
    '<meta charset="utf-8">',
    `<title>${escapeHtml(title || url)}</title>`,
    `<meta http-equiv="refresh" content="0; url=${href}">`,
    `<a href="${href}">${escapeHtml(url)}</a>`,
    '',
  ].join('\n');
}

// ---------- events ----------

const listeners = new Map();
export const events = {
  on(type, fn) {
    if (!listeners.has(type)) listeners.set(type, new Set());
    listeners.get(type).add(fn);
  },
  emit(type, data) {
    for (const fn of listeners.get(type) || []) fn(data);
  },
};

let state = { version: 1, categories: {}, items: {} };

// ---------- persistence ----------

// When .library.json last changed on disk, as far as we know. If it changes
// behind our back (the desktop app had the same library open), we reload it.
let indexStamp = 0;

export async function load() {
  if (await fsx.exists(INDEX_FILE)) {
    const file = await fsx.readFile(INDEX_FILE);
    state = JSON.parse(await file.text());
    state.categories ??= {};
    state.items ??= {};
    indexStamp = file.lastModified;
  } else {
    state = { version: 1, categories: {}, items: {} };
    indexStamp = 0;
  }
  await fsx.dir(THUMBS_DIR, { create: true });
  await fsx.dir(INBOX_DIR, { create: true });
  await ensureFontsFolder();
  // A brand-new library gets its .library.json straight away.
  if (!indexStamp) await flush();
}

let saveTimer = null;
let writing = Promise.resolve();

export function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 150);
}

/** Writes now, one write at a time. */
export function flush() {
  clearTimeout(saveTimer);
  saveTimer = null;
  writing = writing.then(flushNow, flushNow);
  return writing;
}

async function flushNow() {
  await fsx.writeFile(INDEX_FILE, JSON.stringify(state, null, 1));
  indexStamp = (await fsx.readFile(INDEX_FILE)).lastModified;
}

/**
 * True if .library.json was changed by something else since we last read or
 * wrote it, and we have nothing unsaved. The caller then reloads.
 */
export async function changedOnDisk() {
  if (saveTimer) return false;
  await writing;
  try {
    return (await fsx.readFile(INDEX_FILE)).lastModified !== indexStamp;
  } catch {
    return false;
  }
}

// ---------- helpers ----------

export function newId() {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export { slugify };

export function findCategory(name) {
  if (!name) return null;
  const k = keyOf(name);
  return Object.values(state.categories).find((c) => keyOf(c.name) === k) || null;
}

const join = (dir, name) => (dir ? `${dir}/${name}` : name);
const basename = (rel) => rel.slice(rel.lastIndexOf('/') + 1);

async function uniquePath(dir, base, ext, current) {
  const free = async (p) => p === current || !(await fsx.exists(p));
  let candidate = join(dir, `${base}${ext}`);
  for (let n = 2; !(await free(candidate)); n++) candidate = join(dir, `${base}-${n}${ext}`);
  return candidate;
}

export function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

// ---------- categories ----------
//
// A category is a folder on disk. Most are top-level. The permanent Fonts folder
// can also hold subfolders ("Fonts/Serif"), whose `name` is the full path and
// `label` the subfolder's own name.

export function listCategories() {
  return Object.values(state.categories);
}

export function childrenOf(name) {
  return Object.values(state.categories).filter((c) => c.parent === name);
}

async function addCategory(label, { parent = null, description = '', createdBy = 'ai' } = {}) {
  const display = folderSafe(label);
  const parentCat = parent && state.categories[parent];
  const name = parentCat ? `${parentCat.name}/${display}` : display;
  const base = parentCat ? `${parentCat.folder}/${display}` : display;
  let folder = base;
  for (let n = 2; Object.values(state.categories).some((c) => c.folder.toLowerCase() === folder.toLowerCase()); n++) {
    folder = `${base} ${n}`;
  }
  const category = {
    name,
    ...(parentCat ? { label: display, parent: parentCat.name } : {}),
    folder,
    description,
    createdBy,
    createdAt: new Date().toISOString(),
  };
  state.categories[name] = category;
  await fsx.dir(folder, { create: true });
  save();
  events.emit('categories');
  return category;
}

/** Fonts always exists, and starts out with a subfolder for each common type. */
async function ensureFontsFolder() {
  const fonts = state.categories[FONTS] || (await addCategory(FONTS, { description: 'Typeface files, arranged by type.', createdBy: 'rule' }));
  fonts.permanent = true;
  await fsx.dir(fonts.folder, { create: true });
  if (!state.fontTypesSeeded) {
    for (const label of Object.values(FONT_TYPES)) {
      if (!childrenOf(FONTS).some((c) => keyOf(c.label) === keyOf(label))) await addCategory(label, { parent: FONTS, createdBy: 'you' });
    }
    state.fontTypesSeeded = true;
    save();
  }
}

/** The Fonts subfolder for a detected type ("serif"), if you still have one. */
export function fontTypeFolder(type) {
  const label = FONT_TYPES[type];
  return (label && childrenOf(FONTS).find((c) => keyOf(c.label) === keyOf(label))?.name) || null;
}

export async function ensureCategory(name, { description = '', createdBy = 'ai' } = {}) {
  const existing = state.categories[name] || findCategory(name);
  if (existing) {
    if (!existing.description && description) {
      existing.description = description;
      save();
    }
    return { category: existing, created: false };
  }
  return { category: await addCategory(titleCase(name), { description, createdBy }), created: true };
}

export async function createSubfolder(parentName, label) {
  const parent = state.categories[parentName];
  if (!parent) throw httpError(404, 'Folder not found');
  if (!parent.permanent) throw httpError(400, 'Subfolders can only be made inside Fonts');
  const existing = childrenOf(parentName).find((c) => keyOf(c.label) === keyOf(label));
  return existing || addCategory(label, { parent: parentName, createdBy: 'you' });
}

export function categoryItems(name) {
  return Object.values(state.items).filter((i) => i.category === name);
}

export async function renameCategory(oldName, newName, description) {
  const cat = state.categories[oldName];
  if (!cat) throw httpError(404, 'Folder not found');
  if (description !== undefined) cat.description = description;
  // Once you've named or described a folder yourself, it's yours: never auto-removed.
  if (!cat.permanent) cat.createdBy = 'you';

  const wanted = newName?.trim();
  if (wanted && wanted !== labelOf(cat)) {
    if (cat.permanent) throw httpError(400, `The ${cat.name} folder can't be renamed`);
    // Renaming onto another folder at the same level = merge into it.
    const target = Object.values(state.categories).find(
      (c) => c !== cat && (c.parent || null) === (cat.parent || null) && keyOf(labelOf(c)) === keyOf(wanted),
    );
    if (target) {
      // A pinned folder merged into another keeps its place at the front.
      if (cat.pinnedAt && !target.pinnedAt) target.pinnedAt = cat.pinnedAt;
      for (const item of categoryItems(oldName)) await moveItem(item.id, target.name, { quiet: true });
      if (state.categories[oldName]) await removeCategory(oldName);
      events.emit('categories');
      return target;
    }
    const display = folderSafe(wanted);
    const parent = cat.parent && state.categories[cat.parent];
    const name = parent ? `${parent.name}/${display}` : display;
    const folder = parent ? `${parent.folder}/${display}` : display;
    const moved = [];
    if (await fsx.dirExists(cat.folder)) {
      // Two-step rename so a case-only change works on case-insensitive filesystems.
      const tmp = `.rename-${newId()}`;
      await fsx.renameDir(cat.folder, tmp);
      await fsx.renameDir(tmp, folder);
    } else {
      await fsx.dir(folder, { create: true });
    }
    delete state.categories[oldName];
    Object.assign(cat, { name, folder }, parent ? { label: display } : {});
    state.categories[name] = cat;
    for (const item of Object.values(state.items)) {
      if (item.category === oldName) {
        item.category = name;
        if (item.file) {
          moved.push([item.file, `${folder}/${basename(item.file)}`]);
          item.file = `${folder}/${basename(item.file)}`;
        }
      }
    }
    events.emit('files-moved', moved);
  }
  save();
  events.emit('categories');
  return cat;
}

/** Pinned folders come first in the folder bar, in the order you pinned them. */
export function pinCategory(name, pinned) {
  const cat = state.categories[name];
  if (!cat) throw httpError(404, 'Folder not found');
  if (pinned) {
    cat.pinnedAt ??= new Date().toISOString();
    // A folder you've pinned is clearly yours: never tidied away when empty.
    if (!cat.permanent) cat.createdBy = 'you';
  } else delete cat.pinnedAt;
  save();
  events.emit('categories');
  return cat;
}

export async function removeCategory(name) {
  const cat = state.categories[name];
  if (!cat) throw httpError(404, 'Folder not found');
  if (cat.permanent) throw httpError(400, `The ${cat.name} folder is permanent`);
  if (childrenOf(name).length) throw httpError(409, 'Folder has subfolders');
  if (categoryItems(name).length) throw httpError(409, 'Folder is not empty');
  delete state.categories[name];
  // Only remove the folder if nothing else (like .DS_Store) is left behind.
  try {
    const left = (await fsx.list(cat.folder)).filter((f) => !['.DS_Store', 'Thumbs.db', 'desktop.ini'].includes(f.name));
    if (!left.length) await fsx.removeDir(cat.folder);
  } catch {}
  save();
  events.emit('categories');
}

// ---------- items ----------

export function getItem(id) {
  return state.items[id];
}

export function findByHash(hash) {
  return Object.values(state.items).find((i) => i.hash === hash);
}

export function allItems() {
  return Object.values(state.items).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function addItem(item) {
  state.items[item.id] = item;
  save();
  events.emit('item', item);
  return item;
}

export function updateItem(id, patch) {
  const item = state.items[id];
  if (!item) return null;
  Object.assign(item, patch);
  save();
  events.emit('item', item);
  return item;
}

export const relPath = (item) => item.file || item.inbox;

/** Puts a file into its category folder with a readable name. */
export async function placeFile(item, sourceRel, categoryName) {
  const cat = state.categories[categoryName];
  const base = `${slugify(item.title) || 'item'}-${item.id.slice(0, 6)}`;
  const rewrite = item.kind === 'link' && SHELL_FILE.test(sourceRel);
  const ext = rewrite ? BOOKMARK_EXT : item.ext;
  const dest = await uniquePath(cat.folder, base, ext, sourceRel);
  if (rewrite) {
    // A .url from the desktop app: write an .html bookmark instead. The old file
    // can't be removed from the browser, so it stays where it was.
    await fsx.writeFile(dest, bookmarkHtml(item.url, item.title));
    item.ext = ext;
    events.emit('files-moved', [[sourceRel, dest]]);
  } else if (sourceRel !== dest) {
    await fsx.moveFile(sourceRel, dest);
    events.emit('files-moved', [[sourceRel, dest]]);
  }
  item.file = dest;
  item.category = cat.name;
  delete item.inbox;
}

export async function moveItem(id, categoryName, { quiet = false } = {}) {
  const item = state.items[id];
  if (!item) throw httpError(404, 'Item not found');
  const { category } = await ensureCategory(categoryName, { createdBy: 'you' });
  if (item.category === category.name) return item;
  const previous = item.category;
  await placeFile(item, relPath(item), category.name);
  item.sortedBy = 'you';
  save();
  if (!quiet) events.emit('item', item);
  await pruneIfEmpty(previous);
  return item;
}

/** Folders Claude created disappear again once they are empty; yours stay. */
export async function pruneIfEmpty(name) {
  const cat = name && state.categories[name];
  if (cat && cat.createdBy === 'ai' && !categoryItems(name).length) await removeCategory(name);
}

export async function deleteItem(id) {
  const item = state.items[id];
  if (!item) throw httpError(404, 'Item not found');
  // A desktop-made .url can't be deleted from the browser (see SHELL_FILE); it's only left on disk.
  for (const p of [relPath(item), item.thumb]) if (p && !SHELL_FILE.test(p)) await fsx.remove(p);
  delete state.items[id];
  save();
  events.emit('deleted', id);
}

export function thumbPathFor(id) {
  return `${THUMBS_DIR}/${id}.webp`;
}
