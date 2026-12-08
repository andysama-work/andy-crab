import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  esbuild: { jsx: 'automatic' },
  server: {
    fs: {
      allow: ['./', '../../../models/', '../../../shared/specs/']
        .map((path) => fileURLToPath(new URL(path, import.meta.url))),
    },
  },
});
