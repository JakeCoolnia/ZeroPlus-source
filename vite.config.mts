import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import istanbul from 'vite-plugin-istanbul';

/**
 * Content security policy for the packaged app. The page only loads its own files: every
 * eero call goes through the main process, so it never needs to reach the network itself.
 * Added at build time only, because the dev server injects inline scripts for hot reload.
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "frame-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

const csp = (): Plugin => ({
  name: 'zeroplus-csp',
  apply: 'build',
  transformIndexHtml: (html) => html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
});

// Coverage builds only (test/coverage.mjs sets this): count which lines of src/ run, in window.__coverage__.
const COVERAGE = !!process.env.ZEROPLUS_COVERAGE_BUILD;

export default defineConfig({
  base: './',
  plugins: [react(), csp(), ...(COVERAGE ? [istanbul({ include: 'src/**', extension: ['.ts', '.tsx'], forceBuildInstrument: true, requireEnv: false })] : [])],
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  build: { outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 1500, ...(COVERAGE ? { sourcemap: true, minify: false } : {}) },
});
