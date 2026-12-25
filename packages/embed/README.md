# @seatjs/embed

Drop-in `<seatjs-map>` Web Component and cross-origin `<iframe>` `postMessage` bridge for embedding [seatjs](https://seatjs.com) seat maps on static HTML sites, theatre websites (Shilpee Theatre, Sarwanam Theatre), WordPress templates, and external checkout hosts.

Zero runtime dependencies beyond `@seatjs/core`.

```bash
npm install @seatjs/embed @seatjs/core
```

Or load the self-contained UMD bundle (includes `@seatjs/core`, all optional UI chunks, and the Nepali `ne` locale) from a CDN with no build step:

```html
<script src="https://cdn.jsdelivr.net/npm/@seatjs/embed/dist/index.umd.js"></script>
```

## Single-tag `<seatjs-map>` embed

```html
<seatjs-map
  chart-url="/venues/gothale-hall.json"
  status-url="https://thuprai.com/api/shows/42/seats"
  poll-interval="15000"
  pricing='{"vip":{"price":500},"regular":{"price":300}}'
  locale="ne"
  max-selected="6"
  legend
  cart
  checkout-url="https://thuprai.com/tickets/checkout?show=42"
></seatjs-map>
```

For fully self-contained HTML pages without an external chart request, inline the chart JSON in a `<script type="application/json" slot="chart">` child:

```html
<seatjs-map
  pricing='{"general":{"price":300}}'
  max-selected="4"
  cart
  checkout-url="https://thuprai.com/tickets/checkout?show=99"
>
  <script type="application/json" slot="chart">
    {
      "categories": [{ "key": "general", "label": "General" }],
      "objects": [
        { "type": "shape", "shape": "stage", "label": "STAGE", "y": -70, "width": 260, "height": 36 },
        { "type": "section", "rows": [{ "count": 10, "category": "general" }, { "count": 12, "category": "general" }] }
      ]
    }
  </script>
</seatjs-map>
```

### Attributes

| Attribute | Values | Description |
| --- | --- | --- |
| `chart-url` | URL | JSON venue chart URL (optional when `<script type="application/json" slot="chart">` is provided). |
| `status-url` | URL | Initial and live seat status JSON (`{ "A-1": "booked" }`). |
| `poll-interval` | ms (e.g. `15000`) | Polls `status-url` on an interval; drops taken seats with a toast. |
| `pricing` | JSON object | Category or seat prices, e.g. `'{"vip":{"price":500}}'`. |
| `locale` | `en` \| `ne` \| BCP-47 | `ne` loads Nepali strings and defaults `numerals` to Devanagari (`deva`). |
| `theme` | `auto` \| `light` \| `dark` | Force light/dark scheme or follow page `color-scheme` (`auto`). |
| `max-selected` | number or JSON | Overall limit (`"6"`) or per-category JSON (`'{"total":6,"categories":{"vip":2}}'`). |
| `cart` | boolean or JSON | Selection summary bar / side panel with Continue button. |
| `legend` | boolean | Category filter chips and status key. |
| `popover` | boolean | Seat detail card / ticket-type picker. |
| `controls` | boolean | Zoom and fullscreen controls (default `true`). |
| `minimap` | boolean | Overview minimap while zoomed in. |
| `checkout-url` | `http(s)` URL | Redirects with `?seats=A-1,A-2` (or posts a form when `checkout-method="post"`) on submit. |
| `checkout-method` | `get` \| `post` | Checkout submission mode (default `get`). |
| `parent-origin` | `http(s)` origin | Automatically activates the iframe `postMessage` bridge to that parent origin. |

### Custom events

- `seatjs:ready` — `{ map }` once the map and enabled UI chunks finish mounting.
- `seatjs:change` — `{ selected, seatIds, areas, removed, reason }` whenever selection changes.
- `seatjs:submit` (cancelable) — `{ selected, seatIds, areas, ticketTypes, total }`. Call `event.preventDefault()` to handle checkout in your own script instead of navigating to `checkout-url`.
- `seatjs:error` — `{ error, phase }` on network, JSON or checkout errors.

## Cross-origin iframe bridge

When the seat map runs inside an `<iframe>` hosted by a ticketing backend (for example `https://tickets.thuprai.com`) embedded on a theatre site (`https://shilpeetheatre.com` or `https://sarwanam.org.np`):

**Inside the iframe (`createIframeBridge`):**

```js
import { SeatMap } from '@seatjs/core'
import { createIframeBridge } from '@seatjs/embed'

const map = new SeatMap(document.getElementById('map'), { chart, status, pricing, cart: true })

createIframeBridge(map, {
  targetOrigin: 'https://shilpeetheatre.com',
  // Optional: allow multiple theatre partner domains to send commands
  allowedOrigins: ['https://shilpeetheatre.com', 'https://sarwanam.org.np'],
})
```

**On the theatre parent page (`SeatJsIframeClient`):**

```html
<iframe
  id="seat-frame"
  src="https://tickets.thuprai.com/embed/show-42"
  style="width: 100%; border: 0; display: block;"
></iframe>

<script type="module">
  import { SeatJsIframeClient } from 'https://cdn.jsdelivr.net/npm/@seatjs/embed/+esm'

  const client = new SeatJsIframeClient(document.getElementById('seat-frame'), {
    targetOrigin: 'https://tickets.thuprai.com',
  })

  // Height syncs automatically via ResizeObserver — no double scrollbars.
  client.on('submit', ({ seatIds, total }) => {
    window.location.href = `https://thuprai.com/checkout?show=42&seats=${seatIds.join(',')}`
  })
</script>
```

## License

[PolyForm Noncommercial 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0/). Commercial use: one-time license at [seatjs.com/license](https://seatjs.com/license).
