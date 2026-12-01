import { fileURLToPath, URL } from 'node:url';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';

// The app is served under /v2 and builds into public/v2, next to the untouched production client.
// '@legacy' points at the production client modules (api, sync, dates, week...), so the logic exists once.
export default defineConfig({
  base: '/v2/',
  plugins: [vue()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@legacy': fileURLToPath(new URL('../public/js', import.meta.url)),
    },
  },
  server: { proxy: { '/api': 'http://localhost:3000' } },
  build: { outDir: '../public/v2', emptyOutDir: true, target: 'es2022' },
  test: { environment: 'happy-dom', include: ['tests/**/*.spec.js'], setupFiles: ['tests/setup.js'] },
});
