# Magpie privacy policy

_Last updated: 1 December 2026_

Magpie is a design library that runs on your own computer. This policy explains what happens to your information when you use it. It covers the desktop app and Magpie on the web; the differences for the web version are in [Magpie on the web](#magpie-on-the-web).

## The short version

- Everything you save stays on your computer.
- Magpie has no accounts, no analytics, no tracking and no ads, and it doesn't send anything to us.
- Magpie only connects to the internet when you paste a link, or when you turn on optional auto-sorting with your own Anthropic API key.

## What Magpie stores, and where

| What | Where |
| --- | --- |
| The files you add (images, fonts, PDFs, notes, links) | Your library folder, by default `Documents/Magpie` |
| Titles, tags, colours and folder names | A file inside your library folder (`.library.json`) |
| Small preview images | Inside your library folder (`.thumbs`) |
| Your settings, including your Anthropic API key if you add one | The app's settings file in your computer's app-data folder |

None of this is uploaded anywhere by Magpie. You can see, copy, back up or delete your library folder at any time. Uninstalling Magpie doesn't delete it.

Your API key is stored in the settings file on your computer and is only sent to Anthropic, to make the auto-sorting requests you've turned on.

## When Magpie uses the internet

**When you paste or drop a link,** Magpie downloads that page (or the image or file it points to) directly from that website, to save it and show a preview. That website sees an ordinary request from your computer, as it would if you opened the link in a browser.

**When auto-sorting is on** (it's off unless you add an Anthropic API key in Settings), Magpie sends Anthropic's Claude API what it needs to choose a folder for each new item:

- a smaller copy of the image, or the PDF, or the text of a note, or a link's address, title, description and preview image;
- the original file name;
- the names and descriptions of your folders;
- for fonts whose type isn't stored in the font file, the font's name and designer.

These requests go from your computer straight to Anthropic, using your own API key, and Anthropic's [privacy policy](https://www.anthropic.com/legal/privacy) and terms apply to them. Magpie's developer never receives them. You can turn auto-sorting off, or remove your key, in **Settings** at any time.

## Magpie on the web

Magpie on the web is the same library running in your browser (Chrome, Edge and other Chromium browsers). The website delivers the app's code and fetches pasted links for you (below). It has no server that receives your files, and it loads no analytics, ads or third-party scripts.

- **Your files** are saved in the folder you pick on your computer, in exactly the same format as the desktop app. Your browser asks your permission before the site can use that folder, and you can take that permission away in your browser's site settings at any time.
- **Your settings, including your Anthropic API key,** are stored in your browser's storage for this site on this computer. They are not saved in your library folder and are not sent to us. The key is only sent to Anthropic. The site's security policy blocks the page from connecting anywhere except the site itself and Anthropic's API.
- **When auto-sorting is on**, your browser sends Anthropic the same things the desktop app does (listed above), straight from your computer.
- **Pasted links:** a browser can't read other websites by itself, so the app sends the link's address to the site's link fetcher. The fetcher downloads the page's title, description and preview image (or the image or file the link points to) from that website and passes them straight back to your browser, which saves them in your folder. It doesn't log or keep the addresses or anything it downloads. The linked website sees a request from our hosting provider, not from your computer.
- The hosting provider that serves the site keeps standard request logs (such as IP address and time), as any website's host does. Those logs never contain your files or your key.

To remove everything the web version keeps in your browser, clear this site's data in your browser settings. Your library folder stays where it is.

## Children

Magpie isn't directed at children and doesn't knowingly collect information from anyone.

## Changes

If Magpie starts doing something new with your information, for example checking a licence when paid plans are added, this policy will be updated before that version is released, and the date at the top will change.

## Contact

Questions about privacy: open an issue at https://github.com/RudraKalsariya/Magpie-Design-Library/issues
