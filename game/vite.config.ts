import { defineConfig } from 'vite';

export default defineConfig({
  // relative paths, so the same build works on any preview URL
  base: './',
  build: {
    target: 'es2022',
    // the game, and the home page's window on the town: one build, so the window is always the released game (src/window.ts)
    rollupOptions: { input: ['index.html', 'window.html'] },
    // Phaser alone is about 1.2 MB minified; it and the scenes are one cacheable file (game.ts), fetched after the title
    chunkSizeWarningLimit: 1700,
  },
  server: { host: true },
});
