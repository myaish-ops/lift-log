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
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'],
        navigateFallback: '/index.html',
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
