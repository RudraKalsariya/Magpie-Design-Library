// File types that are sorted by simple rules, never shown to Claude.
// Shared by the desktop app and the web app.

export const RULES = [
  { exts: ['ttf', 'otf', 'woff', 'woff2'], kind: 'font', category: 'Fonts', description: 'Typeface files you can install or preview.' },
  { exts: ['mp4', 'mov', 'webm', 'm4v'], kind: 'video', category: 'Motion', description: 'Videos, animations and motion references.' },
  {
    exts: ['psd', 'ai', 'fig', 'sketch', 'xd', 'indd', 'afdesign', 'afphoto', 'aep', 'prproj', 'procreate', 'kra', 'xcf'],
    kind: 'file',
    category: 'Source Files',
    description: 'Editable working files from design tools.',
  },
  { exts: ['glb', 'gltf', 'obj', 'fbx', 'stl', 'usdz', 'blend', 'c4d', '3ds'], kind: 'file', category: '3D Models', description: '3D models and scenes.' },
  { exts: ['zip', 'rar', '7z', 'tar', 'gz'], kind: 'file', category: 'Archives', description: 'Compressed bundles and asset packs.' },
];

export const IMAGE_EXTS = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif', 'svg', 'tif', 'tiff', 'bmp', 'heic', 'heif'];

export const MIME_EXT = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp', 'image/avif': 'avif',
  'image/svg+xml': 'svg', 'image/tiff': 'tiff', 'image/bmp': 'bmp', 'image/heic': 'heic',
  'application/pdf': 'pdf', 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm',
  'font/ttf': 'ttf', 'font/otf': 'otf', 'font/woff': 'woff', 'font/woff2': 'woff2', 'text/plain': 'txt',
};

export function ruleFor(ext) {
  return RULES.find((r) => r.exts.includes(ext)) || null;
}

export function kindFor(ext) {
  if (IMAGE_EXTS.includes(ext)) return 'image';
  if (ext === 'pdf') return 'pdf';
  if (ext === 'txt' || ext === 'md') return 'note';
  return ruleFor(ext)?.kind || 'file';
}
