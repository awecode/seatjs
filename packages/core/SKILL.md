---
name: seatjs
description: Write, edit and check seatjs seat map charts (venue JSON) and embed them with @seatjs/core. Use when building a seating chart or seat picker, turning a floor-plan photo into a chart, converting a grid seat plan, or configuring SeatMap options and booking rules.
---

# seatjs

A chart is small, event-independent JSON. Statuses and prices are passed to the map at run time, and holds, bookings and payments stay in the host app.

## The loop

Do not call a chart done until you have looked at it.

1. **Generate.** Read the schema (`chart_schema`, or `npx @seatjs/cli schema`), then write `chart.json`.
2. **Validate.** `validate_chart` returns `{valid, errors: [{path, message}]}`. Fix every error.
3. **Render.** `render_chart` returns a PNG.
4. **Look.** Compare it with the request or floor-plan photo: section placement, row order, curves, gaps, labels, colours, overlaps.
5. **Fix** and repeat from 2.

Stop when validation is clean, the picture matches, and `chart_stats` agrees with the known capacity.

MCP server (stdio): `npx -y @seatjs/cli mcp`. Tools: `validate_chart`, `render_chart`, `chart_stats`, `chart_schema`, `from_grid`. Chart tools take `chart` (the JSON) or `path` (a `.json` file inside the server's working directory).

Shell equivalent:

```bash
npx @seatjs/cli validate chart.json
npx @seatjs/cli render chart.json -o chart.png   # --status status.json  --width 1600
npx @seatjs/cli stats chart.json
```

## Chart format

Units are px at zoom 1, **y grows downwards**, rotation is degrees clockwise. Unknown keys are errors.

```json
{
  "version": 1,
  "name": "Town Hall",
  "categories": [
    { "key": "vip", "label": "VIP", "color": "#7c3aed" },
    { "key": "std", "label": "Standard" }
  ],
  "focalPoint": { "x": 0, "y": -100 },
  "objects": [
    { "type": "shape", "shape": "stage", "x": 0, "y": -100, "width": 320, "height": 40 },
    {
      "type": "section", "label": "Stalls", "x": 0, "y": 0, "category": "std", "curve": 20,
      "rowLabels": { "skip": ["I", "O"] },
      "rows": [
        { "count": 10, "category": "vip" },
        { "count": 12, "gaps": [6] },
        { "count": 12, "gaps": [6], "seats": { "1": { "accessible": true }, "12": { "hidden": true } } }
      ]
    },
    { "type": "table", "label": "T1", "x": -200, "y": 220, "seats": 6, "category": "vip", "bookAsWhole": true },
    { "type": "booth", "label": "B1", "x": 200, "y": 220, "width": 80, "height": 60, "category": "vip" },
    { "type": "area", "label": "Standing", "x": 0, "y": 230, "width": 200, "height": 80, "capacity": 100, "category": "std" },
    { "type": "text", "text": "Entrance", "x": 0, "y": 310 }
  ]
}
```

Top level: `version` (1), `name`, `categories` (`key`, `label`, `color`), `objects` (required), `focalPoint` (`x`, `y`), `floors` and `zones` (`key`, `label`).

Every object takes `type`, `x`, `y`, `rotation`, `floor`, `zone`. There is no `row` object: rows live in a section.

| `type` | Required | Optional |
|---|---|---|
| `section` | `rows` | `label`, `category`, `seatSpacing` (36), `rowSpacing` (36), `gapSize` (16), `rowGaps`, `curve`, `align` (`center`, `start`), `rowLabels`, `seatLabels`, `rowLabelPosition` (`both`, `start`, `end`, `none`), `outline` |
| `table` | `label`, `seats` | `shape` (`round`, `rect`), `width`, `height`, `category`, `bookAsWhole`, `seatLabels` |
| `booth` | `label` | `id`, `width`, `height`, `category` |
| `area` | `label`, `capacity` | `shape`, `width`, `height`, `points`, `category` |
| `shape` | | `shape` (`rect`, `ellipse`, `polygon`, `stage`), `width`, `height`, `points`, `label`, `fill`, `stroke` |
| `text` | `text` | `size`, `color` |
| `image` | `href`, `width`, `height` | `opacity` |

- **Row:** `count` (required, hidden seats included), `label`, `category`, `curve`, `gaps`, `offset`, `seatLabels`, `seats`.
- **`seats`:** keyed by 1-based position as a string. Each takes `id`, `label`, `category`, `hidden`, `accessible`, `companion`, `restrictedView`.
- **Label scheme** (`rowLabels`, `seatLabels`): `type` (`letters`, `numbers`), `start` (1-based, 1 = "A"), `step` (2 for odd or even), `reverse`, `skip`, `prefix`. Rows default to letters, seats to numbers.
- **`gaps` / `rowGaps`:** a gap before each listed **0-based** seat or row index. Repeat an index to widen it; 0 is ignored.
- **`curve`:** degrees of arc; row ends bend towards the stage.
- `x`/`y` is an object's centre; `points` and `outline` are relative to it.

## Grid venues

For rows × columns plans (Thuprai, seatchart), convert instead of hand-writing: `fromGrid(plan)`, the `from_grid` tool, or `npx @seatjs/cli from-grid plan.json > chart.json`.

```ts
fromGrid({
  rows: 2, columns: 4,
  column_spacers: [2], row_spacers: [1],   // gap before column 2 and before row 1
  seats: [{ index: { row: 0, col: 0 }, label: 'A1', category: 'vip' } /* one per seat */],
});
```

Indexes are 0-based, unlisted cells are empty, and `public: false` or `available: false` hides a seat. Seat IDs are `row-col` from the index (`0-0`), not the label.

## Pitfalls

- **Rows are listed front to back.** The first row is nearest the stage, so the stage goes at smaller `y` than the sections.
- **A section's `x`/`y` is the centre of its front row**, not of the block. Later rows extend downwards (before `rotation`).
- **Section labels must be unique**, across floors too. Seat IDs are `section-row-seat` (`Stalls-A-12`), `table-seat` (`T1-3`) or the booth's label. Hosts store these IDs, so changing labels breaks existing bookings.
- Venues that skip letters need `"rowLabels": { "skip": ["I", "O"] }`.
- `"category": null` on a row or seat opts out of the inherited category. Leaving it out inherits.
- When `categories`, `floors` or `zones` are declared, every reference must match a `key`.
- **Never put prices or booking statuses in the chart.** Pass `pricing` and `status` to `SeatMap`.

## SeatMap

```ts
import { SeatMap } from '@seatjs/core';

const map = new SeatMap(el, {
  chart,
  status: { 'Stalls-A-1': 'booked', Standing: 40 },   // a number = places left in a GA area
  pricing: { vip: { price: 1500 }, std: { ticketTypes: [{ key: 'adult', label: 'Adult', price: 600 }] } },
  maxSelected: 6,
  cart: true,
  legend: true,
  popover: true,
  rules: { orphans: 'warn' },
});
map.on('change', ({ selected, removed }) => {});
map.on('submit', ({ selected, areas, ticketTypes, total }) => {});
map.setStatus({ 'Stalls-A-2': 'held' });   // live updates
map.destroy();
```

- **Statuses:** `available`, `selected`, `heldByMe`, `held`, `booked`, `notForSale`, `hidden`.
- **Options:** `chart`, `status`, `selected`, `pricing` (by category key or seat ID), `maxSelected` (number or `{ total, categories }`), `mode` (`buyer`, `admin`), `rules`, `cart`, `legend`, `popover`, `controls` (on), `tooltip` (on), `minimap`, `floor`, `floors`, `highlight`, `locale`, `currency`, `numerals` (`deva`), `strings`, `colorScheme`, `maxZoom`. Full list: `@seatjs/core/options.schema.json`.
- **Events:** `ready`, `change`, `limit`, `click`, `hover`, `zoom`, `highlight`, `floor`, `issue`, `submit`.
- **Methods:** `select`, `deselect`, `clear`, `selectArea`, `setStatus`, `setFloor`, `zoomTo`, `highlight`, `bestAvailable(n, opts)`, `destroy`.
- Prices are display-only. The server must re-price and re-check availability.

## Rules

`@seatjs/core/rules` is pure and runs in the browser and Node, so the server can apply the same checks.

```ts
import { bestAvailable, orphanSeats, validateSelection } from '@seatjs/core/rules';

bestAvailable(chart, statuses, { number: 2, categories: ['std'] });   // { seats, together } | null
orphanSeats(chart, statuses, selection);                             // lone seats the selection would leave
validateSelection(chart, statuses, selection, { maxSelected: 6, orphans: 'block' });   // Issue[]
```

Validate untrusted chart JSON with `validateChart(chart)` from `@seatjs/core` before rendering it (empty array = valid).
