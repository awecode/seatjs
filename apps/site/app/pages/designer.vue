<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import type { Chart } from '@seatjs/core'
import type { Designer } from '@seatjs/designer'

useSeoMeta({
  title: 'Venue Designer — seatjs',
  description: 'Draw curved rows, sections, tables, standing areas and stages, and export compact seatjs JSON.',
})

const host = ref<HTMLElement | null>(null)
const copied = ref(false)
let designer: Designer | undefined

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

onMounted(async () => {
  if (!host.value) return
  const { Designer } = await import('@seatjs/designer')
  designer = new Designer(host.value, { chart: starter })
})

onBeforeUnmount(() => {
  designer?.destroy()
})

async function copyJson() {
  if (!designer) return
  await navigator.clipboard.writeText(JSON.stringify(designer.getChart(), null, 2))
  copied.value = true
  setTimeout(() => { copied.value = false }, 1800)
}
</script>

<template>
  <section class="designer-page">
    <div class="designer-bar wrap">
      <div>
        <h1>Venue Designer</h1>
        <p class="muted">Draw rows, curved sections, tables and areas, then copy the JSON for <code>@seatjs/core</code>. Best on desktop.</p>
      </div>
      <div class="designer-actions">
        <button type="button" class="btn" @click="copyJson">
          {{ copied ? 'Copied JSON' : 'Copy JSON' }}
        </button>
        <NuxtLink to="/docs/designer" class="btn ghost">Docs</NuxtLink>
      </div>
    </div>
    <div ref="host" class="designer-host" />
  </section>
</template>

<style scoped>
.designer-page {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding-block: 20px 32px;
}
.designer-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.designer-bar h1 {
  margin: 0;
  font-size: 22px;
}
.designer-bar p {
  margin: 4px 0 0;
  font-size: 14px;
}
.designer-actions {
  display: flex;
  gap: 8px;
}
.designer-host {
  height: min(76vh, 720px);
  border-block: 1px solid var(--border);
}
</style>
