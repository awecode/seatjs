import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Test against core's source so `pnpm test` doesn't need a core build first.
export default defineConfig({
  resolve: { alias: [{ find: /^@seatjs\/core$/, replacement: fileURLToPath(new URL('../core/src/index.ts', import.meta.url)) }] },
});
