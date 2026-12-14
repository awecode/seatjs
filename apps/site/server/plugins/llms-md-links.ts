// Point llms.txt links at the .md twins instead of the HTML pages.
// Runs after @nuxt/content's own llms:generate hook has filled the links.
export default defineNitroPlugin((nitroApp) => {
  nitroApp.hooks.hook('llms:generate', (_event, options) => {
    for (const section of options.sections.filter(s => s.contentCollection))
      section.links = section.links?.map(link => ({ ...link, href: `${link.href.replace(/\/$/, '')}.md` }))
  })
})
