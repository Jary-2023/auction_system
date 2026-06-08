/// <reference types="vitest/config" />
import path from 'node:path';
import { defineConfig, mergeConfig } from 'vitest/config';
import viteReact from '@vitejs/plugin-react';
import { defineConfig as defineViteConfig } from 'vite';

const viteConfig = defineViteConfig({
  plugins: [viteReact()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:3001',
      '/uploads': 'http://localhost:3001',
      '/socket.io': {
        target: 'http://localhost:3001',
        ws: true,
      },
    },
  },
});

export default mergeConfig(viteConfig, defineConfig({
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/test/setup.ts',
  },
}));
