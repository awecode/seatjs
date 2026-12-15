<script setup lang="ts">
import { ref } from 'vue'

const pageTitle = 'seatjs: JavaScript Seat Map Library & Venue Designer'
const pageDescription = 'Interactive JavaScript seat map library and embeddable venue designer for theatres, stadiums (100k+ seats), tables, and GA venues. Self-hosted seats.io alternative. $10 one-time commercial license.'

useSeoMeta({
  title: pageTitle,
  description: pageDescription,
  ogTitle: pageTitle,
  ogDescription: pageDescription,
  twitterTitle: pageTitle,
  twitterDescription: pageDescription,
})

const features = [
  ['Compact chart format', 'Rows are generated from counts, curves and label schemes. A 2,000-seat theatre fits in a few dozen lines of JSON.', '/docs/chart-format'],
  ['Phone-first', 'Pinch and wheel zoom, tap-to-zoom when seats are too small to hit, row labels pinned while you pan.', '/docs/accessibility#touch'],
  ['Selection and pricing', 'Categories, ticket types, per-seat prices, max seats overall and per category, live status updates.', '/docs/pricing-and-ticket-types'],
  ['Best available and orphans', 'Pure rule functions for browser and Node. Block or warn on single-seat gaps, add your own validate hook.', '/docs/rules'],
  ['Built-in UI & your checkout', 'Ships with lazy-loaded cart panel, seat popover, legend, minimap and floor switcher. Your server handles holds and payment.', '/docs/cart'],
  ['Built for 100k+ seats', 'One SVG, one delegated listener, section level-of-detail (LOD) and viewport culling keep 100k-seat stadiums smooth.', '/docs/performance-and-scale'],
  ['Admin & box office mode', 'Drag-select marquee, bulk status changes, seat inspector and keyboard shortcuts for venue ops and box-office tools.', '/docs/admin-mode'],
  ['Accessible by default', 'Arrow-key navigation, screen-reader labels, focus rings, reduced motion, colour-blind-safe palette.', '/docs/accessibility'],
  ['i18n and RTL', 'One strings object, en and ne locales, Intl prices, Devanagari numerals, RTL-ready controls.', '/docs/i18n'],
  ['Theming', 'Light and dark via CSS light-dark(), CSS variables for every colour, data-* hooks on every seat.', '/docs/theming'],
  ['Embeddable venue designer', 'Draw curved rows, sections, tables, booths and GA areas. Reads and writes the same JSON. Fully white-label.', '/docs/designer'],
  ['Built for agents & small bundles', 'Zero-dependency core with lazy UI chunks, JSON Schemas, CLI/MCP renderer for PNGs, and llms.txt.', '/docs/ai-agents'],
]

const compare = [
  ['What it is', 'JavaScript library you host', 'Hosted SaaS'],
  ['Holds, bookings, payments', 'Your server', 'Their servers'],
  ['Price', '$10 one-time (Core + Designer + CLI)', 'Recurring, usage-based'],
  ['Works offline / on-prem', 'Yes', 'No'],
  ['Runtime licence check or badge', 'None', 'Account and keys'],
  ['Chart data', 'Plain JSON in your database', 'Stored in their workspace'],
  ['Designer', 'Included (embeddable, white-label)', 'Included in plan'],
]

const faqs = [
  {
    q: 'What does "per site or product" mean?',
    a: 'One licence covers one website or one product, including its staging, test and subdomain copies. A white-label reseller or agency needs one licence per end product it ships.',
  },
  {
    q: 'What is included in the $10 commercial license?',
    a: 'Everything in one bundle: @seatjs/core, @seatjs/designer, @seatjs/cli and the MCP server, plus instant PDF and TXT license certificates emailed right after checkout.',
  },
  {
    q: 'Who needs a commercial license?',
    a: 'Anyone using seatjs commercially: selling tickets on a business site, or shipping it inside a paid product or service. No keys, no runtime check and no recurring fees.',
  },
  {
    q: 'Is non-commercial use free?',
    a: 'Yes. Personal projects, study, charities, schools, public research and government use are free under PolyForm Noncommercial 1.0.0.',
  },
]

const jsonLd = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'SoftwareApplication',
      name: 'seatjs',
      applicationCategory: 'DeveloperApplication',
      operatingSystem: 'Web, Cross-platform',
      url: 'https://seatjs.com/',
      description: pageDescription,
      softwareVersion: '1.0',
      license: 'https://polyformproject.org/licenses/noncommercial/1.0.0/',
      author: {
        '@type': 'Organization',
        name: 'Awecode',
        url: 'https://awecode.com',
      },
      offers: [
        {
          '@type': 'Offer',
          name: 'Non-Commercial (PolyForm Noncommercial 1.0.0)',
          price: '0',
          priceCurrency: 'USD',
          url: 'https://seatjs.com/license',
        },
        {
          '@type': 'Offer',
          name: 'Commercial All-in-One License (Core + Designer + CLI)',
          price: '10',
          priceCurrency: 'USD',
          url: 'https://seatjs.com/license',
        },
      ],
    },
    {
      '@type': 'FAQPage',
      mainEntity: faqs.map(({ q, a }) => ({
        '@type': 'Question',
        name: q,
        acceptedAnswer: {
          '@type': 'Answer',
          text: a,
        },
      })),
    },
  ],
}

useHead({
  script: [{ type: 'application/ld+json', innerHTML: JSON.stringify(jsonLd) }],
})

const install = 'npm i @seatjs/core'
const copied = ref(false)
let copyTimer: ReturnType<typeof setTimeout> | undefined

async function copyInstall() {
  try {
    await navigator.clipboard.writeText(install)
    copied.value = true
    clearTimeout(copyTimer)
    copyTimer = setTimeout(() => { copied.value = false }, 1800)
  }
  catch {}
}
</script>

<template>
  <section class="hero wrap">
    <div class="hero-copy">
      <h1>Seat maps for the web.</h1>
      <p class="lead">
        Interactive seat selection and venue designer for theatres, stadiums and tables. Works in any framework, no backend required.
      </p>
      <div class="actions">
        <NuxtLink to="/docs/getting-started" class="btn primary">Get started</NuxtLink>
        <NuxtLink to="/designer" class="btn">Try designer</NuxtLink>
      </div>
      <div class="install">
        <code>{{ install }}</code>
        <button type="button" class="copy-btn" :aria-label="copied ? 'Copied install command' : 'Copy install command'" @click="copyInstall">
          {{ copied ? 'Copied' : 'Copy' }}
        </button>
      </div>
      <p class="license-note">
        Free for non-commercial use. <NuxtLink to="/license">Licensing</NuxtLink>
      </p>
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
    <h2>seatjs vs seats.io</h2>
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
    <p class="muted">Free for non-commercial use under PolyForm Noncommercial 1.0.0. Commercial use is a single one-time payment per site or product, with no keys, no badge and no runtime check.</p>
    <div class="prices">
      <div class="card">
        <h3>Non-Commercial</h3>
        <p class="price">Free</p>
        <p>Personal projects, study, charities, schools, public research and government use under PolyForm Noncommercial 1.0.0.</p>
        <ul class="plan-list">
          <li><code>@seatjs/core</code>, <code>@seatjs/designer</code>, <code>@seatjs/cli</code> &amp; MCP</li>
          <li>Full source, zero runtime telemetry</li>
        </ul>
      </div>
      <div class="card best">
        <div class="plan-head">
          <h3>Commercial</h3>
          <span class="badge">Per site or product</span>
        </div>
        <p class="price">$10 <small>one-time</small></p>
        <p>Everything you need to ship interactive seat selection and an embeddable venue designer in production.</p>
        <ul class="plan-list">
          <li>Covers <code>@seatjs/core</code>, <code>@seatjs/designer</code>, <code>@seatjs/cli</code> &amp; MCP</li>
          <li>Instant PDF + TXT license certificate delivered by email</li>
          <li>No license server, no watermark, no recurring fees</li>
        </ul>
      </div>
    </div>
    <p><NuxtLink to="/license" class="btn primary">Buy commercial license · $10</NuxtLink></p>
    <dl class="faq">
      <template v-for="item in faqs" :key="item.q">
        <dt>{{ item.q }}</dt>
        <dd>{{ item.a }}</dd>
      </template>
    </dl>
  </section>
</template>

<style scoped>
section { margin-top: 64px; }
.hero { display: grid; grid-template-columns: minmax(0, 0.82fr) minmax(0, 1.38fr); gap: 36px; align-items: center; margin-top: 44px; max-width: 1200px; }
.hero > * { min-width: 0; }
h1 { font-size: clamp(2.1rem, 4.2vw, 3rem); line-height: 1.08; letter-spacing: -0.02em; margin: 0 0 14px; }
h2 { font-size: 1.6rem; margin: 0 0 16px; }
.lead { color: var(--muted); font-size: 1.04rem; line-height: 1.55; margin: 0; }
.muted { color: var(--muted); max-width: 760px; }
.actions { display: flex; gap: 10px; flex-wrap: wrap; margin: 20px 0 14px; }
.license-note { margin: 12px 0 0; font-size: 13px; color: var(--muted); }
.install { display: inline-flex; align-items: center; gap: 12px; font-family: var(--mono); font-size: 14px; background: var(--bg-soft); border: 1px solid var(--border); border-radius: var(--radius); padding: 7px 8px 7px 14px; }
.copy-btn { font: 600 12px var(--font); padding: 5px 10px; border-radius: 7px; border: 1px solid var(--border); background: var(--bg); color: var(--fg); cursor: pointer; }
.copy-btn:hover { border-color: var(--accent); color: var(--accent); }
.map { width: 100%; height: auto; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 14px; }
.card { display: block; border: 1px solid var(--border); border-radius: var(--radius); padding: 18px 20px; color: var(--fg); background: var(--bg); }
a.card:hover { border-color: var(--accent); text-decoration: none; }
.card h3 { margin: 0 0 6px; font-size: 1rem; }
.card p { margin: 0; color: var(--muted); font-size: 15px; }
.table { overflow-x: auto; }
table { border-collapse: collapse; width: 100%; min-width: 520px; }
th, td { text-align: start; padding: 10px 12px; border-bottom: 1px solid var(--border); }
tbody th { color: var(--muted); font-weight: 500; }
.prices { display: grid; grid-template-columns: repeat(2, 1fr); gap: 16px; margin: 18px 0 22px; }
.plan-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.plan-head h3 { margin: 0; }
.badge { font-size: 12px; font-weight: 600; color: var(--accent); background: var(--bg-soft); border: 1px solid var(--border); border-radius: 999px; padding: 2px 10px; }
.price { font-size: 2rem; font-weight: 700; color: var(--fg) !important; margin: 6px 0 8px !important; }
.price small { font-size: .9rem; font-weight: 500; color: var(--muted); }
.plan-list { margin: 12px 0 0; padding-inline-start: 18px; color: var(--muted); font-size: 14.5px; }
.plan-list li { margin: 5px 0; }
.plan-list code { font-family: var(--mono); font-size: .88em; color: var(--fg); }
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
  h1 { font-size: 1.85rem; margin-bottom: 8px; }
  .lead { font-size: .96rem; line-height: 1.48; margin: 0; }
  .actions { margin: 12px 0 0; }
  .actions .btn { padding: 8px 14px; font-size: 14px; }
  .hide-phone, .install { display: none; }
}
</style>
