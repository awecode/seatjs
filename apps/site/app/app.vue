<script setup lang="ts">
type Theme = 'system' | 'light' | 'dark'

const route = useRoute()
const canonicalPath = computed(() => route.path.replace(/\/+$/, '') || '/')
const canonicalUrl = computed(() => `https://seatjs.com${canonicalPath.value}`)

// Shared so pages (the designer) can follow it. 'system' means no data-theme: the OS decides.
const theme = useState<Theme>('theme', () => 'system')
const next: Record<Theme, Theme> = { system: 'light', light: 'dark', dark: 'system' }

// Runs before first paint so a saved choice doesn't flash the other scheme.
useHead({
  link: [{ rel: 'canonical', href: () => canonicalUrl.value }],
  script: [{ innerHTML: `try{var t=localStorage.getItem('seatjs-theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch(e){}` }],
})

useSeoMeta({
  ogSiteName: 'seatjs',
  ogType: 'website',
  ogUrl: () => canonicalUrl.value,
  ogImage: 'https://seatjs.com/og.png',
  ogImageWidth: 1200,
  ogImageHeight: 630,
  ogImageAlt: 'seatjs: JavaScript seat map library and venue designer',
  twitterCard: 'summary_large_image',
  twitterImage: 'https://seatjs.com/og.png',
})

onMounted(() => {
  const saved = document.documentElement.dataset.theme
  if (saved === 'light' || saved === 'dark') theme.value = saved
})

function cycle() {
  theme.value = next[theme.value]
  const root = document.documentElement
  if (theme.value === 'system') delete root.dataset.theme
  else root.dataset.theme = theme.value
  try {
    if (theme.value === 'system') localStorage.removeItem('seatjs-theme')
    else localStorage.setItem('seatjs-theme', theme.value)
  }
  catch {}
}
</script>

<template>
  <header class="site-header">
    <div class="wrap bar">
      <NuxtLink to="/" class="brand">
        <img src="/logo.svg" alt="" width="26" height="26">
        seatjs
      </NuxtLink>
      <div>
        <nav aria-label="Main">
          <NuxtLink to="/docs/getting-started">Docs</NuxtLink>
          <NuxtLink to="/playground">Playground</NuxtLink>
          <NuxtLink to="/designer">Designer</NuxtLink>
          <NuxtLink to="/integrations">Integrations</NuxtLink>
          <NuxtLink to="/license">License</NuxtLink>
          <a href="https://github.com/awecode/seatjs" class="gh">GitHub</a>
        </nav>
        <button type="button" class="theme-toggle" :aria-label="`Colour mode: ${theme} (switch to ${next[theme]})`" :title="`Colour mode: ${theme}`" @click="cycle">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <template v-if="theme === 'light'">
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
            </template>
            <path v-else-if="theme === 'dark'" d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />
            <template v-else>
              <rect x="3" y="4" width="18" height="12" rx="2" />
              <path d="M8 20h8M12 16v4" />
            </template>
          </svg>
        </button>
      </div>
    </div>
  </header>
  <main>
    <NuxtPage />
  </main>
  <footer class="site-footer">
    <div class="wrap bar">
      <span>Developed and maintained by <a href="https://awecode.com">Awecode</a></span>
      <nav aria-label="Footer">
        <NuxtLink to="/docs/getting-started">Docs</NuxtLink>
        <NuxtLink to="/playground">Playground</NuxtLink>
        <NuxtLink to="/integrations">Integrations</NuxtLink>
        <NuxtLink to="/license">License</NuxtLink>
        <a href="/llms.txt">llms.txt</a>
        <a href="mailto:reach@awecode.com">Contact</a>
        <a href="https://github.com/awecode/seatjs">GitHub</a>
      </nav>
    </div>
  </footer>
</template>
