import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

// base './' : le site marche aussi bien sur GitHub Pages (sous-dossier) qu'en local.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    chunkSizeWarningLimit: 2000,
    rollupOptions: {
      input: {
        ecran: resolve(__dirname, 'index.html'),
        manette: resolve(__dirname, 'manette.html'),
      },
    },
  },
});
