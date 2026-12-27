import { fileURLToPath, URL } from 'node:url'

import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueDevTools from 'vite-plugin-vue-devtools'

// `npm run dev` forwards the paths the cloud ingress routes to other services
// to a real Humi Cloud, so the UI and the APIs share an origin like they do
// once deployed. Keep in sync with the ingress in huemie-gitops-base
// (cloud/base/ingress). Set CLOUD_URL to use another Humi Cloud.
const cloudUrl = process.env.CLOUD_URL || 'https://cloud.humi.kaese.space'
const cloudPaths = ['/cloud-user-registry', '/appliance-registry', '/subscription-service', '/docs']

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    vue(),
    vueDevTools(),
  ],
  server: {
    // Not Vite's default 5173, so huemie-ui can run at the same time.
    port: 5174,
    strictPort: true,
    proxy: Object.fromEntries(cloudPaths.map(path => [path, { target: cloudUrl, changeOrigin: true }])),
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url))
    },
  },
})
