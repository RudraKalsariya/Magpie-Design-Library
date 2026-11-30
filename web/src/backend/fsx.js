// File operations on the library folder, by path relative to its root
// ("Posters/swiss-grid-a1b2c3.png"), over the File System Access API.
// This is the browser's stand-in for node:fs in the desktop app.

let root = null;
const dirs = new Map(); // "Fonts/Serif" -> FileSystemDirectoryHandle

export function setRoot(handle) {
  root = handle;
  dirs.clear();
}

export const rootName = () => root?.name || '';

const split = (rel) => {
  const i = rel.lastIndexOf('/');
  return i < 0 ? ['', rel] : [rel.slice(0, i), rel.slice(i + 1)];
};

const isNotFound = (err) => err?.name === 'NotFoundError' || err?.name === 'TypeMismatchError';

export async function dir(rel = '', { create = false } = {}) {
  if (!rel) return root;
  const cached = dirs.get(rel);
  if (cached) return cached;
  const [parent, name] = split(rel);
  const handle = await (await dir(parent, { create })).getDirectoryHandle(name, { create });
  dirs.set(rel, handle);
  return handle;
}

/** Forget cached handles under a folder that was renamed or removed. */
function forget(rel) {
  for (const key of dirs.keys()) if (key === rel || key.startsWith(`${rel}/`)) dirs.delete(key);
}

export async function fileHandle(rel, { create = false } = {}) {
  const [parent, name] = split(rel);
  return (await dir(parent, { create })).getFileHandle(name, { create });
}

/** A File backed by the disk: cheap, nothing is read until you read it. */
export async function readFile(rel) {
  return (await fileHandle(rel)).getFile();
}

export async function readText(rel) {
  return (await readFile(rel)).text();
}

/**
 * Writes a whole file. The browser writes to a hidden temporary file and only
 * swaps it in on close(), so a crash mid-write never leaves a half-written file:
 * the same guarantee as the desktop app's write-.tmp-then-rename.
 */
export async function writeFile(rel, data) {
  const handle = await fileHandle(rel, { create: true });
  const w = await handle.createWritable();
  try {
    await w.write(data);
    await w.close();
  } catch (err) {
    await w.abort().catch(() => {});
    throw err;
  }
}

export async function exists(rel) {
  try {
    await fileHandle(rel);
    return true;
  } catch (err) {
    if (isNotFound(err)) return false;
    throw err;
  }
}

export async function dirExists(rel) {
  try {
    await dir(rel);
    return true;
  } catch (err) {
    if (isNotFound(err)) return false;
    throw err;
  }
}

export async function remove(rel) {
  const [parent, name] = split(rel);
  try {
    await (await dir(parent)).removeEntry(name);
  } catch (err) {
    if (!isNotFound(err)) throw err;
  }
}

export async function removeDir(rel) {
  const [parent, name] = split(rel);
  forget(rel);
  try {
    await (await dir(parent)).removeEntry(name, { recursive: true });
  } catch (err) {
    if (!isNotFound(err)) throw err;
  }
}

export async function list(rel = '') {
  const names = [];
  for await (const [name, handle] of (await dir(rel)).entries()) names.push({ name, kind: handle.kind });
  return names;
}

/** Moves a file, creating the destination folder. Uses move() where the browser has it. */
export async function moveFile(from, to) {
  if (from === to) return;
  const src = await fileHandle(from);
  const [toParent, toName] = split(to);
  const destDir = await dir(toParent, { create: true });
  if (typeof src.move === 'function') {
    try {
      await src.move(destDir, toName);
      return;
    } catch {
      // Fall back to copy + delete below (e.g. move() not allowed for this location).
    }
  }
  await writeFile(to, await src.getFile());
  await remove(from);
}

async function copyDir(fromHandle, toHandle) {
  for await (const [name, handle] of fromHandle.entries()) {
    if (handle.kind === 'file') {
      const out = await toHandle.getFileHandle(name, { create: true });
      const w = await out.createWritable();
      await w.write(await handle.getFile());
      await w.close();
    } else {
      await copyDir(handle, await toHandle.getDirectoryHandle(name, { create: true }));
    }
  }
}

/** Renames a folder. There's no portable rename, so: move() if available, else copy then delete. */
export async function renameDir(from, to) {
  const src = await dir(from);
  const [toParent, toName] = split(to);
  const destParent = await dir(toParent, { create: true });
  forget(from);
  forget(to);
  if (typeof src.move === 'function') {
    try {
      await src.move(destParent, toName);
      return;
    } catch {}
  }
  await copyDir(src, await destParent.getDirectoryHandle(toName, { create: true }));
  await removeDir(from);
}
