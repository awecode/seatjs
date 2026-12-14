import { readdirSync } from 'node:fs'

// The prerender crawler skips links with extensions, so list the .md twins here.
const mdTwins = ['docs', 'integrations'].flatMap(dir => readdirSync(`content/${dir}`)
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
      'Free for noncommercial use (PolyForm Noncommercial 1.0.0). Commercial use: one-time licence per site or product, $10 core, $10 designer, $20 both.',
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

  routeRules: {
    '/docs': { redirect: '/docs/getting-started' },
  },

  nitro: {
    preset: 'cloudflare_module',
    prerender: { crawlLinks: true, routes: ['/', '/designer', '/llms.txt', '/llms-full.txt', ...mdTwins] },
  },
})
