import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { viteSingleFile } from 'vite-plugin-singlefile'

// `preview` mode makes one self-contained HTML file to share for review. The normal build is the installable app.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: mode === 'preview' ? [react(), viteSingleFile()] : [react(), VitePWA({
    registerType: 'autoUpdate',
    includeAssets: ['icon.svg'],
    workbox: { globPatterns: ['**/*.{js,css,html,svg,png,woff2}'] },
    manifest: {
      name: 'Meso training log', short_name: 'Meso', description: 'Plan mesocycles and log workouts, offline and by voice.',
      display: 'standalone', orientation: 'portrait', start_url: './', background_color: '#17181a', theme_color: '#17181a',
      icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }],
    },
  })],
  build: { outDir: mode === 'preview' ? 'dist-preview' : 'dist' },
  test: { include: ['tests/**/*.test.ts'] },
}))
