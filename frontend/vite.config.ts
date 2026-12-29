import { defineConfig } from 'vite';

const backend = 'http://127.0.0.1:8000';

export default defineConfig({
  esbuild: { jsx: 'automatic' },
  server: { proxy: { '/api': backend, '/docs': backend, '/openapi.json': backend } },
});
