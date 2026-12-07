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
          if (id.includes('src/game/worldArt')) {
            return 'world-art';
          }
          if (id.includes('src/game/simulation')) {
            return 'flight-sim';
          }
          if (id.includes('src/ui/flightView')) {
            return 'flight-ui';
          }
          if (id.includes('src/ui/builderView') || id.includes('src/ui/flightplanView')) {
            return 'builder-ui';
          }
        },
      },
    },
  },
});
