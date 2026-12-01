// Talks to this site's link fetcher (POST /api/link, see ../../server/link.js).
// The browser can't read other sites itself, so page titles, preview images and
// linked files come through it.

async function post(url, file) {
  return fetch('/api/link', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ url, file }),
  });
}

/**
 * What's at a link: {type:'page', url, title, description, siteName, image}
 * or {type:'file', url, contentType, name}. null if it couldn't be fetched.
 */
export async function unfurl(url) {
  try {
    const res = await post(url, false);
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

/** The bytes of an image, video, font or PDF at `url`. Throws if it isn't one. */
export async function download(url) {
  const res = await post(url, true);
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error || `Couldn’t download (${res.status})`);
  return res.blob();
}
