import { defineConfig } from 'vite';

/**
 * Built in two passes because Vite rejects multiple entries alongside UMD.
 *
 * ESM ships the `locales/ne` and `rules` entries as their own files and code-splits the optional UI chunks
 * (`src/ui/*`), so a page that never turns them on never downloads them. UMD is one
 * self-contained script, so it inlines those chunks and also exposes `rules` and `ne` (src/umd.ts).
 *
 * `vite build` runs the ESM pass; `UMD=1 vite build` the UMD one. See package.json's build script.
 */
const umd = process.env.UMD === '1';

export default defineConfig({
  build: {
    // The UMD pass must not wipe the ESM output written moments earlier.
    emptyOutDir: !umd,
    lib: umd
      ? {
          entry: 'src/umd.ts',
          name: 'SeatJS',
          formats: ['umd'],
          // `.cjs`: the package is `"type": "module"`, so Node would load a `.js` UMD as ESM and `require` would get `{}`.
          fileName: () => 'index.umd.cjs',
        }
      : {
          entry: { index: 'src/index.ts', 'locales/ne': 'src/locales/ne.ts', 'rules/index': 'src/rules/index.ts' },
          formats: ['es'],
          fileName: (_format, name) => `${name}.js`,
        },
    sourcemap: true,
  },
});
