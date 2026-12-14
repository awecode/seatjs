<script setup lang="ts">
useSeoMeta({
  title: 'seatjs · Seat map library for the web',
  description: 'Interactive seat maps for theatres, stadiums, cabarets and GA venues. A JavaScript library, not a SaaS: your server keeps holds, bookings and payments. One-time licence.',
})

const features = [
  ['Compact chart format', 'Rows are generated from counts, curves and label schemes. A 2,000-seat theatre fits in a few dozen lines of JSON.', '/docs/chart-format'],
  ['Phone-first', 'Pinch and wheel zoom, tap-to-zoom when seats are too small to hit, row labels pinned while you pan.', '/docs/accessibility#touch'],
  ['Selection and pricing', 'Categories, ticket types, per-seat prices, max seats overall and per category, live status updates.', '/docs/pricing-and-ticket-types'],
  ['Best available and orphans', 'Pure rule functions for browser and Node. Block or warn on single-seat gaps, add your own validate hook.', '/docs/rules'],
  ['Your cart, your checkout', 'The map reports the selection; your server holds seats and takes payment. A built-in cart panel is on the way.', '/docs/cart'],
  ['Built for big venues', 'One SVG and one delegated listener. Level of detail and culling for ~100k seats are planned.', '/docs/performance-and-scale'],
  ['Accessible by default', 'Arrow-key navigation, screen-reader labels, focus rings, reduced motion, colour-blind-safe palette.', '/docs/accessibility'],
  ['i18n and RTL', 'One strings object, en and ne locales, Intl prices, Devanagari numerals, RTL-ready controls.', '/docs/i18n'],
  ['Theming', 'Light and dark via CSS light-dark(), CSS variables for every colour, data-* hooks on every seat.', '/docs/theming'],
  ['Venue designer', 'Draw rows, sections, tables, booths and GA areas. Reads and writes the same JSON. White-label.', '/docs/designer'],
  ['Built for agents', 'JSON Schemas, validateChart with exact paths, a CLI and MCP server that renders PNGs, llms.txt.', '/docs/ai-agents'],
  ['Small and tree-shakable', 'Zero-dependency core. Optional UI loads as lazy chunks only when you turn it on.', '/docs/bundle-size'],
]

const compare = [
  ['What it is', 'JavaScript library you host', 'Hosted SaaS'],
  ['Holds, bookings, payments', 'Your server', 'Their servers'],
  ['Price', 'One-time, per site or product', 'Recurring, usage-based'],
  ['Works offline / on-prem', 'Yes', 'No'],
  ['Runtime licence check or badge', 'None', 'Account and keys'],
  ['Chart data', 'Plain JSON in your database', 'Stored in their workspace'],
  ['Designer', 'Embeddable, white-label ($10)', 'Included in plan'],
]

const install = 'pnpm add @seatjs/core'
</script>

<template>
  <section class="hero wrap">
    <div>
      <h1>Seat maps for the web.</h1>
      <p class="lead">
        seatjs is a JavaScript library for picking seats: theatres, stadiums, cabaret tables and standing areas.
        It renders a compact JSON chart, handles selection, pricing and accessibility, and leaves holds, bookings and payments to your server.
      </p>
      <div class="actions">
        <NuxtLink to="/docs/getting-started" class="btn primary">Get started</NuxtLink>
        <NuxtLink to="/integrations" class="btn">Integrations</NuxtLink>
        <NuxtLink to="/license" class="btn hide-phone">License</NuxtLink>
      </div>
      <pre class="install"><code>{{ install }}</code></pre>
    </div>
    <HeroMap class="map" />
  </section>

  <section class="wrap">
    <h2>What you get</h2>
    <div class="grid">
      <NuxtLink v-for="[title, body, to] in features" :key="title" :to="to" class="card">
        <h3>{{ title }}</h3>
        <p>{{ body }}</p>
      </NuxtLink>
    </div>
  </section>

  <section class="wrap">
    <h2>seatjs and seats.io</h2>
    <p class="muted">
      seats.io is a full hosted service. seatjs covers the map and designer side of it, minus anything that needs a server.
      Pick seats.io if you want them to run seat holds for you. Pick seatjs if you already have a backend and want to own your data and pay once.
    </p>
    <div class="table">
      <table>
        <thead><tr><th /><th>seatjs</th><th>seats.io</th></tr></thead>
        <tbody>
          <tr v-for="[k, a, b] in compare" :key="k"><th scope="row">{{ k }}</th><td>{{ a }}</td><td>{{ b }}</td></tr>
        </tbody>
      </table>
    </div>
  </section>

  <section class="wrap">
    <h2>Pricing</h2>
    <p class="muted">Free for noncommercial use under PolyForm Noncommercial 1.0.0. Commercial use needs a one-time licence per site or product. No keys, no badge, no runtime check.</p>
    <div class="prices">
      <div class="card"><h3>Core</h3><p class="price">$10 <small>one-time</small></p><p>@seatjs/core: renderer, selection, pricing, rules.</p></div>
      <div class="card"><h3>Designer</h3><p class="price">$10 <small>one-time</small></p><p>@seatjs/designer: embeddable venue designer.</p></div>
      <div class="card best"><h3>Both</h3><p class="price">$20 <small>one-time</small></p><p>Core and designer for one site or product.</p></div>
    </div>
    <p><NuxtLink to="/license" class="btn primary">Get a license</NuxtLink></p>
    <dl class="faq">
      <dt>What does "per site or product" mean?</dt>
      <dd>One licence covers one website or one product, including its staging, test and subdomain copies. A white-label reseller or agency needs one licence per end product it ships.</dd>
      <dt>Who needs a licence?</dt>
      <dd>Anyone using seatjs commercially: selling tickets on a business site, or shipping it inside a paid product or service.</dd>
      <dt>Is non-commercial use free?</dt>
      <dd>Yes. Personal projects, study, charities, schools, public research and government use are free under PolyForm Noncommercial 1.0.0.</dd>
    </dl>
  </section>
</template>

<style scoped>
section { margin-top: 64px; }
.hero { display: grid; grid-template-columns: 1fr 1fr; gap: 40px; align-items: center; margin-top: 56px; }
h1 { font-size: clamp(2.2rem, 5vw, 3.2rem); line-height: 1.1; margin: 0 0 16px; }
h2 { font-size: 1.6rem; margin: 0 0 16px; }
.lead { color: var(--muted); font-size: 1.1rem; }
.muted { color: var(--muted); max-width: 760px; }
.actions { display: flex; gap: 10px; flex-wrap: wrap; margin: 24px 0 16px; }
.install { font-family: var(--mono); font-size: 14px; background: var(--bg-soft); border: 1px solid var(--border); border-radius: var(--radius); padding: 10px 14px; display: inline-block; margin: 0; }
.map { width: 100%; height: auto; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 14px; }
.card { display: block; border: 1px solid var(--border); border-radius: var(--radius); padding: 16px 18px; color: var(--fg); background: var(--bg); }
a.card:hover { border-color: var(--accent); text-decoration: none; }
.card h3 { margin: 0 0 6px; font-size: 1rem; }
.card p { margin: 0; color: var(--muted); font-size: 15px; }
.table { overflow-x: auto; }
table { border-collapse: collapse; width: 100%; min-width: 520px; }
th, td { text-align: start; padding: 10px 12px; border-bottom: 1px solid var(--border); }
tbody th { color: var(--muted); font-weight: 500; }
.prices { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; margin: 16px 0 20px; }
.price { font-size: 2rem; font-weight: 700; color: var(--fg) !important; margin: 4px 0 !important; }
.price small { font-size: .9rem; font-weight: 500; color: var(--muted); }
.best { border-color: var(--accent); }
.faq { max-width: 760px; margin: 32px 0 0; }
.faq dt { font-weight: 600; margin-top: 16px; }
.faq dd { margin: 4px 0 0; color: var(--muted); }
@media (max-width: 800px) {
  .hero { grid-template-columns: 1fr; gap: 16px; margin-top: 20px; }
  .prices { grid-template-columns: 1fr; }
}
/* Phones: the map must show in the first screen (375x667). */
@media (max-width: 480px) {
  h1 { font-size: 2rem; margin-bottom: 8px; }
  .lead { font-size: 1rem; line-height: 1.5; margin: 0; }
  .actions { margin: 14px 0 0; }
  .actions .btn { padding: 8px 14px; }
  .hide-phone, .install { display: none; }
}
</style>
