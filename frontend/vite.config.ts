import react from '@vitejs/plugin-react'
import path from 'node:path'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'AgriTrack — Gestion d’élevage',
        short_name: 'AgriTrack',
        description: 'Pilotage d’élevage multi-fermes et multi-espèces.',
        lang: 'fr',
        theme_color: '#0f2a1c',
        background_color: '#f6f6f2',
        display: 'standalone',
        start_url: '/',
        icons: [{ src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }],
      },
      workbox: {
        navigateFallbackDenylist: [/^\/api/, /^\/admin/],
        runtimeCaching: [
          {
            urlPattern: ({ url, request }) => url.pathname.startsWith('/api/') && request.method === 'GET',
            handler: 'NetworkFirst',
            options: { cacheName: 'api', networkTimeoutSeconds: 6, expiration: { maxEntries: 300, maxAgeSeconds: 86400 * 3 } },
          },
        ],
      },
    }),
  ],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  server: {
    port: 5173,
    proxy: { '/api': { target: process.env.VITE_PROXY_TARGET ?? 'http://127.0.0.1:8000', changeOrigin: true } },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return
          if (/recharts|d3-|victory/.test(id)) return 'charts'
          if (/react-hook-form|zod|@hookform/.test(id)) return 'forms'
          if (/react-dom|react-router|scheduler|[\\/]react[\\/]/.test(id)) return 'react'
          if (/@radix-ui|vaul|cmdk|motion|framer/.test(id)) return 'ui'
        },
      },
    },
  },
})
