import { readdirSync } from 'node:fs'

// Build-time only (never bundled into the Cloudflare Worker).
// The prerender crawler skips links with extensions, so list the .md twins here.
const mdTwins = ['docs', 'integrations'].flatMap(dir => readdirSync(new URL(`./content/${dir}`, import.meta.url))
  .map(f => `/${dir}/${f.replace(/^\d+\./, '')}`.replace('/index.md', '.md')))

export default defineNuxtConfig({
  compatibilityDate: '2026-12-01',
  modules: ['@nuxt/content', 'nuxt-llms'],
  css: ['~/assets/main.css'],

  app: {
    head: {
      htmlAttrs: { lang: 'en' },
      link: [{ rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }],
    },
  },

  content: {
    experimental: { sqliteConnector: 'native' },
    build: {
      markdown: {
        highlight: {
          theme: { default: 'github-light', dark: 'github-dark' },
          langs: ['ts', 'js', 'json', 'vue', 'html', 'bash', 'tsx', 'svelte', 'astro', 'toml', 'css'],
        },
      },
    },
  },

  llms: {
    domain: 'https://seatjs.com',
    title: 'seatjs',
    description: 'Seat map library for the web: a compact JSON chart format, an SVG renderer with pan/zoom, selection, pricing, rules and accessibility, a venue designer, and a CLI/MCP server for agents. No hosted backend.',
    notes: [
      'Every docs URL has a raw Markdown twin: append .md (e.g. https://seatjs.com/docs/getting-started.md).',
      'JSON Schemas: @seatjs/core/chart.schema.json and @seatjs/core/options.schema.json.',
      'Free for noncommercial use (PolyForm Noncommercial 1.0.0). Commercial use: one-time $10 licence per site or product covering @seatjs/core, @seatjs/designer and @seatjs/cli.',
    ],
    sections: [
      { title: 'Docs', contentCollection: 'docs' },
      { title: 'Integrations', contentCollection: 'integrations' },
    ],
    full: {
      title: 'seatjs full documentation',
      description: 'All seatjs docs and integration guides in one file.',
    },
    // The .md twins come from server/middleware/md.ts, not /raw/**.
    contentRawMarkdown: false,
  },

  runtimeConfig: {
    paymentServiceUrl: 'https://pay.awecode.com',
    paymentServiceApiKey: '',
    paymentServiceWebhookSecret: '',
    sesRegion: 'us-east-1',
    sesAccessKeyId: '',
    sesSecretAccessKey: '',
    sesFromEmail: 'reach@awecode.com',
  },

  routeRules: {
    '/docs': { redirect: { to: '/docs/getting-started', statusCode: 301 }, prerender: false },
    '/license/thank-you': { headers: { 'X-Robots-Tag': 'noindex, nofollow' } },
    '/docs/*.md': { headers: { 'X-Robots-Tag': 'noindex' } },
    '/integrations.md': { headers: { 'X-Robots-Tag': 'noindex' } },
    '/integrations/*.md': { headers: { 'X-Robots-Tag': 'noindex' } },
    '/llms.txt': { headers: { 'X-Robots-Tag': 'noindex' } },
    '/llms-full.txt': { headers: { 'X-Robots-Tag': 'noindex' } },
  },

  nitro: {
    preset: 'cloudflare_module',
    prerender: { crawlLinks: true, routes: ['/', '/playground', '/designer', '/license', '/license/thank-you', '/sitemap.xml', '/llms.txt', '/llms-full.txt', ...mdTwins] },
  },
})
