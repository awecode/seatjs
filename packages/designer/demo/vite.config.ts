import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { shared } from '../vite.config';

// Dev playground for the designer: `pnpm --filter @seatjs/designer dev` (port 5185).
export default defineConfig({
  ...shared,
  root: fileURLToPath(new URL('.', import.meta.url)),
  server: { port: 5185 },
});
