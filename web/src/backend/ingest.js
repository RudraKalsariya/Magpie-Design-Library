// Takes whatever you give the library (files, pasted links, pasted text), looks
// at it, asks the sorter where it goes, and files it into that folder.
// A port of ../../../src/ingest.js for the browser.
//
// A web page can't fetch other sites (CORS), so pasted links go through this
// site's link fetcher (./links.js) for the page title and preview image, or for
// the file itself when the link points at an image, video, font or PDF.

import * as fsx from './fsx.js';
import * as store from './store.js';
import { aiEnabled } from './settings.js';
import { classify, classifyFont, AIUnavailableError } from './classify.js';
import { lookAtImage, blobToBase64 } from './media.js';
import { unfurl, download } from './links.js';
import { fontInfo } from '../../../shared/fontname.js';
import { ruleFor, kindFor, MIME_EXT } from '../../../shared/rules.js';
import { titleFromName, extOf } from '../../../shared/naming.js';

const MAX_PDF_BYTES = 24 * 1024 * 1024;
const CONCURRENCY = 3;

// ---------- work queue ----------

const queue = [];
let running = 0;

function enqueue(id) {
  if (!queue.includes(id)) queue.push(id);
  pump();
}

function pump() {
  while (running < CONCURRENCY && queue.length) {
    const id = queue.shift();
    running++;
    processItem(id).finally(() => {
      running--;
      pump();
    });
  }
}

/** Anything left half-sorted when the app last stopped gets picked up again. */
export function resumePending() {
  for (const item of store.allItems()) {
    if (item.status === 'processing') enqueue(item.id);
  }
}

// ---------- helpers ----------

async function sha256(data) {
  const buf = typeof data === 'string' ? new TextEncoder().encode(data) : await data.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function newItem(fields) {
  return {
    status: 'processing',
    category: null,
    file: null,
    title: '',
    description: '',
    tags: [],
    createdAt: new Date().toISOString(),
    ...fields,
  };
}

async function inflate(data) {
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// ---------- intake ----------

/** A File from a drop, paste or the + dialog. `target` is a folder you picked; without one, the sorter decides. */
export async function ingestFile(file, { target } = {}) {
  const originalName = file.name || '';
  const mime = file.type || '';
  const ext = extOf(originalName) || MIME_EXT[mime.split(';')[0]] || '';
  const hash = await sha256(file);
  const dup = store.findByHash(hash);
  if (dup) return { item: dup, duplicate: true };
  const id = store.newId();
  const inbox = `${store.INBOX_DIR}/${id}${ext ? `.${ext}` : ''}`;
  await fsx.writeFile(inbox, file);
  const item = newItem({
    id,
    kind: kindFor(ext),
    inbox,
    originalName,
    ext: ext ? `.${ext}` : '',
    mime,
    size: file.size,
    hash,
    title: titleFromName(originalName),
    target: target || undefined,
  });
  store.addItem(item);
  enqueue(id);
  return { item, duplicate: false };
}

/** Pasted text: a link to a page, or just a note. */
export async function ingestText(text, { target } = {}) {
  const value = text.trim();
  if (!value) throw store.httpError(400, 'Nothing to save');
  if (/^https?:\/\/\S+$/i.test(value)) return ingestUrl(value, { target });

  const hash = await sha256(`note:${value}`);
  const dup = store.findByHash(hash);
  if (dup) return { item: dup, duplicate: true };
  const id = store.newId();
  const inbox = `${store.INBOX_DIR}/${id}.txt`;
  await fsx.writeFile(inbox, value);
  const firstLine = value.split('\n')[0].slice(0, 60);
  const size = new TextEncoder().encode(value).length;
  const item = newItem({ id, kind: 'note', inbox, ext: '.txt', size, hash, text: value.slice(0, 5000), title: firstLine, target: target || undefined });
  store.addItem(item);
  enqueue(id);
  return { item, duplicate: false };
}

async function ingestUrl(url, { target }) {
  const hash = await sha256(`url:${url}`);
  const dup = store.findByHash(hash);
  if (dup) return { item: dup, duplicate: true };

  const meta = await unfurl(url);

  // A direct link to an image, PDF, font or video: download it and treat it like a dropped file.
  if (meta?.type === 'file') {
    try {
      const blob = await download(meta.url);
      return await ingestFile(new File([blob], meta.name, { type: blob.type || meta.contentType }), { target });
    } catch {
      // Keep it as a bookmark instead.
    }
  }

  // Otherwise it's a page: keep it as a bookmark with its preview image.
  const page = meta?.type === 'page' ? meta : {};
  let host = url;
  try {
    host = new URL(url).hostname.replace(/^www\./, '');
  } catch {}
  const title = page.title || host;
  const id = store.newId();
  // Not a .url shortcut like the desktop app writes: Chrome doesn't allow those (see store.SHELL_FILE).
  const inbox = `${store.INBOX_DIR}/${id}${store.BOOKMARK_EXT}`;
  await fsx.writeFile(inbox, store.bookmarkHtml(url, title));
  const item = newItem({
    id,
    kind: 'link',
    inbox,
    ext: store.BOOKMARK_EXT,
    hash,
    url,
    site: page.siteName || host,
    pageTitle: page.title || '',
    pageDescription: page.description || '',
    previewUrl: page.image || '',
    title,
    target: target || undefined,
  });
  store.addItem(item);
  enqueue(id);
  return { item, duplicate: false };
}

// ---------- looking at things ----------

async function look(item, srcRel, forAI) {
  const ext = item.ext.slice(1);
  const name = item.originalName ? `Original filename: ${item.originalName}` : '';

  if (item.kind === 'image') {
    try {
      const { patch, block } = await lookAtImage(await fsx.readFile(srcRel), item.id, { svg: ext === 'svg', forAI });
      return { patch, blocks: [block], context: name };
    } catch {
      return { patch: {}, blocks: null, context: name, unreadable: 'This image format could not be read.' };
    }
  }

  if (item.kind === 'pdf') {
    const blocks = [];
    if (forAI && item.size <= MAX_PDF_BYTES) {
      const data = await blobToBase64(await fsx.readFile(srcRel));
      blocks.push({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data } });
    }
    return { patch: {}, blocks, context: `${name}\nThis is a PDF${blocks.length ? '' : ' too large to show you; judge from its name'}.` };
  }

  if (item.kind === 'note') {
    const text = (await fsx.readText(srcRel)).slice(0, 20000);
    return {
      patch: { text: text.slice(0, 5000) },
      blocks: [{ type: 'text', text: `A text note they saved:\n"""\n${text}\n"""` }],
      context: name,
    };
  }

  if (item.kind === 'link') {
    const blocks = [];
    let patch = {};
    if (item.thumb && forAI) {
      // Re-sorting: reuse the preview we already downloaded.
      try {
        const data = await blobToBase64(await fsx.readFile(item.thumb));
        blocks.push({ type: 'image', source: { type: 'base64', media_type: 'image/webp', data } });
      } catch {}
    } else if (item.previewUrl && !item.thumb) {
      try {
        const looked = await lookAtImage(await download(item.previewUrl), item.id, { forAI });
        patch = looked.patch;
        if (looked.block) blocks.push(looked.block);
      } catch {}
    }
    const context = [
      `A web page they bookmarked: ${item.url}`,
      item.pageTitle && `Page title: ${item.pageTitle}`,
      item.pageDescription && `Page description: ${item.pageDescription}`,
      blocks.length ? 'The image above is the page’s preview image.' : '',
    ]
      .filter(Boolean)
      .join('\n');
    blocks.push({ type: 'text', text: context });
    return { patch, blocks, context: '' };
  }

  if (item.kind === 'font') {
    const bytes = new Uint8Array(await (await fsx.readFile(srcRel)).arrayBuffer());
    const info = await fontInfo(bytes, inflate);
    return {
      patch: info
        ? {
            title: info.fullName || item.title,
            fontFamily: info.family,
            fontStyle: info.style,
            tags: [info.family, info.style, info.type && ({ sans: 'sans serif', mono: 'monospace' }[info.type] || info.type)].filter(Boolean).map((t) => t.toLowerCase()),
          }
        : {},
      rule: ruleFor(ext),
      font: info,
    };
  }

  return { patch: {}, rule: ruleFor(ext) || { category: 'Files', description: 'Other files.' } };
}

// ---------- sorting ----------

async function processItem(id) {
  const item = store.getItem(id);
  if (!item) return;
  const previousCategory = item.category;
  try {
    const src = store.relPath(item);
    const useAI = !item.target && aiEnabled();
    const seen = await look(item, src, useAI);
    Object.assign(item, seen.patch);

    let decision;
    if (item.target) {
      decision = { category: item.target, sortedBy: 'you' };
    } else if (item.kind === 'font') {
      decision = { category: store.FONTS, sortedBy: 'rule', ...(await fontFolderFor(seen.font)) };
    } else if (seen.rule) {
      decision = { category: seen.rule.category, categoryDescription: seen.rule.description, sortedBy: 'rule' };
    } else if (!useAI) {
      // Auto-sorting is off: it waits in Unsorted until you pick a folder.
      decision = { category: store.UNSORTED, categoryDescription: 'Things waiting for a folder.', sortedBy: 'fallback' };
      delete item.error;
    } else {
      try {
        if (seen.unreadable) throw new Error(seen.unreadable);
        decision = { ...(await classify(seen.blocks, seen.context)), sortedBy: 'ai' };
        delete item.error;
      } catch (err) {
        if (!(err instanceof AIUnavailableError)) console.error(`[sort] ${item.originalName || item.url || id}:`, err.message);
        decision = { category: store.UNSORTED, categoryDescription: 'Things waiting for a folder.', sortedBy: 'fallback' };
        item.error = err instanceof AIUnavailableError ? `${err.message}. Check your API key in Settings.` : err.message;
      }
    }

    const { category, created } = await store.ensureCategory(decision.category, {
      description: decision.categoryDescription,
      createdBy: { ai: 'ai', you: 'you' }[decision.sortedBy] || 'rule',
    });
    if (decision.title) item.title = decision.title;
    if (decision.description) item.description = decision.description;
    if (decision.tags?.length) item.tags = decision.tags;
    if (!item.title) item.title = titleFromName(item.originalName) || 'Untitled';
    delete item.target;

    await store.placeFile(item, src, category.name);
    store.updateItem(id, { status: 'ready', sortedBy: decision.sortedBy, sortedAt: new Date().toISOString() });
    store.events.emit('sorted', { id, category: category.name, created, previous: previousCategory, by: decision.sortedBy });
    if (previousCategory && previousCategory !== category.name) await store.pruneIfEmpty(previousCategory);
  } catch (err) {
    console.error(`[sort] failed for ${id}:`, err);
    store.updateItem(id, { status: 'error', error: err.message });
  }
}

/**
 * Which Fonts subfolder a font goes in: the type stored in the file or hinted
 * by its name, else Claude's guess from the name (if auto-sorting is on).
 * Unknown fonts stay at the top of Fonts.
 */
async function fontFolderFor(info) {
  if (!info) return {};
  const byType = store.fontTypeFolder(info.type);
  if (byType) return { category: byType, sortedBy: 'rule' };
  if (!aiEnabled()) return {};
  const subfolders = store.childrenOf(store.FONTS);
  try {
    const label = await classifyFont(info, subfolders.map(store.labelOf));
    const match = subfolders.find((c) => store.labelOf(c) === label);
    return match ? { category: match.name, sortedBy: 'ai' } : {};
  } catch (err) {
    if (!(err instanceof AIUnavailableError)) console.error(`[sort] font ${info.fullName}:`, err.message);
    return {};
  }
}

/** Ask the sorter again (e.g. after adding an API key, or if it guessed wrong). */
export function resort(id) {
  const item = store.getItem(id);
  if (!item) throw store.httpError(404, 'Item not found');
  if (!aiEnabled() && item.kind !== 'font') throw store.httpError(400, 'Turn on auto-sorting in Settings to use Re-sort');
  store.updateItem(id, { status: 'processing' });
  enqueue(id);
  return item;
}

// ---------- missing thumbnails ----------

/**
 * Images without a thumbnail (or whose thumbnail file is gone) get one, in the
 * background, a couple at a time. Also fills in size and colors if missing.
 */
export async function backfillThumbnails() {
  const todo = [];
  for (const item of store.allItems()) {
    if (item.status !== 'ready' || !item.file) continue;
    if (item.kind === 'link') {
      // Links saved before the web app could fetch pages, or whose preview is gone.
      if (!item.previewUrl && item.pageTitle) continue;
    } else if (item.kind !== 'image') continue;
    if (item.thumb && (await fsx.exists(item.thumb))) continue;
    todo.push(item);
  }
  const count = todo.length;
  const worker = async () => {
    for (let item = todo.shift(); item; item = todo.shift()) {
      if (item.kind === 'link') {
        await backfillLink(item);
        continue;
      }
      try {
        const { patch } = await lookAtImage(await fsx.readFile(item.file), item.id, { svg: item.ext === '.svg', forAI: false });
        store.updateItem(item.id, { thumb: patch.thumb, width: item.width || patch.width, height: item.height || patch.height, colors: item.colors?.length ? item.colors : patch.colors });
      } catch {
        // Unreadable here (e.g. HEIC/TIFF in Chrome): the tile shows its file type instead.
      }
    }
  };
  await Promise.all([worker(), worker()]);
  return count;
}

/** Fetches a saved link's page details (if it has none yet) and its preview image. */
async function backfillLink(item) {
  const patch = {};
  if (!item.pageTitle && !item.previewUrl) {
    const page = await unfurl(item.url);
    if (page?.type !== 'page') return;
    Object.assign(patch, {
      pageTitle: page.title || '',
      pageDescription: page.description || '',
      previewUrl: page.image || '',
      site: page.siteName || item.site,
    });
    // Only replace the title if it's still the bare site name it was saved with.
    if (page.title && (!item.title || item.title === item.site)) patch.title = page.title;
  }
  const previewUrl = patch.previewUrl ?? item.previewUrl;
  if (previewUrl) {
    try {
      const { patch: looked } = await lookAtImage(await download(previewUrl), item.id, { forAI: false });
      Object.assign(patch, { thumb: looked.thumb, width: looked.width, height: looked.height, colors: looked.colors });
    } catch {}
  }
  if (Object.keys(patch).length) store.updateItem(item.id, patch);
}
