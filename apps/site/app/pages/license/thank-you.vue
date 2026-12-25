<script setup lang="ts">
useSeoMeta({
  title: 'Thank you · seatjs',
  description: 'Your seatjs commercial license payment is confirmed. Your PDF and TXT certificates are on their way by email.',
  robots: 'noindex, nofollow',
})

const route = useRoute()
const reference = computed(() => {
  const refParam = route.query.ref
  return typeof refParam === 'string' && refParam.trim() ? refParam.trim() : ''
})
</script>

<template>
  <div class="wrap prose page">
    <div class="card">
      <div class="badge">Payment confirmed</div>
      <h1>Thank you for supporting seatjs</h1>
      <p class="lead">
        Your all-in-one commercial license for <code>@seatjs/core</code>, <code>@seatjs/designer</code>,
        and <code>@seatjs/cli</code> is active.
      </p>

      <div v-if="reference" class="ref-box">
        <span class="ref-label">Order reference</span>
        <code class="ref-value">{{ reference }}</code>
      </div>

      <p>
        We are emailing your signed commercial license certificates
        (<code>{domain}-seatjs.pdf</code> and <code>{domain}-seatjs.txt</code>) to the address you entered at checkout.
        Keep them for your records. There is no license key, runtime check or watermark to configure.
      </p>

      <p class="help">
        If you do not see the email within a couple of minutes, check your spam folder or write to
        <a href="mailto:reach@awecode.com?subject=seatjs%20commercial%20license">reach@awecode.com</a>
        with your order reference.
      </p>

      <div class="actions">
        <NuxtLink to="/docs/getting-started" class="btn primary">Get started</NuxtLink>
        <NuxtLink to="/designer" class="btn">Open designer</NuxtLink>
      </div>
    </div>
  </div>
</template>

<style scoped>
.page { max-width: 720px; padding-top: 40px; }

.card {
  padding: 28px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg-soft);
}
.badge {
  display: inline-block;
  margin-bottom: 12px;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 0.82rem;
  font-weight: 600;
  color: var(--accent-fg);
  background: var(--accent);
}
.ref-box {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 12px 14px;
  margin: 0 0 18px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--bg);
}
.ref-label { font-size: 0.88rem; color: var(--muted); }
.ref-value { font-size: 0.92rem; }
.help { color: var(--muted); font-size: 0.94rem; }
.actions {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
  margin-top: 22px;
}
</style>
