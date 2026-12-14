import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

/**
 * Two passes like core: `vite build` writes ESM, `UMD=1 vite build` the self-contained UMD script.
 * Preact is always bundled (no peer dependency). ESM leaves `@seatjs/core` external so a page using
 * both packages loads core once; UMD inlines it. Vitest reads this file too.
 */
const umd = process.env.UMD === '1';

export const shared = {
  oxc: { jsx: { runtime: 'automatic' as const, importSource: 'preact' } },
  // Core's source, so dev, tests and the UMD bundle work without building core first.
  resolve: { alias: { '@seatjs/core': fileURLToPath(new URL('../core/src/index.ts', import.meta.url)) } },
};

export default defineConfig({
  ...shared,
  build: {
    emptyOutDir: !umd,
    lib: umd
      ? // `.cjs`: the package is `"type": "module"`, so a `.js` UMD would load as ESM under `require`.
        { entry: 'src/index.ts', name: 'SeatJSDesigner', formats: ['umd'], fileName: () => 'index.umd.cjs' }
      : { entry: 'src/index.ts', formats: ['es'], fileName: () => 'index.js' },
    rolldownOptions: { external: umd ? [] : ['@seatjs/core'] },
    sourcemap: true,
  },
});
