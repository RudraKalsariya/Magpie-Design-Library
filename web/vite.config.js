import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { SECURITY_HEADERS } from './csp.js';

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

export default defineConfig({
  // The UI (../public) and the format rules (../shared) are shared with the desktop app.
  server: { fs: { allow: [repo] }, port: 5199 },
  preview: { port: 5198, headers: SECURITY_HEADERS },
  // ../shared imports zod; make sure it gets the same copy as the SDK helper does.
  resolve: { dedupe: ['zod', '@anthropic-ai/sdk'] },
  define: { __MAGPIE_VERSION__: JSON.stringify(version) },
  build: { target: 'es2022', sourcemap: false },
  plugins: [checkHeaders()],
});
