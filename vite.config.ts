import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: [
        {find: '@', replacement: path.resolve(import.meta.dirname, '.')},
        // Preact compat keeps the React API while removing the ~210 KB react-dom
        // runtime. This matters because Iranian mobile networks routinely cut
        // responses above roughly 60 KB.
        {find: /^react\/jsx-runtime$/, replacement: 'preact/jsx-runtime'},
        {find: /^react\/jsx-dev-runtime$/, replacement: 'preact/jsx-dev-runtime'},
        {find: /^react-dom\/client$/, replacement: 'preact/compat/client'},
        {find: /^react-dom$/, replacement: 'preact/compat'},
        {find: /^react$/, replacement: 'preact/compat'},
      ],
    },
    build: {
      chunkSizeWarningLimit: 60,
      rollupOptions: {
        output: {
          manualChunks(id: string) {
            if (!id.includes('node_modules')) return undefined;
            if (id.includes('hls.js')) return 'hls';
            if (id.includes('lucide-react')) return 'icons';
            if (id.includes('preact')) return 'preact';
            return 'vendor';
          },
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
