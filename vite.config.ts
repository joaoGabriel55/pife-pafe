import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  server: { proxy: { '/api/ws': { target: 'ws://localhost:3001', ws: true } } },
  build: { chunkSizeWarningLimit: 1500 },
})
