import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    // Tailwind agora é compilado no build (antes vinha do CDN em runtime).
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico', 'icon-192.png', 'icon-512.png', 'sw-notifications.js'],
      manifest: {
        name: 'Meu Treino',
        short_name: 'Treino',
        description: 'App pessoal de treino — offline e sem delay',
        theme_color: '#0e0d0c',
        background_color: '#0e0d0c',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        scope: '/',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,webp,svg,woff2}'],
        cleanupOutdatedCaches: true,
        importScripts: ['/sw-notifications.js'],
        clientsClaim: true,
        skipWaiting: true,
        // 👇 não deixa o workbox controlar o sw-notifications.js
        navigateFallbackDenylist: [/^\/sw-notifications\.js$/],
      },
      devOptions: {
        enabled: false,
      },
    }),
  ],
});
