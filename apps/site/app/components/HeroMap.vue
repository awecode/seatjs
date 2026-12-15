<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import type { Chart, SeatMap } from '@seatjs/core'

const el = ref<HTMLElement | null>(null)
const picked = ref<string[]>(['Main-D-7', 'Main-D-8'])
let map: SeatMap | undefined

const chart: Chart = {
  version: 1,
  categories: [
    { key: 'vip', label: 'VIP' },
    { key: 'standard', label: 'Standard' },
    { key: 'balcony', label: 'Balcony' },
  ],
  objects: [
    { type: 'shape', shape: 'stage', x: 0, y: -60, width: 320, height: 34, label: 'STAGE' },
    {
      type: 'section',
      label: 'Main',
      x: 0,
      y: 20,
      curve: 24,
      rows: [
        { count: 10, category: 'vip' },
        { count: 12, category: 'vip' },
        { count: 12, category: 'standard', gaps: [6] },
        { count: 14, category: 'standard', gaps: [7] },
        { count: 14, category: 'standard', gaps: [7] },
        { count: 16, category: 'balcony', gaps: [8] },
      ],
    },
  ],
}

const status: Record<string, 'booked' | 'held'> = {
  'Main-A-5': 'booked',
  'Main-A-6': 'booked',
  'Main-B-6': 'booked',
  'Main-B-7': 'booked',
  'Main-C-4': 'held',
  'Main-C-5': 'held',
  'Main-D-3': 'booked',
  'Main-E-9': 'booked',
  'Main-E-10': 'booked',
}

onMounted(async () => {
  if (!el.value) return
  const { SeatMap } = await import('@seatjs/core')
  map = new SeatMap(el.value, {
    chart,
    status,
    selected: picked.value,
    pricing: {
      vip: { price: 2500 },
      standard: { price: 1500 },
      balcony: { price: 900 },
    },
    currency: 'NPR',
    maxSelected: 6,
    legend: true,
    popover: true,
    controls: true,
  })
  map.on('change', ({ selected }) => {
    picked.value = selected.map(s => s.id)
  })
})

onBeforeUnmount(() => {
  map?.destroy()
})
</script>

<template>
  <div class="hero-map-shell">
    <div ref="el" class="hero-map-host" aria-label="Interactive seat map demo" />
    <p class="hero-map-caption">
      <span v-if="picked.length">Picked: {{ picked.join(', ') }}</span>
      <span v-else>Click any seat to try it live.</span>
    </p>
  </div>
</template>

<style scoped>
.hero-map-shell {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.hero-map-host {
  min-height: 380px;
  --seatjs-max-width: 100%;
}
.hero-map-caption {
  margin: 0;
  font-size: 13px;
  color: var(--muted);
  text-align: center;
}
</style>
