// Picking the library folder and remembering it in this browser.

import * as db from './backend/db.js';

const IGNORABLE = ['.DS_Store', 'Thumbs.db', 'desktop.ini'];
const MODE = { mode: 'readwrite' };

export const pickFolder = () => window.showDirectoryPicker({ id: 'magpie-library', mode: 'readwrite', startIn: 'documents' });

export async function hasIndex(dir) {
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

export async function isEmpty(dir) {
  for await (const [name] of dir.entries()) if (!IGNORABLE.includes(name)) return false;
  return true;
}

/**
 * What a picked folder is:
 * - { kind: 'library', dir }   an existing Magpie library (maybe the Magpie folder inside the one picked)
 * - { kind: 'empty', dir }     empty: a new library starts here
 * - { kind: 'other', dir }     has other files: offer to make a Magpie folder inside it
 */
export async function inspect(dir) {
  if (await hasIndex(dir)) return { kind: 'library', dir };
  const inner = await child(dir, 'Magpie');
  if (inner && (await hasIndex(inner))) return { kind: 'library', dir: inner };
  if (await isEmpty(dir)) return { kind: 'empty', dir };
  return { kind: 'other', dir };
}

export const magpieFolderIn = (dir) => dir.getDirectoryHandle('Magpie', { create: true });

export const savedFolder = () => db.get('library').catch(() => null);
export const rememberFolder = (dir) => db.set('library', dir);

export const permission = (dir) => dir.queryPermission(MODE);

/** Asks for access again (needs a click). True if granted. */
export async function regrant(dir) {
  if ((await dir.queryPermission(MODE)) === 'granted') return true;
  return (await dir.requestPermission(MODE)) === 'granted';
}
