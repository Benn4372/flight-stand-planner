import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Relative base so the build works on GitHub Pages under /<repo>/.
export default defineConfig({
  base: './',
  plugins: [react()],
  // Keep flags as separate files so only the ones on screen are downloaded.
  build: { assetsInlineLimit: (file) => (file.endsWith('.svg') ? false : undefined) },
})
