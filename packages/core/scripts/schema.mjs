// Generate chart.schema.json and options.schema.json from the TypeScript types, so the schemas
// (and validateChart, which reads chart.schema.json) never drift from them.
// `node scripts/schema.mjs` writes both; `--check` exits 1 if either is stale (used by the tests).
import { readFileSync, writeFileSync } from 'node:fs';
import { createGenerator } from 'ts-json-schema-generator';

const root = new URL('..', import.meta.url).pathname;
const targets = [
  { file: 'chart.schema.json', path: 'src/chart.ts', type: 'Chart', description: 'A seatjs venue chart.' },
  {
    file: 'options.schema.json',
    path: 'src/seatmap.ts',
    type: 'SeatMapOptions',
    description: 'Constructor options for new SeatMap(el, options). Function-valued options (strings entries) are omitted.',
  },
];

export function generate() {
  return targets.map(({ file, path, type, description }) => {
    const schema = createGenerator({
      path: root + path,
      tsconfig: root + 'tsconfig.json',
      type,
      functions: 'hide',
      skipTypeCheck: true,
    }).createSchema(type);
    const { $ref, definitions, ...rest } = schema;
    // Inline the top type so the file reads as "the chart" rather than a pointer to it.
    // Seat overrides are keyed by 1-based position; TS index signatures cannot say so.
    if (definitions.Row) definitions.Row.properties.seats.propertyNames = { pattern: '^[1-9][0-9]*$' };
    const top = definitions[type];
    delete definitions[type];
    const out = { ...rest, $id: `https://seatjs.com/${file}`, title: type, ...top, description, definitions };
    return { file, json: JSON.stringify(out, null, 2) + '\n' };
  });
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const check = process.argv.includes('--check');
  let stale = false;
  for (const { file, json } of generate()) {
    if (!check) writeFileSync(root + file, json);
    else if (readFileSync(root + file, 'utf8') !== json) (stale = true), console.error(`${file} is stale: run pnpm schema`);
  }
  process.exit(stale ? 1 : 0);
}
