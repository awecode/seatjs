<script setup lang="ts">
const route = useRoute()
const path = route.path.replace(/\/$/, '') || '/'
const collection = path.startsWith('/integrations') ? 'integrations' : 'docs'

const { data: page } = await useAsyncData(`page:${path}`, () => queryCollection(collection).path(path).first())
if (!page.value)
  throw createError({ statusCode: 404, statusMessage: 'Page not found', fatal: true })

const { data: nav } = await useAsyncData('nav', async () => ({
  docs: await queryCollection('docs').select('title', 'path').order('stem', 'ASC').all(),
  integrations: await queryCollection('integrations').select('title', 'path').order('stem', 'ASC').all(),
}))

const pageTitle = `${page.value.title} · seatjs`
const pageUrl = `https://seatjs.com${path}`
const sectionName = collection === 'integrations' ? 'Integrations' : 'Documentation'
const sectionUrl = collection === 'integrations' ? 'https://seatjs.com/integrations' : 'https://seatjs.com/docs/getting-started'

useSeoMeta({
  title: pageTitle,
  description: page.value.description,
  ogTitle: pageTitle,
  ogDescription: page.value.description,
  twitterTitle: pageTitle,
  twitterDescription: page.value.description,
})

const breadcrumbItems = [
  { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://seatjs.com/' },
  ...(path === '/integrations'
    ? [{ '@type': 'ListItem', position: 2, name: page.value.title, item: pageUrl }]
    : [
        { '@type': 'ListItem', position: 2, name: sectionName, item: sectionUrl },
        { '@type': 'ListItem', position: 3, name: page.value.title, item: pageUrl },
      ]),
]

const jsonLd = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'TechArticle',
      headline: page.value.title,
      description: page.value.description,
      url: pageUrl,
      inLanguage: 'en',
      author: {
        '@type': 'Organization',
        name: 'Awecode',
        url: 'https://awecode.com',
      },
      publisher: {
        '@type': 'Organization',
        name: 'seatjs',
        url: 'https://seatjs.com',
      },
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: breadcrumbItems,
    },
  ],
}

useHead({
  link: [{ rel: 'alternate', type: 'text/markdown', href: `${path}.md` }],
  script: [{ type: 'application/ld+json', innerHTML: JSON.stringify(jsonLd) }],
})
</script>

<template>
  <div class="wrap docs">
    <!-- A <details> so phones get the page first; desktop forces it open with CSS. -->
    <details class="nav">
      <summary>On this section ▾</summary>
      <nav aria-label="Documentation">
      <p class="group">Documentation</p>
      <NuxtLink v-for="d in nav?.docs" :key="d.path" :to="d.path">{{ d.title }}</NuxtLink>
      <p class="group">Integrations</p>
      <NuxtLink v-for="d in nav?.integrations" :key="d.path" :to="d.path">{{ d.title }}</NuxtLink>
      <p class="group">More</p>
      <NuxtLink to="/license">License</NuxtLink>
      <a href="/llms.txt">llms.txt</a>
      </nav>
    </details>
    <article v-if="page" class="prose">
      <h1>{{ page.title }}</h1>
      <p class="lead">{{ page.description }}</p>
      <ContentRenderer :value="page" />
      <p class="md-link"><a :href="`${path}.md`">View this page as Markdown</a></p>
    </article>
  </div>
</template>

<style scoped>
.docs { display: grid; grid-template-columns: 220px minmax(0, 1fr); gap: 48px; padding-top: 32px; }
.nav { position: sticky; top: 72px; align-self: start; max-height: calc(100vh - 90px); overflow-y: auto; font-size: 14px; }
.nav nav { display: flex; flex-direction: column; }
.nav a { color: var(--muted); padding: 3px 0; }
.nav a.router-link-exact-active { color: var(--accent); font-weight: 600; }
summary { cursor: pointer; font-weight: 600; list-style: none; padding: 10px 0; }
summary::-webkit-details-marker { display: none; }
/* Desktop: always open. Browsers without ::details-content keep the summary as a toggle. */
@media (min-width: 801px) {
  @supports selector(::details-content) {
    .nav::details-content { content-visibility: visible; display: contents; }
    summary { display: none; }
  }
}
.group { margin: 18px 0 4px; font-weight: 700; font-size: 12px; text-transform: uppercase; letter-spacing: .05em; }
.group:first-child { margin-top: 0; }
.md-link { margin-top: 48px; font-size: 14px; }
@media (max-width: 800px) {
  .docs { grid-template-columns: 1fr; gap: 16px; }
  .nav { position: static; max-height: none; border-bottom: 1px solid var(--border); }
  .nav nav { flex-flow: row wrap; gap: 4px 14px; padding-bottom: 12px; }
  .group { width: 100%; margin: 8px 0 0; }
}
</style>
