import { queryCollection } from '@nuxt/content/server'

// Raw Markdown twin of every doc page: /docs/options -> /docs/options.md
export default defineEventHandler(async (event) => {
  const path = event.path.split('?')[0]
  const match = path.match(/^\/(docs|integrations)\/?(.*)\.md$/)
  if (!match)
    return
  const collection = match[1] as 'docs' | 'integrations'
  const page = await queryCollection(event, collection).path(`/${collection}${match[2] && match[2] !== 'index' ? `/${match[2]}` : ''}`).first()
  if (!page)
    throw createError({ statusCode: 404, statusMessage: 'Page not found' })
  setHeader(event, 'Content-Type', 'text/markdown; charset=utf-8')
  setHeader(event, 'X-Robots-Tag', 'noindex')
  return page.rawbody
})
