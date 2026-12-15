// @ts-check
import { cpSync } from 'node:fs'
import { defineConfig } from 'astro/config'
import react from '@astrojs/react'

// The collected files are published next to the pages, so the site and the open data share one address.
const publishData = {
  name: 'publish-data',
  hooks: {
    /** @param {{ dir: URL }} opts */
    'astro:build:done': ({ dir }) => {
      const out = new URL('data/', dir)
      for (const f of ['national.csv', 'basins.csv', 'dams.csv', 'daily', 'places']) {
        cpSync(new URL(`data/${f}`, new URL('./', import.meta.url)), new URL(f, out), { recursive: true })
      }
    },
  },
}

export default defineConfig({
  site: 'https://yahia-raki-fullstack.github.io',
  base: '/water-watch',
  trailingSlash: 'always',
  integrations: [react(), publishData],
  // three.js is one lazy chunk of about 150 KB compressed, loaded only when a 3D dam is on screen.
  vite: { build: { chunkSizeWarningLimit: 700 } },
})
