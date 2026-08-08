import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // Served from a subfolder of the repo; relative base keeps a static build portable.
  base: './',
})
