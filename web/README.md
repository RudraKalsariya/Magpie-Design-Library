# Magpie on the web

Magpie in the browser. You pick a folder on your computer and everything you add is saved there, in exactly the same format as the desktop app, so either app can open the same library. Nothing is stored on a server. The only server code is a small link fetcher (`api/link.js`) that gets pasted links' titles and preview images, because a web page can't read other sites itself.

Works in Chromium browsers (Chrome, Edge, Arc, Opera) on a computer. Safari and Firefox don't support the File System Access API and get a screen pointing to Chrome/Edge or the desktop app. Brave gets steps for turning the API on in `brave://flags`.

## The flow

```
magpie-library.vercel.app (landing page, its own repo)
   ├─ Get started ─▶ /start            1 Welcome · 2 Browser check · 3 Choose your folder · 4 You're all set ─▶ /
   └─ Log in ──────▶ /                 opens the library straight away
                       ├─ no folder chosen in this browser yet ─▶ /start?mode=open (pick your Magpie folder) ─▶ /
                       ├─ browser can't do it ─────────────────▶ /start (browser check explains what to do)
                       └─ Chrome wants access allowed again ───▶ one "Welcome back" click, then the library
Settings › Switch library ─▶ /start?mode=switch
```

The folder has to be picked on this site's own address: browsers tie folder access to the site that asked for it, so the landing page can't pick it for the app.

## Run it

```sh
cd web
npm install
npm run dev       # http://localhost:5199, no CSP, hot reload
npm run build
npm run preview   # http://localhost:5198, the built site with the production security headers
```

Open the page in Chrome and pick a folder. A dedicated folder such as `Documents/Magpie` works best. Chrome refuses system folders and the root of your home folder.

## How it fits together

```
public/app.js, public/styles.css   The desktop UI, used unchanged. When window.magpie is set
                                   it sends its API calls and live events there instead of
                                   to the Express server.
web/src/main.js                    Picks the route: /start (onboarding) or / (the app).
web/src/onboarding.js              /start: welcome, browser check (Chrome/Edge, Brave flag,
                                   Safari/Firefox, phones), choosing the folder, done; and the
                                   short "Log in" / "Switch library" path.
web/src/boot.js                    /: opens the remembered folder, sets window.magpie, then
                                   loads app.js. "Welcome back" when Chrome asks again.
web/src/ui.js, browser.js,         Shared screen pieces (website look), browser detection,
web/src/folder.js                  picking and remembering the folder.
web/src/backend/api.js             Answers app.js's /api/* calls locally, with the same paths,
                                   shapes and events as src/server.js. Library files are
                                   shown through blob: URLs.
web/src/backend/store.js           Port of src/store.js over the File System Access API.
web/src/backend/ingest.js          Port of src/ingest.js: intake, sort queue, thumbnail backfill.
web/src/backend/classify.js        Port of src/classify.js: Claude from the browser, your own key.
web/src/backend/media.js           Thumbnails and colours with createImageBitmap + OffscreenCanvas
                                   (Sharp's job on desktop): 720px WebP q82 in .thumbs/<id>.webp.
web/src/backend/fsx.js             Path-based file helpers (read, atomic write, move, rename).
web/src/backend/links.js           Asks the link fetcher for a page's title and preview image,
                                   or for the file a link points at.
web/server/link.js                 The link fetcher: POST /api/link. A Vercel Function in
web/api/link.js                    production (api/link.js), Vite middleware in dev/preview.
shared/                            Pure modules for both apps: file-type rules, naming,
                                   the Claude prompt and schema, the font-name parser.
```

The folder handle and settings (API key, model, auto-sort, theme) live in IndexedDB in this browser, never in the library folder.

## Security

- `csp.js` holds the security headers. `vite preview` sends them, and `vercel.json` must contain the same values (the build fails if they differ). `connect-src` allows only `'self'` and `https://api.anthropic.com`.
- No third-party scripts, fonts or CDNs. Dependencies are pinned to exact versions.
- All user text is inserted as text, never HTML (app.js's `el()` helper). SVGs are only drawn through `<img>`/`createImageBitmap`, so scripts inside them can't run.
- The link fetcher (`server/link.js`) only fetches http(s) on ports 80/443, refuses private, loopback and link-local addresses (checked on the address it actually connects to, on every redirect), only answers the app's own pages (`Sec-Fetch-Site: same-origin`, JSON POST), caps sizes and time, rate-limits per address, and only returns files that are images, videos, fonts or PDFs, as downloads with a sandboxing CSP. It logs and stores nothing, and the link travels in the request body rather than the URL.
- Links are saved as `.html` bookmark files, not `.url` shortcuts like the desktop app: Chrome doesn't let web pages create, read, move or delete `.url`, `.lnk`, `.local` or `.scf` files. A desktop-made `.url` link is rewritten as `.html` when the web app moves it.
- Whoever controls this site's code inherits users' folder access, so keep 2FA on GitHub and on the hosting account.

## Deploy (Vercel)

Make a Vercel project from this repo with **Root Directory** set to `web`, named **magpie-library-app** so it's served at `https://magpie-library-app.vercel.app`. That's the address the website's "Web app" links and its `/app` redirect point to (`appUrl` in the website's `assets/js/site.js`). If you use another name or your own domain, change it there too.

The welcome screens link back to the website at `https://magpie-library.vercel.app` (`SITE` in `src/main.js`) and share its look: Instrument Sans (in `public/fonts`, under the SIL Open Font License), black and white, and the same header and footer.

 Leave "Include files outside the root directory" on, because the build imports `../public` and `../shared`. `vercel.json` sets the build command, output folder and headers.

## Not in the prototype yet

- **PDF thumbnails** (pdf.js). PDFs open in Chrome's viewer but show a "PDF" tile in the grid, the same as on desktop.
- **Two apps at once:** if the desktop app changes `.library.json` while the web tab is in the background, the tab reloads it when you come back. Changes made in both at the same moment aren't merged: the later save wins.
- **Installable PWA**, and a "recent libraries" list for Switch library.
