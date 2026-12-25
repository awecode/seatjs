import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

/**
 * Two passes like core and designer: `vite build` writes ESM (with `@seatjs/core` external),
 * and `UMD=1 vite build` writes a single self-contained script (`SeatJSEmbed`) with core,
 * optional UI chunks, and the Nepali locale inlined for single-tag theatre embeds.
 */
const umd = process.env.UMD === '1';

export const shared = {
  resolve: {
    alias: [
      { find: /^@seatjs\/core\/locales\/ne$/, replacement: fileURLToPath(new URL('../core/src/locales/ne.ts', import.meta.url)) },
      { find: /^@seatjs\/core$/, replacement: fileURLToPath(new URL('../core/src/index.ts', import.meta.url)) },
    ],
  },
};

export default defineConfig({
  ...shared,
  build: {
    emptyOutDir: !umd,
    lib: umd
      ? { entry: 'src/index.ts', name: 'SeatJSEmbed', formats: ['umd'], fileName: () => 'index.umd.cjs' }
      : { entry: 'src/index.ts', formats: ['es'], fileName: () => 'index.js' },
    rolldownOptions: { external: umd ? [] : ['@seatjs/core', '@seatjs/core/locales/ne'] },
    sourcemap: true,
  },
});
