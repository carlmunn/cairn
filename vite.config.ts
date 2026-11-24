import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vitest/config'
import { crx } from '@crxjs/vite-plugin'
import manifest from './manifest.config.ts'

export default defineConfig({
  plugins: [crx({ manifest })],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    port: 5176,
    strictPort: true,
    hmr: { port: 5176 },
  },
  test: {
    include: ['test/**/*.test.ts'],
  },
})
