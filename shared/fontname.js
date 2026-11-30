// Reads a font's real name ("Inter Bold") and declared type (serif, sans, script…)
// out of the file, so fonts get a proper title and land in the right Fonts
// subfolder. Handles TTF/OTF and WOFF; WOFF2 falls back to the filename.
//
// Environment-free: works on a Uint8Array. WOFF tables are zlib-compressed, so
// the caller passes `inflate` (zlib.inflateSync in Node, DecompressionStream in
// the browser). It may return a Promise.

const latin1 = (bytes, start, end) => String.fromCharCode(...bytes.subarray(start, end));

function tablesFromSfnt(bytes, view, wanted) {
  const tables = {};
  const numTables = view.getUint16(4);
  for (let i = 0; i < numTables; i++) {
    const rec = 12 + i * 16;
    const tag = latin1(bytes, rec, rec + 4);
    if (!wanted.includes(tag)) continue;
    const offset = view.getUint32(rec + 8);
    tables[tag] = bytes.subarray(offset, offset + view.getUint32(rec + 12));
  }
  return tables;
}

async function tablesFromWoff(bytes, view, wanted, inflate) {
  const tables = {};
  const numTables = view.getUint16(12);
  for (let i = 0; i < numTables; i++) {
    const rec = 44 + i * 20;
    const tag = latin1(bytes, rec, rec + 4);
    if (!wanted.includes(tag)) continue;
    const offset = view.getUint32(rec + 4);
    const compLength = view.getUint32(rec + 8);
    const origLength = view.getUint32(rec + 12);
    const data = bytes.subarray(offset, offset + compLength);
    tables[tag] = compLength < origLength ? new Uint8Array(await inflate(data)) : data;
  }
  return tables;
}

const viewOf = (t) => new DataView(t.buffer, t.byteOffset, t.byteLength);

/**
 * The type a font's designer declared in the file: OS/2 family class first,
 * then PANOSE, then the fixed-pitch flag. Null when the file doesn't say.
 */
function fontType(os2, post) {
  if (post?.length >= 16 && viewOf(post).getUint32(12) !== 0) return 'mono';
  if (!os2 || os2.length < 42) return null;
  const familyClass = os2[30];
  const [family, serifStyle, , proportion] = os2.subarray(32, 36);
  if (family === 2 && proportion === 9) return 'mono';
  if (familyClass === 10 || family === 3) return 'script';
  if (familyClass === 9 || family === 4) return 'display';
  if (familyClass === 8) return 'sans';
  if (familyClass >= 1 && familyClass <= 7) return 'serif';
  if (family === 2 && serifStyle >= 11 && serifStyle <= 13) return 'sans';
  if (family === 2 && serifStyle >= 2 && serifStyle <= 10) return 'serif';
  return null;
}

/** Names often say it outright: "Work Sans", "Young Serif", "DM Mono". */
function typeFromName(name) {
  if (/\bmono(space)?\b|\bcode\b/i.test(name)) return 'mono';
  if (/\bsans\b|grotesk|grotesque|\bgothic\b/i.test(name)) return 'sans';
  if (/\bserif\b|\bslab\b/i.test(name)) return 'serif';
  if (/\bscript\b|\bhand(written)?\b|\bbrush\b|\bcalligraph/i.test(name)) return 'script';
  return null;
}

const utf16be = new TextDecoder('utf-16be');

function readNames(table) {
  const view = viewOf(table);
  const count = view.getUint16(2);
  const stringOffset = view.getUint16(4);
  const names = {};
  for (let i = 0; i < count; i++) {
    const r = 6 + i * 12;
    const platformId = view.getUint16(r);
    const nameId = view.getUint16(r + 6);
    const length = view.getUint16(r + 8);
    const offset = view.getUint16(r + 10);
    const start = stringOffset + offset;
    let text;
    if (platformId === 3 || platformId === 0) text = utf16be.decode(table.subarray(start, start + length));
    else if (platformId === 1) text = latin1(table, start, start + length);
    else continue;
    // Prefer Windows/Unicode English strings, which come first in practice.
    if (!names[nameId] || platformId === 3) names[nameId] = text.trim();
  }
  return names;
}

/**
 * @param {Uint8Array} bytes  the whole font file
 * @param {(data: Uint8Array) => Uint8Array | Promise<Uint8Array>} inflate
 */
export async function fontInfo(bytes, inflate) {
  try {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const sig = latin1(bytes, 0, 4);
    const wanted = ['name', 'OS/2', 'post'];
    let tables = null;
    if (sig === 'wOFF') tables = await tablesFromWoff(bytes, view, wanted, inflate);
    else if (sig === '\x00\x01\x00\x00' || sig === 'OTTO' || sig === 'true') tables = tablesFromSfnt(bytes, view, wanted);
    if (!tables?.name) return null;
    const n = readNames(tables.name);
    // 16/17 are the typographic family/subfamily, 1/2 the legacy ones, 4 the full name.
    const family = n[16] || n[1];
    const style = n[17] || n[2];
    let type = null;
    try {
      type = fontType(tables['OS/2'], tables.post);
    } catch {}
    type ||= typeFromName(`${n[16] || ''} ${n[1] || ''} ${n[4] || ''}`);
    return { family, style, fullName: n[4] || [family, style].filter(Boolean).join(' '), designer: n[9] || '', type };
  } catch {
    return null;
  }
}
