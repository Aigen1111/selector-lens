import { resolve } from 'node:path';
import { defineConfig } from 'vite';

/**
 * Compila el content script como un único bundle IIFE autocontenido (dist/content.js).
 * Así chrome.scripting.executeScript({ files: ['content.js'] }) funciona sin chunks,
 * sin web_accessible_resources y sin conflictos de CSP en la página objetivo.
 */
export default defineConfig({
  publicDir: false,
  build: {
    outDir: resolve(__dirname, 'dist'),
    emptyOutDir: false,
    sourcemap: false,
    target: 'es2022',
    lib: {
      entry: resolve(__dirname, 'src/content/main.ts'),
      name: 'SelectorLensContent',
      formats: ['iife'],
      fileName: () => 'content.js',
    },
    rollupOptions: {
      output: {
        extend: false,
        inlineDynamicImports: true,
      },
    },
  },
});
