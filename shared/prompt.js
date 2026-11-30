// What Claude is asked when it sorts something, and the shape of its answer.
// Shared by the desktop app and the web app so both sort the same way.

import { z } from 'zod';

export { MODELS, DEFAULT_MODEL, FALLBACK_MODELS } from './models.js';

export const Classification = z.object({
  category: z.string().describe('Exact name of an existing folder, or the name of a new one.'),
  new_category_description: z
    .string()
    .describe('If you are creating a new folder, one short sentence on what belongs in it. Otherwise an empty string.'),
  title: z.string().describe('A short, specific name for this item, 2-6 words.'),
  description: z.string().describe('One sentence on what makes this worth keeping as a design reference.'),
  tags: z.array(z.string()).describe('3-8 lowercase tags: style, technique, medium, mood, notable colors.'),
});

export const SYSTEM_PROMPT = `You sort a designer's personal reference library. Everything they save — images, PDFs, links, notes — goes into exactly one folder, and you choose it. They never sort anything by hand, so your choice is the whole system.

How to choose the folder:
- Folders describe what the item is as a design reference: its format, discipline or technique. Typical folders look like Poster Layouts, Patterns, 3D Illustrations, Typography, Logos & Marks, UI Design, Packaging, Editorial Layouts, Photography, Color Palettes, Icons, Mockups, Illustrations, Textures. Sort by what it is, not by its subject: a poster with a cat on it is a poster layout, not "Animals".
- Reuse an existing folder whenever the item genuinely belongs there, and return its name exactly as written.
- When no existing folder fits, create a new one. The library is meant to grow new folders as the collection widens, so do not force an item into a poor fit just to avoid creating one. Never invent near-duplicates of an existing folder.
- New folder names are Title Case, plural where it reads naturally, 1-3 words. Not so narrow that only this item fits ("Blue Neon Posters"), not so broad that it means nothing ("Design", "Inspiration", "Images", "Misc").
- A font specimen image belongs with typography, a screenshot of an app or website with UI design, a seamless or repeating motif with patterns, rendered 3D artwork with 3D illustrations.

The title should help the designer find this again later, so name what is distinctive about it ("Swiss Grid Jazz Poster", "Chrome Blob Render"), never a generic label like "Image" or "Design".`;

export const FONT_SYSTEM_PROMPT =
  "You help a designer arrange their font files into folders by type. You only see the font's name. " +
  'If you know the typeface, or its name makes the type clear, pick the folder it belongs in. ' +
  'If you are not confident, answer with an empty string rather than guessing.';

export const fontSchema = (folders) => z.object({ folder: z.enum([...folders, '']) });

/**
 * The folder list Claude sees. Fonts subfolders are for font files only, so
 * they're not offered for images.
 * @param {Array} categories  every category in the index
 * @param {(name: string) => number} countOf  items in a category
 */
export function describeFolders(categories, countOf) {
  const cats = categories.filter((c) => !c.parent);
  if (!cats.length) return 'There are no folders yet. This is the first item in the library, so create a folder for it.';
  return (
    'Existing folders:\n' +
    cats
      .map((c) => {
        const n = countOf(c.name);
        return `- ${c.name}${c.description ? ` — ${c.description}` : ''} (${n} item${n === 1 ? '' : 's'})`;
      })
      .join('\n')
  );
}

export function fontQuestion(font, folders) {
  return [
    `Font: ${font.fullName || font.family}`,
    font.designer && `Designer: ${font.designer}`,
    `Folders: ${folders.join(', ')}`,
    'Which folder does this font belong in?',
  ]
    .filter(Boolean)
    .join('\n');
}

/** Tidies Claude's answer into what gets stored on the item. */
export function normalizeClassification(out) {
  if (!out || !out.category?.trim()) throw new Error('Claude returned no category');
  return {
    category: out.category.trim(),
    categoryDescription: out.new_category_description.trim(),
    title: out.title.trim(),
    description: out.description.trim(),
    tags: [...new Set(out.tags.map((t) => t.toLowerCase().trim()).filter(Boolean))].slice(0, 10),
  };
}
