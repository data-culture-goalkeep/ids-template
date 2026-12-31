import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    // Keeps the app's own files on the phone so it opens with no connection (needed for offline mode).
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      manifest: {
        name: 'Goalkeep IDS', short_name: 'IDS', start_url: '/', display: 'standalone',
        background_color: '#f6f5f0', theme_color: '#2f4993',
        icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
      workbox: {
        navigateFallback: '/index.html',
        globPatterns: ['**/*.{js,css,html,svg}'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        // The SQLite engine (several MB) is cached the first time it loads, not up front.
        runtimeCaching: [{ urlPattern: ({ url }) => url.pathname.endsWith('.wasm'), handler: 'CacheFirst',
          options: { cacheName: 'sqlite-wasm', expiration: { maxEntries: 8 } } }],
      },
    }),
  ],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // PowerSync ships web workers and WASM: don't pre-bundle it, and build workers as ES modules.
  optimizeDeps: { exclude: ['@powersync/web'] },
  worker: { format: 'es' },
})
