import { defineConfig } from 'vitest/config'

// The tests are written on Boston's clock, like the site, so they give the
// same answers on this Mac and on GitHub's computers (which run on UTC).
// `npm run test:elsewhere` runs the time-zone tests from California.
process.env.TZ ??= 'America/New_York'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.js'],
  },
})
