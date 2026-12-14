import { defineCollection, defineContentConfig, z } from '@nuxt/content'

// rawbody is the untouched source file, served as the .md twin of each page.
const schema = z.object({ rawbody: z.string() })

export default defineContentConfig({
  collections: {
    docs: defineCollection({ type: 'page', source: 'docs/*.md', schema }),
    integrations: defineCollection({ type: 'page', source: 'integrations/*.md', schema }),
  },
})
