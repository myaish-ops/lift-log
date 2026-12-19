import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    preact(),
    // Caches the app so it opens and logs workouts with no signal.
    VitePWA({
      registerType: 'prompt', // src/lib/updates.js decides when a new version takes over
      manifest: false, // public/manifest.webmanifest is used as is
      injectRegister: false,
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest,xlsx}'],
        navigateFallback: '/index.html',
        // Files are never answered with the app page (that made the template download as "true.html").
        navigateFallbackDenylist: [/^\/templates\//, /\.[a-z0-9]{2,5}$/i],
        cleanupOutdatedCaches: true,
        clientsClaim: true, // the first visit works offline straight away
      },
    }),
  ],
  build: {
    target: 'es2020',
    sourcemap: true,
  },
});
