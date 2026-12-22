import { readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/** The built app may load only its own files and may not send data anywhere, not even to its own host. */
const POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "font-src 'self'",
  "img-src 'self' data:",
  "connect-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
].join('; ');

/** Build only: the development server needs a live connection to reload the page. */
const privacy: Plugin = {
  name: 'privacy-policy-and-licenses',
  apply: 'build',
  transformIndexHtml: () => [
    { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: POLICY }, injectTo: 'head-prepend' },
    { tag: 'meta', attrs: { name: 'referrer', content: 'no-referrer' }, injectTo: 'head-prepend' },
  ],
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'licenses.txt', source: readFileSync('THIRD_PARTY_NOTICES.md', 'utf8') });
  },
};

export default defineConfig({
  // Relative addresses, so the built app works from any folder. GitHub Pages serves it from /room-analyzer/.
  base: './',
  plugins: [react(), privacy],
  test: { include: ['src/**/*.test.{ts,tsx}'] },
});
