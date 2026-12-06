import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: {
    port: 5178,
    strictPort: false,
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/planck')) {
            return 'vendor-planck';
          }
          if (id.includes('src/game/catalog') || id.includes('src/game/svgAssets')) {
            return 'game-assets';
          }
        },
      },
    },
  },
});
