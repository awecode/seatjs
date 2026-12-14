import { fromGrid, SeatMap, validateChart, type Chart, type GridPlan, type SeatStatus } from '@seatjs/core';
import { ne } from '@seatjs/core/locales/ne';
import { makeBoxOfficeFixture } from './stadium';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const log = (msg: string) => {
  const el = $('log');
  el.textContent = `${msg}\n${el.textContent}`.slice(0, 4000);
};

// --- Grid hall: the shape of a Thuprai seat plan ------------------------------------------------

const tiers = [
  { id: 1, title: 'VIP', price: 2500, color: '#b45309' },
  { id: 2, title: 'Gold', price: 1500, color: '#1d4ed8' },
  { id: 3, title: 'Silver', price: 800, color: '#047857' },
];
const ROWS = 16;
const COLS = 26;
const plan: GridPlan = {
  rows: ROWS,
  columns: COLS,
  row_spacers: [0, 6, 11],
  column_spacers: [7, 19],
  seats: [],
};
for (let row = 0; row < ROWS; row++) {
  for (let col = 0; col < COLS; col++) {
    // Trim the front corners, as small halls often do.
    if (row < 3 && (col < 3 - row || col > COLS - 4 + row)) continue;
    const letter = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[row];
    plan.seats.push({ index: { row, col }, label: `${letter}${col + 1}`, default_variant_id: row < 5 ? 1 : row < 11 ? 2 : 3 });
  }
}

const gridChart: Chart = {
  ...fromGrid(plan),
  categories: tiers.map((t) => ({ key: String(t.id), label: t.title, color: t.color })),
};
const errors = validateChart(gridChart);
if (errors.length) console.error(errors);

const randomTaken = (n: number) =>
  Object.fromEntries(Array.from({ length: n }, () => [`${Math.floor(Math.random() * ROWS)}-${Math.floor(Math.random() * COLS)}`, 'booked' as SeatStatus]));

const grid = new SeatMap($('grid-map'), {
  chart: gridChart,
  status: randomTaken(60),
  pricing: Object.fromEntries(tiers.map((t) => [String(t.id), { price: t.price }])),
  maxSelected: 10,
  locale: 'en-IN',
  strings: { price: (n) => `Rs ${n}` },
});

const chips = $('grid-chips');
for (const t of tiers) {
  const b = document.createElement('button');
  b.type = 'button';
  b.setAttribute('aria-pressed', 'false');
  b.innerHTML = `<i style="border-color:${t.color}"></i>`;
  b.append(`${t.title} · ${grid.formatPrice(t.price)}`);
  b.onclick = () => {
    const on = b.getAttribute('aria-pressed') !== 'true';
    chips.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', 'false'));
    b.setAttribute('aria-pressed', String(on));
    grid.highlight(on ? String(t.id) : null);
  };
  chips.append(b);
}

grid.on('change', ({ selected }) => {
  const total = selected.reduce((sum, s) => sum + (tiers.find((t) => String(t.id) === s.category)?.price ?? 0), 0);
  $('grid-summary').textContent = selected.length
    ? `${selected.map((s) => `${s.row}${s.label}`).join(', ')} · ${grid.formatPrice(total)}`
    : 'No seats picked.';
  log(`grid change: ${selected.map((s) => s.id).join(', ') || '(none)'}`);
});
grid.on('limit', ({ max }) => log(`grid limit: up to ${max} seats per booking`));
grid.on('ready', () => log('grid ready'));
$('grid-clear').onclick = () => grid.clear();
// What the booking page does every 30s: others' bookings arrive, and picked seats they took drop out.
$('grid-refresh').onclick = () => {
  const taken = { ...randomTaken(10), ...Object.fromEntries(grid.selected.slice(0, 1).map((id) => [id, 'booked' as SeatStatus])) };
  grid.setStatus(taken);
  log(`grid refresh: ${Object.keys(taken).length} seats taken by others`);
};

// --- Curved multi-section hall --------------------------------------------------------------------

const curved: Chart = {
  version: 1,
  categories: [
    { key: 'stalls', label: 'Stalls' },
    { key: 'side', label: 'Side' },
    { key: 'table', label: 'Table' },
  ],
  focalPoint: { x: 0, y: -60 },
  objects: [
    { type: 'shape', shape: 'stage', x: 0, y: -60, width: 360, height: 40 },
    {
      type: 'section',
      label: 'Centre',
      category: 'stalls',
      y: 40,
      curve: 24,
      rows: [12, 13, 14, 15, 16, 17, 18].map((count) => ({ count })),
      rowLabels: { skip: ['I'] },
    },
    {
      type: 'section',
      label: 'Left',
      category: 'side',
      x: -600,
      y: 120,
      rotation: -24,
      rows: [6, 7, 8, 8, 8].map((count) => ({ count, gaps: [4] })),
      seatLabels: { step: 2, start: 1 },
      rowLabelPosition: 'start',
    },
    {
      type: 'section',
      label: 'Right',
      category: 'side',
      x: 600,
      y: 120,
      rotation: 24,
      rows: [6, 7, 8, 8, 8].map((count) => ({ count, gaps: [4] })),
      seatLabels: { step: 2, start: 2 },
      rowLabelPosition: 'end',
    },
    { type: 'table', label: 'T1', x: 0, y: 420, seats: 8, category: 'table' },
    { type: 'text', text: 'LEFT', x: -640, y: 40, size: 14 },
    { type: 'text', text: 'RIGHT', x: 640, y: 40, size: 14 },
  ],
};
const curvedErrors = validateChart(curved);
if (curvedErrors.length) console.error(curvedErrors);

let curvedMap: SeatMap | null = null;
function mountCurved(): void {
  const nepali = $<HTMLInputElement>('ne').checked;
  const keep = curvedMap?.selected ?? [];
  curvedMap?.destroy();
  curvedMap = new SeatMap($('curved-map'), {
    chart: curved,
    status: { 'Centre-A-6': 'booked', 'Centre-A-7': 'booked', 'Centre-B-3': 'held', 'Left-A-1': 'notForSale', 'Centre-C-8': 'heldByMe' },
    selected: keep,
    pricing: {
      stalls: { ticketTypes: [{ key: 'adult', label: 'Adult', price: 1200 }, { key: 'student', label: 'Student', price: 600 }] },
      side: { price: 900 },
      table: { price: 3000 },
      'Centre-A-1': { price: 1500 },
    },
    maxSelected: { total: 8, categories: { table: 4 } },
    rules: { orphans: 'warn' },
    legend: true,
    popover: true,
    cart: true,
    currency: 'NPR',
    locale: nepali ? 'ne-NP' : 'en-IN',
    numerals: nepali ? 'deva' : 'latn',
    strings: nepali ? ne : undefined,
    colorScheme: $<HTMLInputElement>('dark').checked ? 'dark' : undefined,
  });
  curvedMap.on('change', ({ selected }) => log(`curved change: ${selected.map((s) => s.id).join(', ') || '(none)'}`));
  curvedMap.on('limit', ({ max, category }) => log(`curved limit: ${max}${category ? ` for ${category}` : ''}`));
  curvedMap.on('click', ({ seat, status }) => log(`curved click: ${seat.id} (${status})`));
  curvedMap.on('submit', ({ selected, ticketTypes, total }) =>
    log(`curved submit: ${selected.length} seats, total ${curvedMap!.formatPrice(total)}, types ${JSON.stringify(ticketTypes)}`),
  );
}
mountCurved();
$('ne').onchange = mountCurved;
$('dark').onchange = mountCurved;
$<HTMLSelectElement>('zoom-to').onchange = (e) => {
  const v = (e.target as HTMLSelectElement).value;
  if (v) curvedMap?.zoomTo(v);
};

// --- Box-office (Admin mode + Multi-floor) --------------------------------------------------------

const boxOffice = makeBoxOfficeFixture();
const boxOfficeErrors = validateChart(boxOffice.chart);
if (boxOfficeErrors.length) console.error(boxOfficeErrors);

const adminMap = new SeatMap($('admin-map'), {
  chart: boxOffice.chart,
  status: boxOffice.status,
  mode: 'admin',
  minimap: true,
  floors: true,
  pricing: {
    stalls: { price: 1200 },
    vipTable: { price: 2500 },
    ga: { price: 600 },
    balcony: { price: 1000 },
  },
  currency: 'NPR',
  locale: 'en-IN',
});

adminMap.on('change', ({ selected, areas }) => {
  const areaText = Object.entries(areas ?? {})
    .filter(([, q]) => q > 0)
    .map(([k, q]) => `${k} ×${q}`)
    .join(', ');
  const seatText = selected.map((s) => s.id).join(', ');
  $('admin-summary').textContent = [seatText, areaText].filter(Boolean).join(' · ') || 'No seats picked.';
  log(`admin change: ${[seatText, areaText].filter(Boolean).join(' · ') || '(none)'}`);
});
adminMap.on('floor', ({ floor }) => log(`admin floor: ${floor ?? 'all'}`));
$('admin-clear').onclick = () => adminMap.clear();

Object.assign(window, { grid, get curvedMap() { return curvedMap; }, adminMap });
