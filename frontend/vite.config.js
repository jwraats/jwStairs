import { fileURLToPath, URL } from 'node:url'

import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueDevTools from 'vite-plugin-vue-devtools'

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [
    vue(),
    mode === 'devtools' && vueDevTools(),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url))
    },
  },
  server: {
    proxy: {
      '/api/led-layout': {
        target: 'http://localhost:5001',
      },
      '/scenes': {
        target: 'http://localhost:5001',
        bypass(req) {
          if (req.headers.accept?.includes('text/html')) {
            return req.url
          }
        }
      },
      '/shows': {
        target: 'http://localhost:5001',
      },
      '/animation': {
        target: 'http://localhost:5001',
      }
    }
  },
  build: {
    outDir: 'dist',
    assetsDir: 'assets'
  }
}))
