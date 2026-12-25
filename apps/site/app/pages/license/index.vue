<script setup lang="ts">
useSeoMeta({
  title: 'License · seatjs',
  description: 'seatjs is free for noncommercial use under PolyForm Noncommercial 1.0.0. Commercial use: $10 one-time all-in-one license per site or product covering @seatjs/core, @seatjs/designer, and @seatjs/cli.',
})

const route = useRoute()

const email = ref('')
const siteOrProduct = ref('')
const loading = ref(false)
const errorMessage = ref('')

const paymentFailedMessage = computed(() => {
  if (route.query.payment !== 'failed') {
    return ''
  }
  const msg = route.query.message
  return typeof msg === 'string' && msg.trim()
    ? msg.trim()
    : 'Payment failed, please try again.'
})

const activeError = computed(() => errorMessage.value || paymentFailedMessage.value)

async function startCheckout() {
  errorMessage.value = ''
  const trimmedEmail = email.value.trim()
  const trimmedSite = siteOrProduct.value.trim()

  if (!trimmedEmail || !trimmedSite) {
    errorMessage.value = 'Please enter both your email and your site or product.'
    return
  }

  loading.value = true
  try {
    const res = await $fetch<{ checkoutUrl: string }>('/api/license', {
      method: 'POST',
      body: {
        email: trimmedEmail,
        siteOrProduct: trimmedSite,
      },
    })
    if (res?.checkoutUrl) {
      window.location.href = res.checkoutUrl
      return
    }
    errorMessage.value = 'Could not start checkout. Please try again.'
  }
  catch (err: any) {
    errorMessage.value = err?.data?.statusMessage
      || err?.data?.message
      || err?.statusMessage
      || 'Could not start checkout right now. Please try again or email reach@awecode.com.'
  }
  finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="wrap prose page">
    <h1>License</h1>
    <p class="lead">Free for noncommercial use. $10 one-time for commercial use, with all packages included.</p>

    <h2>Noncommercial use</h2>
    <p>
      seatjs is source-available under the <a href="https://polyformproject.org/licenses/noncommercial/1.0.0">PolyForm Noncommercial License 1.0.0</a>.
      You can use, change and share it for any noncommercial purpose:
    </p>
    <ul>
      <li>personal projects, study, research, hobby work and testing;</li>
      <li>charities, schools, public research, public safety and health organisations, and government institutions, regardless of funding.</li>
    </ul>
    <p>Keep the licence text or its URL with any copy you distribute. The software comes as is, without warranty.</p>

    <h2>Commercial use</h2>
    <p>
      Any other use, such as selling tickets on a business site or shipping seatjs inside a paid product, needs a commercial licence.
      It is a single <strong>$10 USD one-time payment</strong> per site or product (including staging, test, and subdomain environments).
      It never expires. There is no licence key, no runtime check and no badge.
    </p>

    <div class="plan-card">
      <div class="plan-head">
        <div>
          <div class="plan-title">All-in-one Commercial License</div>
          <div class="plan-sub">Perpetual license for one site or product</div>
        </div>
        <div class="plan-price">
          <span class="amount">$10</span>
          <span class="period">USD · one-time</span>
        </div>
      </div>
      <ul class="plan-list">
        <li><code>@seatjs/core</code>: SVG renderer, pan/zoom, selection, pricing, rules &amp; accessibility</li>
        <li><code>@seatjs/designer</code>: visual venue chart editor</li>
        <li><code>@seatjs/cli</code>: CLI &amp; MCP server for AI agents</li>
        <li>Signed <code>.pdf</code> and <code>.txt</code> license certificates emailed immediately upon payment</li>
      </ul>
    </div>

    <h2>Buy a commercial license</h2>

    <div v-if="activeError" class="alert error" role="alert">
      {{ activeError }}
    </div>

    <form class="checkout-form" @submit.prevent="startCheckout">
      <label class="field">
        <span>Licensee email</span>
        <input
          v-model="email"
          type="email"
          name="email"
          autocomplete="email"
          required
          placeholder="you@company.com"
          :disabled="loading"
        >
        <small>Your signed <code>.pdf</code> and <code>.txt</code> license certificates will be emailed here.</small>
      </label>

      <label class="field">
        <span>Site domain or product name</span>
        <input
          v-model="siteOrProduct"
          type="text"
          name="siteOrProduct"
          required
          maxlength="200"
          placeholder="example.com or Acme Ticketing"
          :disabled="loading"
        >
        <small>Covers production, staging, test, and subdomains for this site or product.</small>
      </label>

      <button type="submit" class="btn primary submit-btn" :disabled="loading">
        {{ loading ? 'Redirecting to checkout…' : 'Buy commercial license · $10' }}
      </button>
    </form>

    <p class="invoice-note">
      Need a manual invoice, multiple sites, or an enterprise arrangement? Email
      <a href="mailto:reach@awecode.com?subject=seatjs%20commercial%20license">reach@awecode.com</a>.
    </p>
  </div>
</template>

<style scoped>
.page { max-width: 760px; padding-top: 32px; }

.plan-card {
  margin: 20px 0 28px;
  padding: 20px 22px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg-soft);
}
.plan-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  padding-bottom: 14px;
  margin-bottom: 14px;
  border-bottom: 1px solid var(--border);
}
.plan-title { font-weight: 700; font-size: 1.1rem; color: var(--fg); }
.plan-sub { font-size: 0.92rem; color: var(--muted); }
.plan-price { display: flex; align-items: baseline; gap: 6px; }
.plan-price .amount { font-size: 1.75rem; font-weight: 700; color: var(--accent); line-height: 1; }
.plan-price .period { font-size: 0.88rem; color: var(--muted); }
.plan-list { margin: 0; padding-left: 20px; }
.plan-list li { margin: 6px 0; }

.alert {
  padding: 12px 14px;
  border-radius: var(--radius);
  margin: 0 0 18px;
  font-size: 0.95rem;
}
.alert.error {
  border: 1px solid light-dark(#fca5a5, #7f1d1d);
  background: light-dark(#fef2f2, #2a1215);
  color: light-dark(#991b1b, #fecaca);
}

.checkout-form {
  display: grid;
  gap: 16px;
  padding: 22px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg-soft);
  margin: 0 0 20px;
}
.field { display: grid; gap: 6px; }
.field > span { font-weight: 600; font-size: 0.95rem; color: var(--fg); }
.field input {
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--bg);
  color: var(--fg);
  font: inherit;
}
.field input:focus {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
  border-color: var(--accent);
}
.field small { color: var(--muted); font-size: 0.85rem; }

.submit-btn {
  justify-self: start;
  cursor: pointer;
  font: inherit;
  font-weight: 600;
}
.submit-btn:disabled {
  opacity: 0.65;
  cursor: not-allowed;
}

.invoice-note {
  color: var(--muted);
  font-size: 0.94rem;
}
</style>
