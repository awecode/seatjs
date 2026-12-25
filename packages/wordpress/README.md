# SeatJS for WordPress

Seat maps as a `[seatjs]` shortcode and a block. Licensed under PolyForm Noncommercial 1.0.0; commercial use needs a license from seatjs.com.

## Install

1. Copy `packages/wordpress` into `wp-content/plugins/seatjs`.
2. Activate **SeatJS** under Plugins.

WordPress 6.0 and PHP 7.4 or later. Nothing to build. Scripts load only on pages that show a map.

## Shortcode

A chart from a URL (upload `hall.json` anywhere your site can serve it):

```
[seatjs chart="/wp-content/uploads/hall.json" legend="true" cart="true" max="4"]
```

Short JSON can go inline, with single quotes around the attribute:

```
[seatjs chart="hall_chart" pricing='{"vip":{"price":100}}']
```

A shortcode attribute cannot contain `]`, and every chart contains arrays. Store that JSON in a custom field on the post (here `hall_chart`) and name the field:

```
[seatjs chart="hall_chart" pricing="hall_pricing" status="https://example.com/api/events/42/status"]
```

Field names starting with `_` are ignored. Turn on custom fields in the editor under Options, Preferences.

| Attribute | Value | Default |
|---|---|---|
| `chart` | URL, inline JSON or custom field name. Required. | |
| `pricing` | Inline JSON or custom field name | |
| `status` | URL, inline JSON or custom field name | all available |
| `locale` | `en` or `ne` | English, browser price format |
| `theme` | `auto`, `light` or `dark` | `auto` |
| `height` | Map height, e.g. `520px` or `70vh` | fits the chart |
| `max` | Most seats per booking | no limit |
| `cart`, `legend`, `popover`, `minimap` | `true` or `false` | `false` |
| `controls` | `true` or `false` | `true` |
| `view3d` | `true` or `false`. Needs a `@seatjs/core` build with the 3D view. | `false` |
| `checkout_url` | Where the cart posts the picked seats | |

A URL starts with `http://`, `https://` or `/`. It is fetched by the visitor's browser, so it must be on your site or allow CORS. If a chart or status cannot be loaded, the map shows an error instead of showing every seat as free.

## Block

Add the **SeatJS seat map** block and paste the chart JSON, chart URL or custom field name into it. Pricing, status, checkout URL and display options are in the sidebar. The editor shows a placeholder; preview the page to see the map.

## Checkout

With `cart="true"`, Continue fires `seatjs:submit`. Every selection change fires `seatjs:change`. Both bubble from the map's container.

```js
document.addEventListener('seatjs:submit', (event) => {
  event.preventDefault() // stop the checkout_url POST
  const { seatIds, areas, ticketTypes, total, map } = event.detail
  // Send seatIds to your cart, e.g. a WooCommerce AJAX action.
})
```

If you don't call `preventDefault()` and `checkout_url` is set, the browser posts `seats[]`, `areas[label]` and `ticket_types[id]` to it. No price is sent. Check availability and price the seats on the server; `total` is for display only.

For live availability, call `map.setStatus({ 'A-1': 'booked' })` on the `map` from either event. It is also `element.seatjsMap` on the `.seatjs-wp-map` element.

## Where the library comes from

By default the plugin imports the ES build of `@seatjs/core` from jsDelivr. To pin a version, set this in `wp-config.php`:

```php
define( 'SEATJS_CORE_URL', 'https://cdn.jsdelivr.net/npm/@seatjs/core@1.0.0/dist/index.js' );
```

To self-host, copy the package's `dist/index.umd.js` to `wp-content/plugins/seatjs/assets/seatjs-core.umd.js`. Keep the `.js` extension so browsers receive a JavaScript MIME type.

The `seatjs_core_url` filter overrides the URL (a `.umd.js` URL loads as a script, any other as an ES module), and `seatjs_config` filters each map's settings, for example to add a currency:

```php
add_filter( 'seatjs_config', function ( $config ) {
	$config['options']['currency'] = 'NPR';
	return $config;
} );
```
