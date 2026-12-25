import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  base: './',
  build: {
    rollupOptions: {
      input: {
        ecran: resolve(__dirname, 'index.html'),
        manette: resolve(__dirname, 'manette.html'),
      },
    },
  },
});
