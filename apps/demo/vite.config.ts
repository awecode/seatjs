import { defineConfig } from 'vite';

const root = (p: string) => new URL(p, import.meta.url).pathname;

// Alias the package to its source so the demo hot-reloads on edits (no build step).
// 5176: worktree dev servers keep clear of 3000/8000 and their +100 pairs.
export default defineConfig({
  server: { port: 5176, strictPort: true },
  build: {
    rollupOptions: {
      input: {
        main: root('./index.html'),
        stadium: root('./stadium.html'),
      },
    },
  },
  resolve: {
    alias: {
      // Subpaths first: a bare '@seatjs/core' rule would otherwise match their prefix.
      '@seatjs/core/locales/ne': root('../../packages/core/src/locales/ne.ts'),
      '@seatjs/core': root('../../packages/core/src/index.ts'),
    },
  },
});
