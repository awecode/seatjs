# @seatjs/core

Framework-agnostic seat map for the web: a compact chart format, an accessible SVG renderer, its own pan/zoom, selection and live statuses. Zero dependencies.

> Docs: [seatjs.com](https://seatjs.com)

```bash
npm install @seatjs/core
```

The package also ships a **UMD** build at `dist/index.umd.js` (global `SeatJS`). The ESM build code-splits optional UI (such as the zoom controls), so `controls: false` never downloads it. Importing only `fromGrid` or `validateChart` leaves the renderer out of your bundle.

```js
import { SeatMap, fromGrid } from '@seatjs/core'

const map = new SeatMap(el, {
  chart: fromGrid(plan),                 // or a chart: { categories, objects: [section, table, shape, ...] }
  status: { '0-4': 'booked' },           // available | selected | heldByMe | held | booked | notForSale | hidden
  pricing: { vip: { price: 2500 } },     // display only, by category key or seat ID
  maxSelected: { total: 10, categories: { vip: 4 } },
})

map.on('change', ({ selected }) => {})   // also: ready, limit, click, hover, zoom
map.setStatus({ '0-5': 'held' })         // live updates; picked seats others took drop out
map.highlight('vip')                     // dim other categories
map.zoomTo('North')                      // a seat ID, section or table
```

| Subpath | Contents |
| --- | --- |
| `@seatjs/core/locales/ne` | Nepali `strings`. Pair it with `numerals: 'deva'`. |
| `@seatjs/core/rules` | `bestAvailable`, `orphanSeats`, `validateSelection` |
| `@seatjs/core/chart.schema.json` | JSON Schema for charts |
| `@seatjs/core/options.schema.json` | JSON Schema for `SeatMap` options |

To theme the map, set `--seatjs-*` CSS variables (`--seatjs-bg`, `--seatjs-seat`, `--seatjs-taken`, `--seatjs-focus`, `--seatjs-dim`, `--seatjs-max-height`, and others), target the `data-status` / `data-category` / `data-accessible` hooks on `.seatjs-seat`, or pass `colorScheme: 'light' | 'dark'`.

## License

[PolyForm Noncommercial 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0/). Commercial use: $10 one-time (covers Core, Designer, and CLI) at [seatjs.com/license](https://seatjs.com/license).
