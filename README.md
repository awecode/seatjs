# seatjs

Seat maps for the web. Describe a venue in compact JSON, then render it as an accessible SVG map with pan/zoom, selection, live statuses and prices. Holds, bookings and payments stay in your app.

> Docs: [seatjs.com](https://seatjs.com)

## Packages

| Package | What it is |
| --- | --- |
| [`@seatjs/core`](packages/core) | Chart format, renderer, pan/zoom, selection, statuses and a11y. Zero dependencies. |
| [`@seatjs/designer`](packages/designer) | Venue designer that reads and writes the chart JSON. |
| [`@seatjs/cli`](packages/cli) | `seatjs` command and MCP server: validate, render to SVG/PNG, stats, schema. `npx @seatjs/cli --help` |

## Quick start

```bash
npm install @seatjs/core
```

```js
import { SeatMap } from '@seatjs/core'

const map = new SeatMap(document.getElementById('map'), {
  chart: {
    categories: [{ key: 'gold', label: 'Gold' }],
    objects: [
      { type: 'shape', shape: 'stage', y: -70, width: 300, height: 30 },
      { type: 'section', label: 'Stalls', category: 'gold', curve: 20, rows: [{ count: 10 }, { count: 12 }] },
    ],
  },
  pricing: { gold: { price: 1500 } },
  status: { 'Stalls-A-5': 'booked' },
  maxSelected: 6,
})

map.on('change', ({ selected }) => console.log(selected.map((s) => s.id)))
map.on('limit', ({ max }) => alert(`Up to ${max} seats`))
```

Already have a grid plan (`rows`, `columns`, spacers, `seats[{ index, label }]`)? Use `fromGrid(plan)` to get a chart.

`validateChart(chart)` returns path-precise errors. JSON Schemas ship at `@seatjs/core/chart.schema.json` and `@seatjs/core/options.schema.json`.

## License

[PolyForm Noncommercial 1.0.0](LICENSE). Commercial use: $10 one-time (covers Core, Designer, and CLI) at [seatjs.com/license](https://seatjs.com/license).
