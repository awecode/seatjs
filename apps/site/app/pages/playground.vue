<script setup lang="ts">
import { onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import type { Chart, ChartError, GridPlan, Price, SeatMap, SeatMapOptions, SeatStatus } from '@seatjs/core'

const playgroundTitle = 'Playground · seatjs'
const playgroundDescription = 'Try @seatjs/core live: switch venue presets, toggle popover, legend, cart, minimap, Nepali numerals, orphan rules, edit Chart JSON and inspect events.'

useSeoMeta({
  title: playgroundTitle,
  description: playgroundDescription,
  ogTitle: playgroundTitle,
  ogDescription: playgroundDescription,
  twitterTitle: playgroundTitle,
  twitterDescription: playgroundDescription,
})

useHead({
  script: [{
    type: 'application/ld+json',
    innerHTML: JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: 'seatjs Interactive Playground',
      description: playgroundDescription,
      url: 'https://seatjs.com/playground',
      applicationCategory: 'DeveloperApplication',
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

type PresetKey = 'theatre' | 'stadium' | 'cabaret' | 'grid'
type OrphanMode = false | 'warn' | 'block'

interface PresetConfig {
  key: PresetKey
  label: string
  hint: string
  chart: () => Chart
  status: Record<string, SeatStatus | number>
  pricing: Record<string, Price>
  selected?: string[]
  maxSelected?: number
}

interface EventEntry {
  id: number
  time: string
  type: 'change' | 'click' | 'submit' | 'limit' | 'issue'
  payload: string
}

const gridPlan: GridPlan = {
  rows: 6,
  columns: 10,
  row_spacers: [3],
  column_spacers: [3, 7],
  seats: (() => {
    const out: GridPlan['seats'] = []
    const rowLetters = ['A', 'B', 'C', 'D', 'E', 'F']
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 10; c++) {
        // Skip outer corners of the front row to illustrate sparse grids
        if (r === 0 && (c === 0 || c === 9)) continue
        out.push({
          index: { row: r, col: c },
          label: `${rowLetters[r]}${c + 1}`,
          category: r < 2 ? 'front' : 'main',
        })
      }
    }
    return out
  })(),
}

// Lazy-loaded core module references (client-only)
let coreMod: typeof import('@seatjs/core') | undefined
let neStrings: typeof import('@seatjs/core/locales/ne')['ne'] | undefined

const presets: PresetConfig[] = [
  {
    key: 'theatre',
    label: 'Theatre',
    hint: 'Curved rows with VIP, Standard and Balcony tiers',
    chart: () => ({
      version: 1,
      name: 'Grand Theatre',
      categories: [
        { key: 'vip', label: 'VIP' },
        { key: 'standard', label: 'Standard' },
        { key: 'balcony', label: 'Balcony' },
      ],
      objects: [
        { type: 'shape', shape: 'stage', x: 0, y: -90, width: 340, height: 38, label: 'STAGE' },
        {
          type: 'section',
          label: 'Stalls',
          x: 0,
          y: 0,
          curve: 22,
          rows: [
            {
              count: 10,
              category: 'vip',
              seats: {
                1: { accessible: true },
                2: { companion: true },
              },
            },
            { count: 12, category: 'vip' },
            { count: 12, category: 'standard', gaps: [6] },
            { count: 14, category: 'standard', gaps: [7] },
            { count: 14, category: 'standard', gaps: [7] },
          ],
        },
        {
          type: 'section',
          label: 'Balcony',
          x: 0,
          y: 230,
          curve: 28,
          rows: [
            { count: 14, category: 'balcony', gaps: [7] },
            { count: 16, category: 'balcony', gaps: [8] },
          ],
        },
      ],
    }),
    status: {
      'Stalls-A-5': 'booked',
      'Stalls-A-6': 'booked',
      'Stalls-B-4': 'booked',
      'Stalls-C-5': 'held',
      'Stalls-C-6': 'held',
      'Stalls-D-9': 'booked',
      'Balcony-A-7': 'booked',
    },
    pricing: {
      vip: { price: 2500 },
      standard: {
        ticketTypes: [
          { key: 'adult', label: 'Adult', price: 1500 },
          { key: 'student', label: 'Student', price: 1000 },
        ],
      },
      balcony: { price: 900 },
    },
    selected: ['Stalls-C-8', 'Stalls-C-9'],
    maxSelected: 6,
  },
  {
    key: 'stadium',
    label: 'Stadium',
    hint: 'Multi-section bowl with outlines and focalPoint',
    chart: () => ({
      version: 1,
      name: 'Arena Bowl',
      focalPoint: { x: 0, y: 0 },
      categories: [
        { key: 'pitchside', label: 'Pitchside' },
        { key: 'lower', label: 'Lower Bowl' },
        { key: 'upper', label: 'Upper Tier' },
      ],
      objects: [
        { type: 'shape', shape: 'rect', x: 0, y: 0, width: 250, height: 140, label: 'PITCH' },
        {
          type: 'section',
          label: 'North',
          x: 0,
          y: -135,
          rotation: 180,
          rows: [
            { count: 10, category: 'pitchside' },
            { count: 12, category: 'lower', gaps: [6] },
            { count: 14, category: 'upper', gaps: [7] },
          ],
          outline: [
            { x: -240, y: -24 },
            { x: 240, y: -24 },
            { x: 270, y: 102 },
            { x: -270, y: 102 },
          ],
        },
        {
          type: 'section',
          label: 'South',
          x: 0,
          y: 135,
          rows: [
            { count: 10, category: 'pitchside' },
            { count: 12, category: 'lower', gaps: [6] },
            { count: 14, category: 'upper', gaps: [7] },
          ],
          outline: [
            { x: -240, y: -24 },
            { x: 240, y: -24 },
            { x: 270, y: 102 },
            { x: -270, y: 102 },
          ],
        },
        {
          type: 'section',
          label: 'West',
          x: -205,
          y: 0,
          rotation: 90,
          rows: [
            { count: 6, category: 'pitchside' },
            { count: 6, category: 'lower' },
          ],
          outline: [
            { x: -115, y: -24 },
            { x: 115, y: -24 },
            { x: 115, y: 64 },
            { x: -115, y: 64 },
          ],
        },
        {
          type: 'section',
          label: 'East',
          x: 205,
          y: 0,
          rotation: -90,
          rows: [
            { count: 6, category: 'pitchside' },
            { count: 6, category: 'lower' },
          ],
          outline: [
            { x: -115, y: -24 },
            { x: 115, y: -24 },
            { x: 115, y: 64 },
            { x: -115, y: 64 },
          ],
        },
      ],
    }),
    status: {
      'North-A-5': 'booked',
      'North-A-6': 'booked',
      'South-A-4': 'booked',
      'South-A-5': 'booked',
      'South-B-6': 'held',
      'East-A-3': 'booked',
    },
    pricing: {
      pitchside: { price: 4500 },
      lower: { price: 2400 },
      upper: { price: 1200 },
    },
    maxSelected: 6,
  },
  {
    key: 'cabaret',
    label: 'Cabaret & GA',
    hint: 'Round/rect tables, bookAsWhole, booths and GA standing',
    chart: () => ({
      version: 1,
      name: 'Jazz Cabaret',
      categories: [
        { key: 'vip-table', label: 'VIP Table (Whole)' },
        { key: 'table', label: 'Cabaret Table' },
        { key: 'booth', label: 'Private Booth' },
        { key: 'ga', label: 'Standing GA' },
      ],
      objects: [
        { type: 'shape', shape: 'stage', x: 0, y: -155, width: 280, height: 36, label: 'STAGE' },
        { type: 'table', label: 'VIP-1', shape: 'round', seats: 6, x: -115, y: -35, category: 'vip-table', bookAsWhole: true },
        { type: 'table', label: 'VIP-2', shape: 'round', seats: 6, x: 115, y: -35, category: 'vip-table', bookAsWhole: true },
        { type: 'table', label: 'T1', shape: 'rect', seats: 6, x: -140, y: 100, category: 'table' },
        { type: 'table', label: 'T2', shape: 'rect', seats: 6, x: 0, y: 100, category: 'table' },
        { type: 'table', label: 'T3', shape: 'rect', seats: 6, x: 140, y: 100, category: 'table' },
        { type: 'booth', label: 'Booth-L', x: -265, y: 20, width: 72, height: 88, category: 'booth' },
        { type: 'booth', label: 'Booth-R', x: 265, y: 20, width: 72, height: 88, category: 'booth' },
        { type: 'area', label: 'Standing Pit', shape: 'rect', x: 0, y: 230, width: 380, height: 76, capacity: 80, category: 'ga' },
      ],
    }),
    status: {
      'T1-1': 'booked',
      'T1-2': 'booked',
      'T2-3': 'held',
      'Booth-L': 'booked',
      'Standing Pit': 42,
    },
    pricing: {
      'vip-table': { price: 3000 },
      table: { price: 1800 },
      booth: { price: 8000 },
      ga: { price: 750 },
    },
    maxSelected: 8,
  },
  {
    key: 'grid',
    label: 'Grid Venue',
    hint: 'Generated with fromGrid() using row and column spacers',
    chart: () => {
      const built = coreMod!.fromGrid(gridPlan)
      return {
        ...built,
        name: 'Grid Cinema',
        categories: [
          { key: 'front', label: 'Front' },
          { key: 'main', label: 'Standard' },
        ],
      }
    },
    status: {
      '0-4': 'booked',
      '0-5': 'booked',
      '2-3': 'held',
      '3-5': 'booked',
      '3-6': 'booked',
    },
    pricing: {
      front: { price: 1200 },
      main: { price: 800 },
    },
    maxSelected: 6,
  },
]

const host = ref<HTMLElement | null>(null)
const activePreset = ref<PresetKey>('theatre')
const jsonText = ref('')
const jsonErrors = ref<ChartError[]>([])
const copied = ref(false)
const events = ref<EventEntry[]>([])
const bestStatus = ref('')

const opts = reactive({
  popover: true,
  legend: true,
  cart: true,
  minimap: false,
  controls: true,
  view3d: false,
  mode: 'buyer' as 'buyer' | 'admin',
  locale: 'en' as 'en' | 'ne',
  orphans: 'warn' as OrphanMode,
})

let map: SeatMap | undefined
let currentChart: Chart | undefined
let eventSeq = 0
let jsonTimer: ReturnType<typeof setTimeout> | undefined
let mounted = false

// Sync with header colour-mode toggle (set in app.vue).
const theme = useState<'system' | 'light' | 'dark'>('theme', () => 'system')
function applyColorScheme() {
  if (!map) return
  if (theme.value === 'system') delete map.root.dataset.colorScheme
  else map.root.dataset.colorScheme = theme.value
}
watch(theme, applyColorScheme)

function getPreset(key: PresetKey): PresetConfig {
  return presets.find(p => p.key === key) ?? presets[0]!
}

function nowStamp(): string {
  const d = new Date()
  return d.toTimeString().slice(0, 8)
}

function pushEvent(type: EventEntry['type'], payload: unknown) {
  events.value = [
    { id: ++eventSeq, time: nowStamp(), type, payload: JSON.stringify(payload) },
    ...events.value.slice(0, 49),
  ]
}

function buildPricing(chart: Chart, preset: PresetConfig): Record<string, Price> {
  const pricing: Record<string, Price> = { ...preset.pricing }
  for (const cat of chart.categories ?? []) {
    if (!pricing[cat.key]) pricing[cat.key] = { price: 1000 }
  }
  return pricing
}

function destroyMap() {
  map?.destroy()
  map = undefined
}

async function mountMap(chart: Chart, preserveSelection = false) {
  if (!host.value || !coreMod) return
  const prevSelected = preserveSelection && map ? [...map.selected] : undefined
  destroyMap()

  const preset = getPreset(activePreset.value)
  const useNe = opts.locale === 'ne'
  if (useNe && !neStrings) {
    neStrings = (await import('@seatjs/core/locales/ne')).ne
  }

  const mapOptions: SeatMapOptions = {
    chart,
    status: preset.status,
    selected: prevSelected ?? preset.selected,
    pricing: buildPricing(chart, preset),
    currency: 'NPR',
    maxSelected: preset.maxSelected,
    mode: opts.mode,
    popover: opts.popover,
    legend: opts.legend,
    cart: opts.cart,
    minimap: opts.minimap,
    controls: opts.controls,
    view3d: opts.view3d ? { enabled: true } : false,
    locale: useNe ? 'ne-NP' : 'en-US',
    numerals: useNe ? 'deva' : 'latn',
    strings: useNe ? neStrings : undefined,
    colorScheme: theme.value === 'system' ? undefined : theme.value,
    rules: opts.orphans ? { orphans: opts.orphans } : undefined,
  }

  map = new coreMod.SeatMap(host.value, mapOptions)
  currentChart = chart

  map.on('change', ({ selected, areas, removed, reason }) => {
    const summary: Record<string, unknown> = { selected: selected.map(s => s.id) }
    if (areas && Object.keys(areas).length) summary.areas = areas
    if (removed?.length) summary.removed = removed.map(s => s.id)
    if (reason) summary.reason = reason
    pushEvent('change', summary)
  })
  map.on('click', ({ seat, status }) => {
    pushEvent('click', { seat: seat.id, status })
  })
  map.on('submit', ({ selected, areas, total, ticketTypes }) => {
    const summary: Record<string, unknown> = {
      seats: selected.map(s => s.id),
      total,
    }
    if (areas && Object.keys(areas).length) summary.areas = areas
    if (Object.keys(ticketTypes).length) summary.ticketTypes = ticketTypes
    pushEvent('submit', summary)
  })
  map.on('limit', ({ max, category, seat }) => {
    pushEvent('limit', { max, ...(category ? { category } : {}), seat: seat.id })
  })
  map.on('issue', ({ issues }) => {
    pushEvent('issue', {
      issues: issues.map(i => ({ code: i.code, level: i.level, seats: i.seatIds })),
    })
  })
}

async function selectPreset(key: PresetKey) {
  activePreset.value = key
  bestStatus.value = ''
  const chart = getPreset(key).chart()
  jsonText.value = JSON.stringify(chart, null, 2)
  jsonErrors.value = []
  await mountMap(chart, false)
}

function onJsonInput(value: string) {
  jsonText.value = value
  clearTimeout(jsonTimer)
  jsonTimer = setTimeout(() => {
    if (!coreMod) return
    let parsed: unknown
    try {
      parsed = JSON.parse(value)
    }
    catch (err) {
      jsonErrors.value = [{
        path: 'json',
        message: err instanceof Error ? err.message : 'Invalid JSON syntax',
      }]
      return
    }
    const errs = coreMod.validateChart(parsed)
    jsonErrors.value = errs
    if (errs.length === 0) {
      void mountMap(parsed as Chart, false)
    }
  }, 220)
}

async function runBestAvailable() {
  if (!map) return
  bestStatus.value = ''
  const result = await map.bestAvailable(2)
  if (!result) {
    bestStatus.value = 'No 2 available places found.'
    map.notify('No 2 available places found.')
    return
  }
  bestStatus.value = `Picked ${result.seats.join(', ')}${result.together ? ' (together)' : ' (nearest)'}`
}

async function resetPlayground() {
  bestStatus.value = ''
  events.value = []
  const chart = getPreset(activePreset.value).chart()
  jsonText.value = JSON.stringify(chart, null, 2)
  jsonErrors.value = []
  await mountMap(chart, false)
}

async function copyJson() {
  try {
    await navigator.clipboard.writeText(jsonText.value)
    copied.value = true
    setTimeout(() => { copied.value = false }, 1800)
  }
  catch {}
}

watch(
  () => ({ ...opts }),
  () => {
    if (mounted && currentChart) {
      void mountMap(currentChart, true)
    }
  },
)

onMounted(async () => {
  coreMod = await import('@seatjs/core')
  mounted = true
  await selectPreset(activePreset.value)
})

onBeforeUnmount(() => {
  clearTimeout(jsonTimer)
  destroyMap()
})
</script>

<template>
  <section class="pg-page">
    <div class="pg-top">
      <div class="pg-head">
        <div class="pg-title">
          <h1>Playground</h1>
          <span class="pg-hint">Live <code>@seatjs/core</code> sandbox</span>
        </div>
        <div class="pg-presets" role="group" aria-label="Venue presets">
          <button
            v-for="p in presets"
            :key="p.key"
            type="button"
            class="pg-pill"
            :class="{ active: activePreset === p.key }"
            :title="p.hint"
            :aria-pressed="activePreset === p.key"
            @click="selectPreset(p.key)"
          >
            {{ p.label }}
          </button>
        </div>
        <div class="pg-actions">
          <button type="button" class="pg-btn primary" @click="runBestAvailable">Best available (2)</button>
          <button type="button" class="pg-btn" @click="resetPlayground">Reset</button>
        </div>
      </div>

      <div class="pg-controls" aria-label="Feature toggles">
        <label class="pg-check">
          <input v-model="opts.popover" type="checkbox">
          <span>popover</span>
        </label>
        <label class="pg-check">
          <input v-model="opts.legend" type="checkbox">
          <span>legend</span>
        </label>
        <label class="pg-check">
          <input v-model="opts.cart" type="checkbox">
          <span>cart</span>
        </label>
        <label class="pg-check">
          <input v-model="opts.minimap" type="checkbox">
          <span>minimap</span>
        </label>
        <label class="pg-check">
          <input v-model="opts.controls" type="checkbox">
          <span>controls</span>
        </label>
        <label class="pg-check">
          <input v-model="opts.view3d" type="checkbox">
          <span>3D view</span>
        </label>

        <span class="pg-sep" aria-hidden="true" />

        <label class="pg-select">
          <span>mode</span>
          <select v-model="opts.mode">
            <option value="buyer">buyer</option>
            <option value="admin">admin</option>
          </select>
        </label>

        <label class="pg-select">
          <span>locale</span>
          <select v-model="opts.locale">
            <option value="en">en</option>
            <option value="ne">ne (दे)</option>
          </select>
        </label>

        <label class="pg-select">
          <span>rules.orphans</span>
          <select v-model="opts.orphans">
            <option :value="false">false</option>
            <option value="warn">warn</option>
            <option value="block">block</option>
          </select>
        </label>

        <span v-if="bestStatus" class="pg-status" aria-live="polite">{{ bestStatus }}</span>
      </div>
    </div>

    <div class="pg-grid">
      <div class="pg-stage">
        <div ref="host" class="pg-map-host" aria-label="Interactive seatjs playground map" />
      </div>

      <aside class="pg-side">
        <section class="pg-panel pg-json-panel" aria-label="Chart JSON editor">
          <div class="pg-panel-head">
            <div class="pg-panel-title">
              <h2>Chart JSON</h2>
              <span
                class="pg-badge"
                :class="jsonErrors.length ? 'err' : 'ok'"
                aria-live="polite"
              >
                {{ jsonErrors.length ? `${jsonErrors.length} error${jsonErrors.length === 1 ? '' : 's'}` : 'Valid' }}
              </span>
            </div>
            <button type="button" class="pg-btn small" @click="copyJson">
              {{ copied ? 'Copied' : 'Copy JSON' }}
            </button>
          </div>

          <textarea
            class="pg-editor"
            :value="jsonText"
            spellcheck="false"
            aria-label="Editable Chart JSON"
            @input="onJsonInput(($event.target as HTMLTextAreaElement).value)"
          />

          <ul v-if="jsonErrors.length" class="pg-errors" role="alert">
            <li v-for="(err, idx) in jsonErrors" :key="idx">
              <code v-if="err.path">{{ err.path }}</code>
              <span>{{ err.message }}</span>
            </li>
          </ul>
        </section>

        <section class="pg-panel pg-log-panel" aria-label="Live event log">
          <div class="pg-panel-head">
            <div class="pg-panel-title">
              <h2>Event Log</h2>
              <span class="pg-count">{{ events.length }}</span>
            </div>
            <button type="button" class="pg-btn small" :disabled="!events.length" @click="events = []">
              Clear
            </button>
          </div>

          <div class="pg-log" aria-live="polite">
            <p v-if="!events.length" class="pg-log-empty">
              Interact with the map to see <code>change</code>, <code>click</code>, <code>submit</code>, <code>limit</code>, and <code>issue</code> events.
            </p>
            <div v-for="entry in events" :key="entry.id" class="pg-log-row">
              <span class="pg-log-time">{{ entry.time }}</span>
              <span class="pg-log-type" :data-type="entry.type">{{ entry.type }}</span>
              <code class="pg-log-payload">{{ entry.payload }}</code>
            </div>
          </div>
        </section>
      </aside>
    </div>
  </section>
</template>

<style scoped>
.pg-page {
  display: flex;
  flex-direction: column;
}
.pg-top {
  border-bottom: 1px solid var(--border);
  background: var(--bg);
}
.pg-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 10px 16px;
}
.pg-title {
  display: flex;
  align-items: baseline;
  gap: 10px;
}
.pg-title h1 {
  margin: 0;
  font-size: 16px;
  line-height: 1.2;
}
.pg-hint {
  font-size: 12.5px;
  color: var(--muted);
}
.pg-hint code {
  font-family: var(--mono);
  font-size: 0.92em;
}
.pg-presets {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.pg-pill {
  height: 30px;
  padding: 0 11px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--bg);
  color: var(--fg);
  font: 500 13px/1 var(--font);
  cursor: pointer;
}
.pg-pill:hover {
  background: var(--bg-soft);
}
.pg-pill.active {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--accent-fg);
}
.pg-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}
.pg-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 30px;
  padding: 0 11px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--bg);
  color: var(--fg);
  font: 600 12.5px/1 var(--font);
  cursor: pointer;
  white-space: nowrap;
}
.pg-btn:hover:not(:disabled) {
  background: var(--bg-soft);
}
.pg-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.pg-btn.primary {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--accent-fg);
}
.pg-btn.primary:hover {
  background: var(--accent);
  filter: brightness(1.06);
}
.pg-btn.small {
  height: 26px;
  padding: 0 9px;
  font-size: 12px;
}
.pg-controls {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  padding: 8px 16px;
  border-top: 1px solid var(--border);
  background: var(--bg-soft);
  font-size: 13px;
}
.pg-check {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  cursor: pointer;
  user-select: none;
  font-family: var(--mono);
  font-size: 12px;
}
.pg-check input {
  margin: 0;
  accent-color: var(--accent);
}
.pg-sep {
  width: 1px;
  height: 18px;
  background: var(--border);
}
.pg-select {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-family: var(--mono);
  font-size: 12px;
  color: var(--muted);
}
.pg-select select {
  height: 26px;
  padding: 0 6px;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--bg);
  color: var(--fg);
  font: 500 12px var(--mono);
}
.pg-status {
  margin-inline-start: auto;
  font-size: 12px;
  color: var(--accent);
  font-weight: 600;
}
.pg-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 400px;
  min-height: max(580px, calc(100vh - 175px));
  border-bottom: 1px solid var(--border);
}
.pg-stage {
  min-width: 0;
  padding: 12px 16px;
  background: var(--bg);
  overflow: auto;
}
.pg-map-host {
  min-height: 540px;
  --seatjs-max-width: 100%;
}
.pg-side {
  display: flex;
  flex-direction: column;
  min-width: 0;
  border-inline-start: 1px solid var(--border);
  background: var(--bg-soft);
}
.pg-panel {
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.pg-json-panel {
  flex: 1 1 58%;
  border-bottom: 1px solid var(--border);
}
.pg-log-panel {
  flex: 1 1 42%;
}
.pg-panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--border);
  background: var(--bg);
}
.pg-panel-title {
  display: flex;
  align-items: center;
  gap: 8px;
}
.pg-panel-title h2 {
  margin: 0;
  font-size: 13px;
  font-weight: 700;
}
.pg-badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 7px;
  border-radius: 999px;
  font: 600 11px/1.2 var(--mono);
}
.pg-badge.ok {
  background: color-mix(in srgb, var(--accent) 16%, transparent);
  color: var(--accent);
}
.pg-badge.err {
  background: color-mix(in srgb, #dc2626 16%, transparent);
  color: light-dark(#b91c1c, #f87171);
}
.pg-count {
  font: 600 11px/1 var(--mono);
  color: var(--muted);
}
.pg-editor {
  flex: 1;
  width: 100%;
  min-height: 240px;
  padding: 10px 12px;
  border: 0;
  resize: none;
  background: var(--bg-soft);
  color: var(--fg);
  font: 12px/1.5 var(--mono);
  tab-size: 2;
}
.pg-editor:focus {
  outline: none;
}
.pg-errors {
  margin: 0;
  padding: 8px 12px;
  list-style: none;
  max-height: 130px;
  overflow: auto;
  border-top: 1px solid var(--border);
  background: color-mix(in srgb, #dc2626 8%, var(--bg));
  font-size: 12px;
  color: light-dark(#991b1b, #fca5a5);
}
.pg-errors li {
  display: flex;
  gap: 6px;
  align-items: baseline;
  margin: 2px 0;
}
.pg-errors code {
  font-family: var(--mono);
  font-size: 11px;
  padding: 1px 4px;
  border-radius: 4px;
  background: color-mix(in srgb, #dc2626 15%, transparent);
  flex-shrink: 0;
}
.pg-log {
  flex: 1;
  min-height: 180px;
  max-height: 320px;
  overflow: auto;
  padding: 8px 12px;
  font-size: 12px;
}
.pg-log-empty {
  margin: 4px 0;
  color: var(--muted);
  font-size: 12.5px;
}
.pg-log-empty code {
  font-family: var(--mono);
  font-size: 11.5px;
}
.pg-log-row {
  display: flex;
  align-items: baseline;
  gap: 6px;
  padding: 4px 0;
  border-bottom: 1px dashed var(--border);
}
.pg-log-row:last-child {
  border-bottom: 0;
}
.pg-log-time {
  font: 11px var(--mono);
  color: var(--muted);
  flex-shrink: 0;
}
.pg-log-type {
  font: 700 10.5px/1.2 var(--mono);
  padding: 1px 5px;
  border-radius: 4px;
  text-transform: uppercase;
  flex-shrink: 0;
  background: var(--bg);
  border: 1px solid var(--border);
}
.pg-log-type[data-type='change'] { color: var(--accent); }
.pg-log-type[data-type='submit'] { color: light-dark(#15803d, #4ade80); }
.pg-log-type[data-type='limit'],
.pg-log-type[data-type='issue'] { color: light-dark(#b45309, #fbbf24); }
.pg-log-payload {
  font: 11.5px/1.4 var(--mono);
  color: var(--fg);
  word-break: break-word;
}
@media (max-width: 1040px) {
  .pg-grid {
    grid-template-columns: 1fr;
  }
  .pg-side {
    border-inline-start: 0;
    border-top: 1px solid var(--border);
  }
  .pg-editor {
    min-height: 220px;
  }
}
@media (max-width: 640px) {
  .pg-hint {
    display: none;
  }
  .pg-status {
    margin-inline-start: 0;
    width: 100%;
  }
}
</style>
