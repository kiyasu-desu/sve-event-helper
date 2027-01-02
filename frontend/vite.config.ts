import { defineConfig } from 'vitest/config';
import vue from '@vitejs/plugin-vue';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig({
  base: './',
  plugins: [vue(), viteSingleFile()],
  build: {
    outDir: '../app/client/ui',
    emptyOutDir: false,
    assetsInlineLimit: 100000000,
    cssCodeSplit: false,
    sourcemap: false,
    rollupOptions: {
      input: 'index.html',
    },
  },
  test: {
    environment: 'happy-dom',
    globals: true,
    restoreMocks: true,
  },
});
