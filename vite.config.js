import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

export default defineConfig({
  plugins: [basicSsl()],
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    proxy: {
      '/ws': { target: 'ws://127.0.0.1:8765', ws: true }
    }
  },
  preview: {
    host: true,
    port: 4173,
    strictPort: true,
    proxy: {
      '/ws': { target: 'ws://127.0.0.1:8765', ws: true }
    }
  }
});