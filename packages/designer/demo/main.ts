import type { Chart } from '@seatjs/core';
import { Designer } from '../src/index';

const KEY = 'seatjs-designer-demo';
const scheme = document.getElementById('scheme') as HTMLSelectElement;
scheme.value = location.hash.slice(1) || 'auto';

const sample: Chart = {
  version: 1,
  name: 'Demo hall',
  categories: [
    { key: 'vip', label: 'VIP' },
    { key: 'std', label: 'Standard' },
  ],
  focalPoint: { x: 0, y: -160 },
  objects: [
    { type: 'shape', shape: 'stage', x: 0, y: -160, width: 360, height: 60 },
    { type: 'section', label: 'Stalls', y: -60, curve: 30, category: 'std', rows: [{ count: 10, category: 'vip' }, { count: 12 }, { count: 14 }, { count: 14 }] },
    { type: 'table', label: 'T1', x: -380, y: 40, seats: 8 },
    { type: 'table', label: 'T2', shape: 'rect', x: 380, y: 40, seats: 6 },
    { type: 'area', label: 'Standing', capacity: 200, x: 0, y: 260, width: 420, height: 90 },
  ],
};

const saved = localStorage.getItem(KEY);
const designer = new Designer(document.getElementById('designer')!, {
  chart: saved ? JSON.parse(saved) : sample,
  colorScheme: scheme.value as 'auto' | 'light' | 'dark',
  onChange: (chart) => localStorage.setItem(KEY, JSON.stringify(chart)),
});
(window as unknown as { designer: Designer }).designer = designer;

scheme.onchange = () => {
  location.hash = scheme.value;
  location.reload();
};

const dlg = document.getElementById('dlg') as HTMLDialogElement;
const out = document.getElementById('out') as HTMLTextAreaElement;
document.getElementById('json')!.onclick = () => {
  out.value = JSON.stringify(designer.getChart(), null, 2);
  dlg.showModal();
};
dlg.onclose = () => {
  if (dlg.returnValue === 'apply') designer.setChart(JSON.parse(out.value));
};
