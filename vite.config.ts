/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'icon-192.png', 'icon-512.png'],
      manifest: false,
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,svg,png,woff2}'],
        globIgnores: ['og.png'],
      },
    }),
  ],
  test: {
    globals: false,
    environment: 'node',
    // The app ships mammoth's browser build, which reads ArrayBuffers; the Node build does not.
    alias: { mammoth: 'mammoth/mammoth.browser.js' },
    include: ['src/**/*.test.{ts,tsx}'],
  },
})
