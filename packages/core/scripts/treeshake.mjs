// Bundle a consumer that imports only the chart helpers from dist/index.js and fail if the
// renderer came along: `sideEffects: false` plus separate modules must keep them apart.
import { gzipSync } from 'node:zlib';
import { build } from 'vite';

const root = new URL('..', import.meta.url).pathname;
const cases = [
  { code: `import { fromGrid } from '${root}dist/index.js'; console.log(fromGrid);`, forbid: ['seatjs-viewport', 'validateChart', 'definitions'] },
  { code: `import { validateChart } from '${root}dist/index.js'; console.log(validateChart);`, forbid: ['seatjs-viewport', 'pointerdown'] },
  // The renderer must not carry the validator's schema; its optional UI chunks and the rules it
  // loads for `rules` / `bestAvailable` stay separate chunks.
  {
    code: `import { SeatMap } from '${root}dist/index.js'; console.log(SeatMap);`,
    forbid: ['definitions', 'seatjs-controls{', 'seatjs-legend{', 'seatjs-popover{', 'seatjs-cart{', 'seatjs-minimap{', 'seatjs-floors{', 'seatjs-admin{', 'seatjs-view3d{', 'together:'],
    chunks: 10,
  },
];

let failed = false;
for (const { code, forbid, chunks = 1 } of cases) {
  const out = await build({
    logLevel: 'silent',
    configFile: false,
    plugins: [{ name: 'entry', resolveId: (id) => (id === 'entry' ? id : null), load: (id) => (id === 'entry' ? code : null) }],
    build: { write: false, minify: true, rollupOptions: { input: 'entry' } },
  });
  const output = (Array.isArray(out) ? out[0] : out).output.filter((c) => c.type === 'chunk');
  const js = output[0].code; // the entry chunk; lazy chunks follow it
  const leaked = forbid.filter((s) => js.includes(s));
  if (output.length !== chunks) leaked.push(`${output.length} chunks, expected ${chunks}`);
  const name = code.match(/\{ (\w+) \}/)[1];
  console.log(`${name} only: ${(js.length / 1024).toFixed(1)} kB min, ${(gzipSync(js).length / 1024).toFixed(1)} kB gzip${leaked.length ? `, LEAKED ${leaked.join(', ')}` : ''}`);
  failed ||= leaked.length > 0;
}
process.exit(failed ? 1 : 0);
