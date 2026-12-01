import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { SECURITY_HEADERS } from './csp.js';
import { handleLink } from './server/link.js';

const repo = fileURLToPath(new URL('..', import.meta.url));
const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

// vercel.json must send exactly the headers `vite preview` sends, or what we
// test locally isn't what ships.
function checkHeaders() {
  return {
    name: 'check-headers',
    buildStart() {
      const vercel = JSON.parse(readFileSync(new URL('./vercel.json', import.meta.url), 'utf8'));
      const sent = Object.fromEntries(vercel.headers.find((h) => h.source === '/(.*)').headers.map((h) => [h.key, h.value]));
      for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
        if (sent[key] !== value) this.error(`vercel.json ${key} differs from csp.js. Copy it from csp.js.`);
      }
    },
  };
}

// POST /api/link (the link fetcher) runs as a Vercel Function in production.
// Serve the same code locally so pasting links works in dev and preview too.
function linkFetcher() {
  const middleware = async (req, res, next) => {
    if (req.url.split('?')[0] !== '/api/link') return next();
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const result = await handleLink({ method: req.method, headers: req.headers, body: Buffer.concat(chunks), ip: req.socket.remoteAddress });
    res.writeHead(result.status, result.headers);
    res.end(result.body);
  };
  return {
    name: 'link-fetcher',
    configureServer: (server) => void server.middlewares.use(middleware),
    configurePreviewServer: (server) => void server.middlewares.use(middleware),
  };
}

export default defineConfig({
  // The UI (../public) and the format rules (../shared) are shared with the desktop app.
  server: { fs: { allow: [repo] }, port: 5199 },
  preview: { port: 5198, headers: SECURITY_HEADERS },
  // ../shared imports zod; make sure it gets the same copy as the SDK helper does.
  resolve: { dedupe: ['zod', '@anthropic-ai/sdk'] },
  define: { __MAGPIE_VERSION__: JSON.stringify(version) },
  build: { target: 'es2022', sourcemap: false },
  plugins: [checkHeaders(), linkFetcher()],
});
