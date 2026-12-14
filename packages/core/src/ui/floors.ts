import type { SeatMap } from '../seatmap';

const CSS = `
.seatjs-floors{position:absolute;inset-block-start:8px;inset-inline-start:8px;display:flex;gap:2px;padding:2px;border:1px solid var(--seatjs-control-border,light-dark(#cbd5e1,#475569));border-radius:999px;background:var(--seatjs-control-bg,light-dark(#fff,#1e293b));box-shadow:0 1px 2px rgb(0 0 0/.08)}
.seatjs-floors button{padding:5px 10px;border:none;border-radius:999px;background:transparent;color:var(--seatjs-control-text,light-dark(#0f172a,#f8fafc));font:600 12px/1 inherit;cursor:pointer;white-space:nowrap}
.seatjs-floors button:hover{background:var(--seatjs-control-hover,light-dark(#f1f5f9,#334155))}
.seatjs-floors button[aria-selected=true]{background:var(--seatjs-active-bg,light-dark(#0f172a,#f8fafc));color:var(--seatjs-active-text,light-dark(#fff,#0f172a))}
.seatjs-floors button:focus-visible{outline:2px solid var(--seatjs-focus,light-dark(#0f172a,#f8fafc));outline-offset:2px}
`;

/**
 * Compact floor switcher pills in the top-start corner for multi-floor charts.
 */
export function mount(map: SeatMap): () => void {
  const floors = map.chart.floors;
  if (!floors?.length) return () => {};

  const doc = map.root.ownerDocument;
  if (!doc.getElementById('seatjs-floors-style')) {
    const s = doc.createElement('style');
    s.id = 'seatjs-floors-style';
    s.textContent = CSS;
    doc.head.appendChild(s);
  }

  const bar = doc.createElement('div');
  bar.className = 'seatjs-floors';
  bar.setAttribute('role', 'tablist');
  bar.setAttribute('aria-label', map.strings.floorsLabel);

  const buttons = new Map<string, HTMLButtonElement>();
  for (const f of floors) {
    const b = doc.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'tab');
    b.dataset.floor = f.key;
    b.textContent = f.label;
    b.setAttribute('aria-selected', String(map.activeFloor === f.key));
    b.addEventListener('click', () => map.setFloor(f.key));
    bar.append(b);
    buttons.set(f.key, b);
  }

  const offFloor = map.on('floor', ({ floor }) => {
    for (const [k, b] of buttons) b.setAttribute('aria-selected', String(k === floor));
  });

  map.overlay.append(bar);
  return () => {
    offFloor();
    bar.remove();
  };
}
