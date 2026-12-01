// The link fetcher behind POST /api/link. A web page can't read other sites
// (CORS), so when you paste a link the app asks this small server function to
// fetch it: the page's title, description and preview image, or the file
// itself when the link points straight at an image, video, font or PDF.
//
// Runs as a Vercel Function (../api/link.js) and inside `vite dev` / `vite
// preview` (../vite.config.js). Plain Node, no dependencies.
//
// It's a fetcher on the public internet, so it's locked down:
// - Only http(s) on the standard ports, and never private, loopback or
//   link-local addresses. The check runs on the address actually connected
//   to (a custom DNS lookup), on every redirect, so DNS tricks don't get past it.
// - Only requests from the app's own pages (Sec-Fetch-Site: same-origin, JSON body).
// - Size caps (2 MB of a page, 25 MB per file), a 10 s deadline, 5 redirects,
//   and a per-address rate limit.
// - Files come back only if they're images, videos, fonts or PDFs, as
//   downloads with a sandboxing CSP, so they can't run as pages on this site.
// - Nothing is logged or stored. The address travels in the request body, not
//   the URL, so it doesn't end up in access logs.

import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns';
import net from 'node:net';
import zlib from 'node:zlib';

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36';
const MAX_PAGE = 2_000_000;
const MAX_FILE = 25 * 1024 * 1024;
const DEADLINE = 10_000;
const MAX_REDIRECTS = 5;
const RATE = { limit: 60, windowMs: 60_000 };
const FILE_TYPES = /^(image\/|video\/|font\/|application\/pdf|application\/(x-)?font)/;

// ---------- which addresses may be fetched ----------

const blocked = new net.BlockList();
for (const [addr, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3],
]) blocked.addSubnet(addr, prefix, 'ipv4');
// (IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1 are checked against the IPv4 rules by BlockList itself.)
for (const [addr, prefix] of [['::', 127], ['64:ff9b::', 96], ['100::', 64], ['2001:db8::', 32], ['2002::', 16], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]]) {
  blocked.addSubnet(addr, prefix, 'ipv6');
}

const isBlocked = (ip) => blocked.check(ip, net.isIPv6(ip) ? 'ipv6' : 'ipv4');

const refuse = (message) => Object.assign(new Error(message), { refused: true });

/** DNS lookup that refuses names resolving to any private address. Used for the actual connection. */
function safeLookup(hostname, options, callback) {
  dns.lookup(hostname, { all: true, family: options.family || 0 }, (err, addresses) => {
    if (err) return callback(err);
    if (!addresses.length || addresses.some((a) => isBlocked(a.address))) return callback(refuse('That address isn’t allowed'));
    if (options.all) return callback(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
}

function checkUrl(raw) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw refuse('Not a web address');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw refuse('Only http and https links');
  if (url.port && url.port !== '80' && url.port !== '443') throw refuse('Only standard ports');
  if (url.username || url.password) throw refuse('Links with passwords aren’t fetched');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  // Node skips the DNS lookup for IP literals, so check those here.
  if (net.isIP(host) && isBlocked(host)) throw refuse('That address isn’t allowed');
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) throw refuse('That address isn’t allowed');
  return url;
}

// ---------- fetching ----------

function request(url, signal) {
  return new Promise((resolve, reject) => {
    const lib = url.protocol === 'https:' ? https : http;
    const req = lib.get(
      url,
      {
        lookup: safeLookup,
        signal,
        headers: { 'user-agent': UA, accept: 'text/html,application/xhtml+xml,image/*,*/*;q=0.8', 'accept-encoding': 'gzip, deflate, br', 'accept-language': 'en' },
      },
      resolve,
    );
    req.on('error', reject);
  });
}

/** GET with redirects followed by hand, so every hop is checked. */
async function fetchFollow(raw, signal) {
  let url = checkUrl(raw);
  for (let hop = 0; ; hop++) {
    const res = await request(url, signal);
    const location = res.headers.location;
    if (res.statusCode >= 300 && res.statusCode < 400 && location) {
      res.resume();
      if (hop >= MAX_REDIRECTS) throw refuse('Too many redirects');
      url = checkUrl(new URL(location, url).href);
      continue;
    }
    return { res, url };
  }
}

async function readBody(res, max, { truncate = false } = {}) {
  const encoding = String(res.headers['content-encoding'] || '').toLowerCase();
  const stream =
    encoding === 'gzip' || encoding === 'x-gzip' ? res.pipe(zlib.createGunzip())
    : encoding === 'br' ? res.pipe(zlib.createBrotliDecompress())
    : encoding === 'deflate' ? res.pipe(zlib.createInflate())
    : res;
  const chunks = [];
  let size = 0;
  for await (const chunk of stream) {
    size += chunk.length;
    if (size > max) {
      res.destroy();
      if (!truncate) throw refuse('Too big');
      chunks.push(chunk.subarray(0, chunk.length - (size - max)));
      break;
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function textOf(buf, contentType) {
  let label = /charset=["']?([\w-]+)/i.exec(contentType)?.[1];
  label ||= /<meta[^>]+charset=["']?([\w-]+)/i.exec(buf.subarray(0, 4096).toString('latin1'))?.[1];
  try {
    return new TextDecoder(label || 'utf-8').decode(buf);
  } catch {
    return new TextDecoder('utf-8').decode(buf);
  }
}

/** Title, description, site name and preview image from a page's <head>. Same rules as the desktop app. */
export function parsePageMeta(html, base) {
  const decode = (s) =>
    s
      .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
      .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
      .replace(/&quot;/g, '"')
      .replace(/&#39;|&apos;/g, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&')
      .trim();
  const metas = {};
  for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
    const attrs = {};
    for (const m of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[m[1].toLowerCase()] = m[2] ?? m[3];
    const key = (attrs.property || attrs.name || '').toLowerCase();
    if (key && attrs.content && !metas[key]) metas[key] = decode(attrs.content);
  }
  const titleTag = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  let image = metas['og:image'] || metas['og:image:url'] || metas['og:image:secure_url'] || metas['twitter:image'] || metas['twitter:image:src'] || '';
  try {
    image = image ? new URL(image, base).href : '';
    if (!/^https?:/i.test(image)) image = '';
  } catch {
    image = '';
  }
  const clip = (s, n) => (s || '').slice(0, n);
  return {
    title: clip(metas['og:title'] || metas['twitter:title'] || (titleTag ? decode(titleTag) : ''), 300),
    description: clip(metas['og:description'] || metas['twitter:description'] || metas.description || '', 1000),
    siteName: clip(metas['og:site_name'] || '', 100),
    image,
  };
}

function fileNameFor(url, contentType) {
  let name = '';
  try {
    name = decodeURIComponent(url.pathname.split('/').pop() || '');
  } catch {}
  name = name.replace(/[\\/:*?"<>|\x00-\x1f]/g, '').slice(0, 120);
  if (!/\.[a-z0-9]{2,5}$/i.test(name)) {
    const sub = contentType.split(';')[0].split('/')[1] || 'bin';
    name = `${name || 'download'}.${{ jpeg: 'jpg', 'svg+xml': 'svg', quicktime: 'mov' }[sub] || sub.replace(/[^a-z0-9]/gi, '')}`;
  }
  return name;
}

// ---------- rate limit ----------

const hits = new Map(); // ip -> [window start, count]

function overLimit(ip) {
  const now = Date.now();
  const entry = hits.get(ip);
  if (!entry || now - entry[0] > RATE.windowMs) {
    hits.set(ip, [now, 1]);
    if (hits.size > 5000) for (const [k, v] of hits) if (now - v[0] > RATE.windowMs) hits.delete(k);
    return false;
  }
  return ++entry[1] > RATE.limit;
}

// ---------- the endpoint ----------

const json = (status, data) => ({
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  body: JSON.stringify(data),
});

/**
 * POST /api/link with {"url": "...", "file": false}.
 * - file false: {"type":"page","url","title","description","siteName","image"}
 *               or {"type":"file","url","contentType","name"} if the link is a file.
 * - file true:  the file's bytes (images, videos, fonts and PDFs only).
 *
 * `headers` are the request headers (lower-case names), `body` the raw request body.
 * Returns {status, headers, body}.
 */
export async function handleLink({ method, headers, body, ip }) {
  if (method !== 'POST') return json(405, { error: 'Use POST' });
  // Only the app's own pages. Browsers set this header themselves; pages on other sites can't fake it.
  if (headers['sec-fetch-site'] !== 'same-origin') return json(403, { error: 'Not allowed' });
  if (!String(headers['content-type'] || '').startsWith('application/json')) return json(415, { error: 'Send JSON' });
  if (overLimit(ip || 'unknown')) return json(429, { error: 'Too many links at once. Try again in a minute.' });

  let input;
  try {
    input = JSON.parse(typeof body === 'string' ? body : Buffer.from(body || '').toString('utf8'));
  } catch {
    return json(400, { error: 'Bad request' });
  }
  if (typeof input?.url !== 'string' || input.url.length > 4000) return json(400, { error: 'Bad request' });

  const signal = AbortSignal.timeout(DEADLINE);
  try {
    const { res, url } = await fetchFollow(input.url, signal);
    const contentType = String(res.headers['content-type'] || '').toLowerCase();
    const isFile = FILE_TYPES.test(contentType);

    if (input.file) {
      if (res.statusCode !== 200 || !isFile) {
        res.resume();
        return json(502, { error: 'Not an image or file' });
      }
      const declared = Number(res.headers['content-length'] || 0);
      if (declared > MAX_FILE) {
        res.destroy();
        return json(413, { error: 'Too big' });
      }
      const bytes = await readBody(res, MAX_FILE);
      return {
        status: 200,
        headers: {
          'content-type': contentType.split(';')[0],
          'content-disposition': 'attachment',
          'content-security-policy': "default-src 'none'; sandbox",
          'x-content-type-options': 'nosniff',
          'cache-control': 'no-store',
        },
        body: bytes,
      };
    }

    if (res.statusCode === 200 && isFile) {
      res.resume();
      return json(200, { type: 'file', url: url.href, contentType: contentType.split(';')[0], name: fileNameFor(url, contentType) });
    }
    if (res.statusCode !== 200 || !/html|xml/.test(contentType)) {
      res.resume();
      return json(200, { type: 'page', url: url.href, title: '', description: '', siteName: '', image: '' });
    }
    const html = textOf(await readBody(res, MAX_PAGE, { truncate: true }), contentType);
    return json(200, { type: 'page', url: url.href, ...parsePageMeta(html, url.href) });
  } catch (err) {
    if (err.refused) return json(400, { error: err.message });
    return json(502, { error: signal.aborted ? 'The site took too long' : 'Couldn’t reach that site' });
  }
}
