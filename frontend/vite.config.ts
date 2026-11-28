/// <reference types="vitest/config" />
import { defineConfig } from 'vite';

declare const process: { env: Record<string, string | undefined> };
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

// The backend (FastAPI) runs on :8000. In development Vite proxies /api and /media to it,
// so the browser talks to one origin and the httpOnly session cookie just works.
const BACKEND = process.env.PALMIND_BACKEND ?? 'http://127.0.0.1:8000';
const BOOKS_CACHE_REV = 'frame-sameorigin';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.png', 'icon-192.png', 'icon-512.png'],
      manifest: {
        name: 'PalMind - العقل الفلسطيني',
        short_name: 'PalMind',
        description: 'Learning without boundaries - offline-first adaptive learning',
        lang: 'ar',
        dir: 'rtl',
        theme_color: '#163847',
        background_color: '#0e2731',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
        ],
      },
      workbox: {
        // App shell is precached; API data is cached in IndexedDB by the app itself.
        globPatterns: ['**/*.{js,css,html,png,svg,woff2}'],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024, // three.js for the 3D city and the pop-up book
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/books\//, /^\/api/, /^\/docs/, /^\/redoc/, /^\/media/, /^\/openapi/],
        // The cache keeps each file's response headers. Bumping the books' revision makes every device fetch
        // them again, so copies saved while the server still sent "X-Frame-Options: DENY" are replaced
        // (that old header kept the pop-up book blank inside the lab). Bump BOOKS_CACHE_REV when book headers change.
        manifestTransforms: [
          async (entries) => ({
            manifest: entries.map((e) =>
              e.url.startsWith('books/') ? { ...e, revision: `${e.revision ?? ''}-${BOOKS_CACHE_REV}` } : e,
            ),
            warnings: [],
          }),
        ],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.startsWith('/media/'),
            handler: 'CacheFirst',
            options: { cacheName: 'palmind-media', expiration: { maxEntries: 200 } },
          },
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
  build: {
    // the 3D city (three.js) is one lazy chunk loaded only when WebGL is used
    chunkSizeWarningLimit: 1000,
  },
  server: {
    port: 5173,
    proxy: {
      '/api': { target: BACKEND, changeOrigin: false },
      '/media': { target: BACKEND, changeOrigin: false },
      '/docs': { target: BACKEND },
      '/openapi.json': { target: BACKEND },
    },
  },
  preview: {
    port: 4173,
    proxy: {
      '/api': { target: BACKEND },
      '/media': { target: BACKEND },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    css: false,
  },
});
