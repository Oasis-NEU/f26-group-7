import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    // The map library (MapLibre) is about 1.1 MB on its own, over Vite's
    // usual 500 kB warning. It already loads only when a map is on screen
    // (LazyEventMap), so the warning would only be noise. Everything else
    // stays well under 500 kB; a chunk over this limit is worth a look.
    chunkSizeWarningLimit: 1200,
  },
})
