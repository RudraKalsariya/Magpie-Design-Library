// Looking at images in the browser: the stand-in for Sharp in the desktop app.
// Thumbnails are 720px-wide WebP at quality 82 in .thumbs/<id>.webp, exactly
// as the desktop app writes them, so either app can use the other's.

import * as fsx from './fsx.js';
import { thumbPathFor, events } from './store.js';

const THUMB_WIDTH = 720;
const CLAUDE_MAX = 1568;
const SVG_SCALE = 200 / 72; // the desktop app rasterises SVGs at 200 dpi

/** Decodes any image Chrome can show, upright, as an ImageBitmap. */
async function decode(blob, { svg = false } = {}) {
  if (!svg) {
    try {
      return await createImageBitmap(blob, { imageOrientation: 'from-image' });
    } catch {
      // Some formats only decode through <img>; try that below.
    }
  }
  // SVGs go through <img> so they're drawn as pictures: scripts inside them never run.
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    let w = img.naturalWidth || 1024;
    let h = img.naturalHeight || 1024;
    if (svg) {
      const scale = Math.min(SVG_SCALE, 4096 / Math.max(w, h));
      w = Math.round(w * scale);
      h = Math.round(h * scale);
    }
    return await createImageBitmap(img, { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' });
  } finally {
    URL.revokeObjectURL(url);
  }
}

function fit(w, h, maxW, maxH = Infinity) {
  const scale = Math.min(1, maxW / w, maxH / h);
  return [Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale))];
}

function draw(bitmap, w, h) {
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, w, h);
  return { canvas, ctx };
}

const hex = ({ r, g, b }) => `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;

/** A small palette of the most present, visibly different colors. Same method as the desktop app. */
function paletteOf(bitmap) {
  const [w, h] = fit(bitmap.width, bitmap.height, 48, 48);
  const { ctx } = draw(bitmap, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;
  const bins = new Map();
  let total = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const bin = bins.get(key) || { r: 0, g: 0, b: 0, n: 0 };
    bin.r += r;
    bin.g += g;
    bin.b += b;
    bin.n++;
    bins.set(key, bin);
    total++;
  }
  const picked = [];
  for (const bin of [...bins.values()].sort((a, b) => b.n - a.n)) {
    if (bin.n / total < 0.01 || picked.length >= 6) break;
    const c = { r: bin.r / bin.n, g: bin.g / bin.n, b: bin.b / bin.n };
    if (picked.every((p) => Math.hypot(p.r - c.r, p.g - c.g, p.b - c.b) > 48)) picked.push(c);
  }
  return picked.map(hex);
}

export async function blobToBase64(blob) {
  const url = await new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
  return url.slice(url.indexOf(',') + 1);
}

/**
 * Thumbnail, size, colors, and a right-sized copy for Claude to look at.
 * Writes the thumbnail into .thumbs/ and returns the fields to store on the item.
 */
export async function lookAtImage(blob, id, { svg = false, forAI = true } = {}) {
  const bitmap = await decode(blob, { svg });
  try {
    const { width, height } = bitmap;
    const thumbRel = thumbPathFor(id);
    const [tw, th] = fit(width, height, THUMB_WIDTH);
    const thumb = await draw(bitmap, tw, th).canvas.convertToBlob({ type: 'image/webp', quality: 0.82 });
    await fsx.writeFile(thumbRel, thumb);
    events.emit('file-written', thumbRel);
    let colors = [];
    try {
      colors = paletteOf(bitmap);
    } catch {}
    let block = null;
    if (forAI) {
      const [cw, ch] = fit(width, height, CLAUDE_MAX, CLAUDE_MAX);
      const forClaude = await draw(bitmap, cw, ch).canvas.convertToBlob({ type: 'image/webp', quality: 0.85 });
      block = { type: 'image', source: { type: 'base64', media_type: 'image/webp', data: await blobToBase64(forClaude) } };
    }
    return { patch: { width, height, thumb: thumbRel, colors }, block };
  } finally {
    bitmap.close();
  }
}
