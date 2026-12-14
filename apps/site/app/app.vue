<template>
  <header class="site-header">
    <div class="wrap bar">
      <NuxtLink to="/" class="brand">
        <img src="/favicon.svg" alt="" width="22" height="22">
        seatjs
      </NuxtLink>
      <nav aria-label="Main">
        <NuxtLink to="/docs/getting-started">Docs</NuxtLink>
        <NuxtLink to="/designer">Designer</NuxtLink>
        <NuxtLink to="/integrations">Integrations</NuxtLink>
        <NuxtLink to="/license">License</NuxtLink>
        <a href="https://github.com/awecode/seatjs" class="gh">GitHub</a>
      </nav>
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
        <NuxtLink to="/integrations">Integrations</NuxtLink>
        <NuxtLink to="/license">License</NuxtLink>
        <a href="/llms.txt">llms.txt</a>
        <a href="mailto:reach@awecode.com">Contact</a>
        <a href="https://github.com/awecode/seatjs">GitHub</a>
      </nav>
    </div>
  </footer>
</template>
