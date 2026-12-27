// Builds the clickable preview with simulated data: npx vite build -c vite.preview.config.js
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
const a = (n) => JSON.stringify('0x' + String(n).repeat(40))
export default defineConfig({
  root: 'preview', base: './', publicDir: '../public', envDir: false, plugins: [react()],
  define: { 'import.meta.env.VITE_LAUNCHPAD': a(1), 'import.meta.env.VITE_HOOK': a(2), 'import.meta.env.VITE_FLYWHEEL': a(3), 'import.meta.env.VITE_INDEXER_URL': '"sim://x"', 'import.meta.env.VITE_CHAIN_ID': '"196"' },
  build: { outDir: '../dist-preview', emptyOutDir: true, assetsInlineLimit: 1e6, chunkSizeWarningLimit: 2000, rolldownOptions: { output: { codeSplitting: false } } },
})
