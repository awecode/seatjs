import { queryCollection } from '@nuxt/content/server'

const SITE_URL = 'https://seatjs.com'

interface SitemapEntry {
  path: string
  changefreq: 'weekly' | 'monthly'
  priority: string
}

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
}

function normalizePath(path: string): string {
  const cleaned = path.replace(/\/+$/, '')
  return cleaned || '/'
}

export default defineEventHandler(async (event) => {
  const [docs, integrations] = await Promise.all([
    queryCollection(event, 'docs').select('path').order('stem', 'ASC').all(),
    queryCollection(event, 'integrations').select('path').order('stem', 'ASC').all(),
  ])

  const entries: SitemapEntry[] = [
    { path: '/', changefreq: 'weekly', priority: '1.0' },
    { path: '/designer', changefreq: 'weekly', priority: '0.9' },
    { path: '/license', changefreq: 'monthly', priority: '0.9' },
  ]

  const seen = new Set<string>(entries.map(e => e.path))

  for (const item of [...docs, ...integrations]) {
    if (!item?.path) continue
    const path = normalizePath(item.path)
    if (seen.has(path)) continue
    seen.add(path)
    entries.push({ path, changefreq: 'weekly', priority: '0.8' })
  }

  const urls = entries
    .map(({ path, changefreq, priority }) => {
      const loc = escapeXml(`${SITE_URL}${path === '/' ? '/' : path}`)
      return `  <url>\n    <loc>${loc}</loc>\n    <changefreq>${changefreq}</changefreq>\n    <priority>${priority}</priority>\n  </url>`
    })
    .join('\n')

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`

  setHeader(event, 'Content-Type', 'application/xml; charset=utf-8')
  return xml
})
