import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { build } from 'vite';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const distDir = resolve(rootDir, 'dist');

if (existsSync(distDir)) {
  rmSync(distDir, { recursive: true, force: true });
}
mkdirSync(distDir, { recursive: true });

// 1. Popup & Options React pages
await build({
  root: resolve(rootDir, 'src'),
  base: './',
  plugins: [react()],
  build: {
    outDir: distDir,
    emptyOutDir: false,
    rollupOptions: {
      input: {
        popup: resolve(rootDir, 'src/popup/index.html'),
        options: resolve(rootDir, 'src/options/index.html'),
      },
    },
  },
  logLevel: 'warn',
});

// 2. Background Service Worker (ESM single bundle)
await build({
  root: rootDir,
  configFile: false,
  build: {
    outDir: distDir,
    emptyOutDir: false,
    lib: {
      entry: resolve(rootDir, 'src/background/service-worker.ts'),
      formats: ['es'],
      fileName: () => 'background.js',
    },
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
      },
    },
  },
  logLevel: 'warn',
});

// 3. Content Script (self-contained IIFE — zero top-level ES imports)
await build({
  root: rootDir,
  configFile: false,
  build: {
    outDir: distDir,
    emptyOutDir: false,
    lib: {
      entry: resolve(rootDir, 'src/content/index.ts'),
      formats: ['iife'],
      name: 'LikitContent',
      fileName: () => 'content.js',
    },
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
      },
    },
  },
  logLevel: 'warn',
});

// 4. Copy manifest.json and icons
cpSync(resolve(rootDir, 'public'), distDir, { recursive: true });

console.log('Built @likit/extension -> apps/extension/dist');
