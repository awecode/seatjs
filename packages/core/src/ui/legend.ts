import { esc } from '../chart';
import type { Price, SeatMap } from '../seatmap';

const CSS = `
.seatjs-legend{display:flex;align-items:center;gap:8px;margin-block-end:8px;overflow-x:auto;scrollbar-width:none;-webkit-overflow-scrolling:touch;font-size:13px;color:var(--seatjs-text,light-dark(#0f172a,#f8fafc))}
.seatjs-legend::-webkit-scrollbar{display:none}
.seatjs-legend-chips{display:flex;align-items:center;gap:8px;flex-shrink:0}
.seatjs-chip{display:inline-flex;align-items:center;gap:6px;block-size:36px;padding-inline:12px;border:1px solid var(--seatjs-border,light-dark(#cbd5e1,#475569));border-radius:999px;background:var(--seatjs-surface,light-dark(#fff,#1e293b));color:inherit;font:inherit;white-space:nowrap;cursor:pointer;flex-shrink:0}
.seatjs-chip:hover{background:var(--seatjs-control-hover,light-dark(#f1f5f9,#334155))}
.seatjs-chip:focus-visible{outline:2px solid var(--seatjs-focus,light-dark(#0f172a,#f8fafc));outline-offset:2px}
.seatjs-chip[aria-pressed=true]{background:var(--seatjs-active-bg,light-dark(#0f172a,#f8fafc));color:var(--seatjs-active-text,light-dark(#fff,#0f172a));border-color:transparent}
.seatjs-swatch{inline-size:12px;block-size:12px;border-radius:3px;box-sizing:border-box;flex-shrink:0;border:2px solid currentColor}
.seatjs-legend-key{display:flex;align-items:center;gap:10px;margin-inline-start:auto;padding-inline-start:8px;flex-shrink:0;color:var(--seatjs-muted,light-dark(#475569,#94a3b8));font-size:12px}
.seatjs-key-item{display:inline-flex;align-items:center;gap:5px;white-space:nowrap}
.seatjs-key-sel{background:currentColor}
.seatjs-key-held{border-style:dashed}
.seatjs-key-taken{border:none;background:repeating-linear-gradient(45deg,var(--seatjs-taken,light-dark(#cbd5e1,#334155)) 0 3px,var(--seatjs-taken-line,light-dark(#e2e8f0,#475569)) 3px 6px)}
.seatjs-key-icon{inline-size:14px;block-size:14px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.seatjs-key-btn{display:none;margin-inline-start:auto;align-items:center;gap:4px;block-size:36px;padding-inline:10px;border:1px solid var(--seatjs-border,light-dark(#cbd5e1,#475569));border-radius:999px;background:var(--seatjs-surface,light-dark(#fff,#1e293b));color:inherit;font:inherit;font-size:12px;white-space:nowrap;cursor:pointer;flex-shrink:0}
.seatjs-key-btn:focus-visible{outline:2px solid var(--seatjs-focus,light-dark(#0f172a,#f8fafc));outline-offset:2px}
.seatjs-legend[data-compact]{flex-wrap:wrap;overflow-x:visible}
.seatjs-legend[data-compact] .seatjs-legend-chips{overflow-x:auto;max-inline-size:calc(100% - 80px);scrollbar-width:none}
.seatjs-legend[data-compact] .seatjs-key-btn{display:inline-flex}
.seatjs-legend[data-compact] .seatjs-legend-key{flex-basis:100%;flex-wrap:wrap;margin-inline-start:0;padding-inline-start:0;padding-block:4px}
.seatjs-legend[data-compact]:not([data-key-open]) .seatjs-legend-key{display:none}
`;

const WHEELCHAIR = '<svg class="seatjs-key-icon" viewBox="0 0 16 16" aria-hidden="true"><circle cx="9" cy="3" r="1.4"/><path d="M8.5 6.5h3M8.5 6.5l-.5 3.5h3.5l1 3M6.5 8.5a3.2 3.2 0 1 0 3.2 4"/></svg>';

function priceText(map: SeatMap, p: Price | undefined): string {
  if (!p) return '';
  if ('price' in p) return map.formatPrice(p.price);
  if (!p.ticketTypes.length) return '';
  return map.strings.priceFrom(map.formatPrice(Math.min(...p.ticketTypes.map((t) => t.price))));
}

/**
 * Horizontally scrollable category filter chips + trailing status key above the map.
 * Under 400px container width, the status key collapses behind an `ⓘ Key` toggle button.
 */
export function mount(map: SeatMap): () => void {
  const doc = map.root.ownerDocument;
  if (!doc.getElementById('seatjs-legend-style')) {
    const s = doc.createElement('style');
    s.id = 'seatjs-legend-style';
    s.textContent = CSS;
    doc.head.appendChild(s);
  }

  const root = doc.createElement('div');
  root.className = 'seatjs-legend';
  const chips = doc.createElement('div');
  chips.className = 'seatjs-legend-chips';
  chips.setAttribute('role', 'group');

  const buttons = new Map<string, HTMLButtonElement>();
  for (const cat of map.chart.categories ?? []) {
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = 'seatjs-chip';
    b.dataset.category = cat.key;
    b.setAttribute('aria-pressed', String(map.highlighted === cat.key));
    const sw = doc.createElement('span');
    sw.className = 'seatjs-swatch';
    const col = map.colorOf(cat.key);
    if (col) sw.style.color = col;
    b.append(sw);
    const price = priceText(map, map.priceOf(cat.key));
    b.append(price ? `${cat.label} · ${price}` : cat.label);
    b.addEventListener('click', () => map.highlight(map.highlighted === cat.key ? null : cat.key));
    chips.append(b);
    buttons.set(cat.key, b);
  }

  const keyBtn = doc.createElement('button');
  keyBtn.type = 'button';
  keyBtn.className = 'seatjs-key-btn';
  keyBtn.setAttribute('aria-expanded', 'false');
  keyBtn.textContent = `ⓘ ${map.strings.key}`;
  keyBtn.addEventListener('click', () => {
    const open = root.toggleAttribute('data-key-open');
    keyBtn.setAttribute('aria-expanded', String(open));
  });

  const st = map.strings;
  const key = doc.createElement('div');
  key.className = 'seatjs-legend-key';
  key.innerHTML =
    `<span class="seatjs-key-item"><i class="seatjs-swatch"></i>${esc(st.available)}</span>` +
    `<span class="seatjs-key-item"><i class="seatjs-swatch seatjs-key-sel"></i>${esc(st.status.selected)}</span>` +
    `<span class="seatjs-key-item"><i class="seatjs-swatch seatjs-key-taken"></i>${esc(st.status.booked)}</span>` +
    `<span class="seatjs-key-item"><i class="seatjs-swatch seatjs-key-held"></i>${esc(st.status.heldByMe)}</span>` +
    `<span class="seatjs-key-item">${WHEELCHAIR}${esc(st.accessible)}</span>`;

  root.append(chips, keyBtn, key);
  map.root.prepend(root);

  const offHighlight = map.on('highlight', ({ category }) => {
    for (const [k, b] of buttons) b.setAttribute('aria-pressed', String(k === category));
  });

  let ro: ResizeObserver | undefined;
  const checkWidth = () => {
    const w = root.clientWidth;
    if (w > 0) root.toggleAttribute('data-compact', w < 400);
  };
  if (typeof ResizeObserver === 'function') {
    ro = new ResizeObserver(checkWidth);
    ro.observe(root);
  }
  checkWidth();

  return () => {
    offHighlight();
    ro?.disconnect();
    root.remove();
  };
}
