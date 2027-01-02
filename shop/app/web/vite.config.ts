import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sharedDir = path.resolve(__dirname, '../../../shared');

export default defineConfig({
  plugins: [react()],
  envPrefix: ['API_', 'R2_', 'SSO_', 'FLASHCARD_'],
  resolve: {
    alias: {
      '@shared': sharedDir,
    },
    dedupe: ['react', 'react-dom'],
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return;
          if (id.includes('pdfjs-dist')) return 'vendor-pdf';
          if (id.includes('@tiptap') || id.includes('prosemirror')) return 'vendor-tiptap';
          if (
            id.includes('react-markdown') ||
            id.includes('remark-') ||
            id.includes('unified') ||
            id.includes('dompurify')
          ) {
            return 'vendor-markdown';
          }
          if (
            id.includes('react-router') ||
            id.includes('/react-dom/') ||
            id.includes('\\react-dom\\') ||
            id.includes('/react/') ||
            id.includes('\\react\\')
          ) {
            return 'vendor-react';
          }
        },
      },
    },
  },
  server: {
    port: 5173,
    fs: {
      allow: [path.resolve(__dirname, '../../..')],
    },
    ...(process.env.API_PROXY_TARGET
      ? {
          proxy: {
            '/api': {
              target: process.env.API_PROXY_TARGET,
              changeOrigin: true,
            },
          },
        }
      : {}),
  },
});
