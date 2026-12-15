<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Chart, Price, SeatMap } from '@seatjs/core'
import type { Designer } from '@seatjs/designer'

const designerTitle = 'Venue Designer · seatjs'
const designerDescription = 'Draw curved rows, sections, tables, standing areas and stages, and export compact seatjs JSON.'

useSeoMeta({
  title: designerTitle,
  description: designerDescription,
  ogTitle: designerTitle,
  ogDescription: designerDescription,
  twitterTitle: designerTitle,
  twitterDescription: designerDescription,
})

useHead({
  script: [{
    type: 'application/ld+json',
    innerHTML: JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: 'seatjs Venue Designer',
      description: designerDescription,
      url: 'https://seatjs.com/designer',
      applicationCategory: 'DesignApplication',
      operatingSystem: 'Any',
      browserRequirements: 'Requires JavaScript',
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'USD',
      },
      publisher: {
        '@type': 'Organization',
        name: 'Awecode',
        url: 'https://awecode.com',
      },
    }),
  }],
})

const host = ref<HTMLElement | null>(null)
const previewHost = ref<HTMLElement | null>(null)
const importInput = ref<HTMLInputElement | null>(null)
const copied = ref(false)
const importError = ref('')
const previewing = ref(false)
const previewPicked = ref<string[]>([])

let designer: Designer | undefined
let previewMap: SeatMap | undefined

// Follow the header's colour-mode toggle (set in app.vue).
const theme = useState<'system' | 'light' | 'dark'>('theme', () => 'system')
const scheme = () => (theme.value === 'system' ? 'auto' : theme.value)
watch(theme, () => designer?.setColorScheme(scheme()))

const starter: Chart = {
  version: 1,
  categories: [
    { key: 'vip', label: 'VIP', color: '#0072B2' },
    { key: 'standard', label: 'Standard', color: '#007A5A' },
  ],
  objects: [
    { type: 'shape', shape: 'stage', x: 0, y: -90, width: 320, height: 40, label: 'STAGE' },
    {
      type: 'section',
      label: 'Stalls',
      x: 0,
      y: 0,
      curve: 18,
      rows: [
        { count: 10, category: 'vip' },
        { count: 12, category: 'vip' },
        { count: 12, category: 'standard', gaps: [6] },
        { count: 14, category: 'standard', gaps: [7] },
      ],
    },
  ],
}

const samplePrices = [2500, 1500, 900, 600, 400]

function buildSamplePricing(chart: Chart): Record<string, Price> {
  const pricing: Record<string, Price> = {}
  for (const [index, category] of (chart.categories ?? []).entries()) {
    pricing[category.key] = { price: samplePrices[index] ?? 500 }
  }
  return pricing
}

function destroyPreview() {
  previewMap?.destroy()
  previewMap = undefined
  previewPicked.value = []
}

async function mountPreview() {
  if (!designer) return
  destroyPreview()
  await nextTick()
  if (!previewing.value || !previewHost.value) return

  const chart = designer.getChart()
  const { SeatMap } = await import('@seatjs/core')
  if (!previewing.value || !previewHost.value) return

  previewMap = new SeatMap(previewHost.value, {
    chart,
    pricing: buildSamplePricing(chart),
    currency: 'NPR',
    legend: true,
    popover: true,
    cart: true,
    controls: true,
    minimap: true,
  })
  previewMap.on('change', ({ selected, areas }) => {
    const ids = selected.map(s => s.id)
    if (areas) {
      for (const [label, qty] of Object.entries(areas)) {
        if (qty > 0) ids.push(`${label} ×${qty}`)
      }
    }
    previewPicked.value = ids
  })
}

async function togglePreview() {
  if (previewing.value) {
    previewing.value = false
    destroyPreview()
    return
  }
  previewing.value = true
  await mountPreview()
}

onMounted(async () => {
  if (!host.value) return
  const { Designer } = await import('@seatjs/designer')
  // Start empty so the template picker is the first thing a newcomer sees; the finished
  // sample theatre stays reachable as one of its tiles.
  designer = new Designer(host.value, {
    colorScheme: scheme(),
    samples: [{ label: 'Sample theatre', hint: 'A finished example to explore', chart: starter }],
  })
})

onBeforeUnmount(() => {
  destroyPreview()
  designer?.destroy()
})

async function copyJson() {
  if (!designer) return
  await navigator.clipboard.writeText(JSON.stringify(designer.getChart(), null, 2))
  copied.value = true
  setTimeout(() => { copied.value = false }, 1800)
}

function downloadJson() {
  if (!designer) return
  const chart = designer.getChart()
  const blob = new Blob([JSON.stringify(chart, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${(chart.name || 'venue-chart').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`
  a.click()
  URL.revokeObjectURL(url)
}

async function importJson(e: Event) {
  importError.value = ''
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file || !designer) return
  try {
    const parsed = JSON.parse(await file.text()) as Chart
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.objects)) {
      throw new Error('File must be a valid seatjs chart JSON with an objects array.')
    }
    designer.setChart(parsed)
    if (previewing.value) {
      await mountPreview()
    }
  } catch (err) {
    importError.value = err instanceof Error ? err.message : 'Invalid JSON file'
  } finally {
    input.value = ''
  }
}
</script>

<template>
  <section class="designer-page">
    <div class="designer-bar">
      <div class="designer-title">
        <h1>Venue Designer</h1>
        <span class="designer-hint">Draw rows, tables &amp; areas, then export JSON for <code>@seatjs/core</code></span>
      </div>
      <div class="designer-actions">
        <button
          type="button"
          class="btn primary"
          :aria-pressed="previewing"
          @click="togglePreview"
        >
          {{ previewing ? '← Back to Designer' : 'Preview Buyer Map' }}
        </button>
        <input ref="importInput" type="file" accept="application/json,.json" hidden @change="importJson">
        <button type="button" class="btn" @click="importInput?.click()">Import JSON</button>
        <button type="button" class="btn" @click="downloadJson">Download JSON</button>
        <button type="button" class="btn" @click="copyJson">
          {{ copied ? 'Copied JSON' : 'Copy JSON' }}
        </button>
        <NuxtLink to="/docs/designer" class="btn">Docs</NuxtLink>
      </div>
    </div>

    <p v-if="importError" class="designer-error" role="alert">{{ importError }}</p>

    <div v-show="!previewing" ref="host" class="designer-host" />

    <div v-if="previewing" class="preview-shell">
      <div class="preview-banner" aria-live="polite">
        <span class="preview-badge">Buyer Preview</span>
        <span v-if="previewPicked.length" class="preview-picked">
          Picked seat IDs: <code>{{ previewPicked.join(', ') }}</code>
        </span>
        <span v-else class="preview-empty">
          Click seats to test checkout selection and inspect the exact Seat IDs your backend receives.
        </span>
      </div>
      <div ref="previewHost" class="preview-host" aria-label="Live buyer seat map preview" />
    </div>
  </section>
</template>

<style scoped>
.designer-page {
  display: flex;
  flex-direction: column;
}
.designer-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 16px;
  background: var(--bg);
}
.designer-title {
  display: flex;
  align-items: baseline;
  gap: 10px;
  min-width: 0;
}
.designer-title h1 {
  margin: 0;
  font-size: 16px;
  line-height: 1.2;
  white-space: nowrap;
}
.designer-hint {
  font-size: 12.5px;
  color: var(--muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.designer-hint code {
  font-family: var(--mono);
  font-size: 0.92em;
}
.designer-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}
.designer-actions .btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 32px;
  padding: 0 12px;
  font-size: 13px;
  font-family: inherit;
  line-height: 1;
  border-radius: 8px;
  white-space: nowrap;
  cursor: pointer;
  background: var(--bg);
}
.designer-actions .btn.primary {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--accent-fg);
}
.designer-error {
  margin: 0;
  padding: 0 16px 8px;
  font-size: 13px;
  color: #b91c1c;
}
.designer-host,
.preview-shell {
  height: max(560px, calc(100vh - 130px));
  border-block: 1px solid var(--border);
}
.preview-shell {
  display: flex;
  flex-direction: column;
  background: var(--bg);
}
.preview-banner {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  padding: 8px 16px;
  background: var(--bg-soft);
  border-bottom: 1px solid var(--border);
  font-size: 13px;
}
.preview-badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--accent);
  color: var(--accent-fg);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.02em;
  text-transform: uppercase;
}
.preview-picked {
  color: var(--fg);
}
.preview-picked code {
  font-family: var(--mono);
  font-size: 12.5px;
  padding: 2px 6px;
  border-radius: 5px;
  background: var(--bg);
  border: 1px solid var(--border);
}
.preview-empty {
  color: var(--muted);
}
.preview-host {
  flex: 1;
  min-height: 0;
  padding: 12px 16px;
  overflow: auto;
}
@media (max-width: 960px) {
  .designer-hint {
    display: none;
  }
}
@media (max-width: 720px) {
  .designer-bar {
    flex-wrap: wrap;
  }
  .designer-actions {
    flex-wrap: wrap;
  }
}
</style>
