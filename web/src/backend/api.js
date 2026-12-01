// The desktop UI (../../../public/app.js) talks to an Express server over a
// small HTTP API and an event stream. In the browser there is no server, so
// this module answers the same calls locally: same paths, same request and
// response shapes, same events. app.js uses it when window.magpie is set.

import * as fsx from './fsx.js';
import * as store from './store.js';
import { ingestFile, ingestText, resort, resumePending, backfillThumbnails } from './ingest.js';
import { verifyKey } from './classify.js';
import { settings, saveSettings, aiEnabled, MODELS } from './settings.js';

const VERSION = __MAGPIE_VERSION__;

// ---------- file URLs ----------
//
// The desktop app serves library files at /files/…; here every file the page
// shows gets a blob: URL pointing at the file on disk (nothing is copied into
// memory until the browser draws it). Moved or rewritten files get a new one.

const urls = new Map(); // relative path -> Promise<blob URL | undefined>

function urlFor(rel) {
  if (!rel) return Promise.resolve(undefined);
  if (!urls.has(rel)) {
    urls.set(
      rel,
      fsx
        .readFile(rel)
        .then((file) => URL.createObjectURL(file))
        .catch(() => (urls.delete(rel), undefined)),
    );
  }
  return urls.get(rel);
}

function forgetUrl(rel) {
  const p = rel && urls.get(rel);
  if (!p) return;
  urls.delete(rel);
  // Revoke a little later, so an <img> mid-swap doesn't flash.
  p.then((u) => u && setTimeout(() => URL.revokeObjectURL(u), 5000));
}

store.events.on('files-moved', (pairs) => pairs.forEach(([from]) => forgetUrl(from)));
store.events.on('file-written', (rel) => forgetUrl(rel));

async function publicItem(item) {
  const { hash, inbox, ...rest } = item;
  // app.js never opens a link's bookmark file, so don't read it.
  const [src, thumbSrc] = await Promise.all([urlFor(item.kind === 'link' ? null : item.file || item.inbox), urlFor(item.thumb)]);
  return { ...rest, src, thumbSrc };
}

function publicCategory(c) {
  const items = store.categoryItems(c.name);
  return { ...c, count: items.length, latest: items.map((i) => i.createdAt).sort().at(-1) || c.createdAt };
}

const aiState = () => ({ enabled: aiEnabled(), hasKey: Boolean(settings.apiKey), model: settings.model });

// ---------- events (stands in for EventSource('/api/events')) ----------

const stream = new EventTarget();
let order = Promise.resolve();

/** Sends events in the order they happened, even though building an item's URLs is async. */
function send(type, build) {
  order = order
    .then(async () => stream.dispatchEvent(new MessageEvent(type, { data: JSON.stringify(await build()) })))
    .catch((err) => console.error('[events]', err));
}

store.events.on('item', (item) => send('item', () => publicItem(item)));
store.events.on('sorted', (info) => send('sorted', () => info));
store.events.on('deleted', (id) => send('deleted', () => ({ id })));
store.events.on('categories', () => send('categories', () => store.listCategories().map(publicCategory)));
store.events.on('settings', () => send('settings', aiState));

/** app.js re-fetches everything after an 'error' followed by 'open'. */
function resync() {
  stream.dispatchEvent(new Event('error'));
  stream.dispatchEvent(new Event('open'));
}

// ---------- the API ----------

const folderName = (name) => (typeof name === 'string' && name.trim()) || undefined;

async function handle(method, path, body) {
  let m;

  if (method === 'GET' && path === '/api/library') {
    return {
      ai: aiState(),
      libraryDir: fsx.rootName(),
      categories: store.listCategories().map(publicCategory),
      items: await Promise.all(store.allItems().map(publicItem)),
    };
  }

  if (method === 'POST' && path === '/api/upload') {
    const target = folderName(body.get('category'));
    const results = [];
    for (const file of body.getAll('files')) {
      const { item, duplicate } = await ingestFile(file, { target });
      results.push({ item: await publicItem(item), duplicate });
    }
    return { results };
  }

  if (method === 'POST' && path === '/api/paste') {
    const { item, duplicate } = await ingestText(String(body?.text || ''), { target: folderName(body?.category) });
    return { results: [{ item: await publicItem(item), duplicate }] };
  }

  if ((m = path.match(/^\/api\/items\/([^/]+)$/))) {
    const id = decodeURIComponent(m[1]);
    if (method === 'PATCH') {
      const { category, title, description, tags, favorite } = body || {};
      if (!store.getItem(id)) throw store.httpError(404, 'Item not found');
      const patch = {};
      if (typeof title === 'string') patch.title = title.trim();
      if (typeof description === 'string') patch.description = description.trim();
      if (Array.isArray(tags)) patch.tags = tags.map((t) => String(t).toLowerCase().trim()).filter(Boolean);
      if (typeof favorite === 'boolean') patch.favorite = favorite;
      let item = store.updateItem(id, patch);
      if (typeof category === 'string' && category.trim()) item = await store.moveItem(id, category.trim());
      return { item: await publicItem(item) };
    }
    if (method === 'DELETE') {
      const item = store.getItem(id);
      if (item) [store.relPath(item), item.thumb].forEach(forgetUrl);
      await store.deleteItem(id);
      return { ok: true };
    }
  }

  if (method === 'POST' && (m = path.match(/^\/api\/items\/([^/]+)\/resort$/))) {
    return { item: await publicItem(resort(decodeURIComponent(m[1]))) };
  }

  if (method === 'POST' && path === '/api/categories') {
    const name = String(body?.name || '').trim();
    if (!name) throw store.httpError(400, 'Folder needs a name');
    const parent = typeof body?.parent === 'string' && body.parent;
    const category = parent
      ? await store.createSubfolder(parent, name)
      : (await store.ensureCategory(name, { description: String(body?.description || ''), createdBy: 'you' })).category;
    return { category: publicCategory(category) };
  }

  if ((m = path.match(/^\/api\/categories\/(.+)$/))) {
    const name = decodeURIComponent(m[1]);
    if (method === 'PATCH') {
      const { name: newName, description, pinned } = body || {};
      let category = store.listCategories().find((c) => c.name === name);
      if (!category) throw store.httpError(404, 'Folder not found');
      if (typeof pinned === 'boolean') category = store.pinCategory(category.name, pinned);
      if (newName !== undefined || description !== undefined) category = await store.renameCategory(category.name, newName, description);
      return { category: publicCategory(category) };
    }
    if (method === 'DELETE') {
      await store.removeCategory(name);
      return { ok: true };
    }
  }

  if (path === '/api/settings') {
    if (method === 'GET') {
      return {
        hasKey: Boolean(settings.apiKey),
        keyHint: settings.apiKey ? `…${settings.apiKey.slice(-4)}` : '',
        autoSort: settings.autoSort,
        model: settings.model,
        models: MODELS,
        libraryDir: fsx.rootName(),
        theme: settings.theme,
        version: `${VERSION} (web)`,
      };
    }
    if (method === 'PUT') {
      const { apiKey, autoSort, model, theme } = body || {};
      const patch = {};
      if (['system', 'light', 'dark'].includes(theme)) patch.theme = theme;
      if (typeof model === 'string' && MODELS.some((x) => x.id === model)) patch.model = model;
      if (typeof autoSort === 'boolean') patch.autoSort = autoSort;
      if (typeof apiKey === 'string') {
        const key = apiKey.trim();
        if (key) {
          const problem = await verifyKey(key, patch.model || settings.model);
          if (problem) throw store.httpError(400, problem);
        }
        patch.apiKey = key;
      }
      await saveSettings(patch);
      store.events.emit('settings');
      return { ok: true, ai: aiState() };
    }
  }

  throw store.httpError(404, `Not found: ${method} ${path}`);
}

async function api(path, { method = 'GET', body } = {}) {
  try {
    return await handle(method, new URL(path, location.origin).pathname, body);
  } catch (err) {
    if (!err.status) console.error(err);
    throw new Error(err.message || 'Something went wrong');
  }
}

// ---------- opening a library ----------

/** Loads the library in `handle` and returns what app.js expects as window.magpie. */
export async function openLibrary(handle, { switchLibrary }) {
  fsx.setRoot(handle);
  await store.load();
  resumePending();
  backfillThumbnails().catch((err) => console.error('[thumbs]', err));

  // If the desktop app (or another tab) changed the library while this tab was
  // in the background, pick up its version when you come back.
  const check = async () => {
    if (document.visibilityState !== 'visible') return;
    if (await store.changedOnDisk()) {
      await store.load();
      resync();
    }
  };
  document.addEventListener('visibilitychange', check);
  window.addEventListener('focus', check);
  // Write any pending change before the tab goes away.
  window.addEventListener('pagehide', () => store.flush());

  return { api, events: () => stream, switchLibrary };
}
