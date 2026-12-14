import { num } from '../chart';
import type { SeatMap } from '../seatmap';

const CSS = `
.seatjs-minimap{position:absolute;inset-block-end:8px;inset-inline-start:8px;inline-size:136px;block-size:96px;padding:4px;box-sizing:border-box;border:1px solid var(--seatjs-control-border,light-dark(#cbd5e1,#475569));border-radius:6px;background:var(--seatjs-control-bg,light-dark(rgb(255 255 255/.92),rgb(30 41 59/.92)));box-shadow:0 2px 6px rgb(0 0 0/.12);cursor:crosshair;touch-action:none}
.seatjs-minimap svg{display:block;inline-size:100%;block-size:100%;pointer-events:none}
.seatjs-minimap-sec{fill:var(--seatjs-stage,light-dark(#cbd5e1,#475569));fill-opacity:.75}
.seatjs-minimap-stage{fill:var(--seatjs-muted,light-dark(#94a3b8,#64748b));fill-opacity:.6}
.seatjs-minimap-vp{fill:var(--seatjs-primary,light-dark(#0f172a,#38bdf8));fill-opacity:.14;stroke:var(--seatjs-primary,light-dark(#0f172a,#38bdf8));stroke-width:1.5;vector-effect:non-scaling-stroke}
`;

/**
 * Zoomed-in overview minimap in the bottom-start corner. Click or drag to pan the main map.
 */
export function mount(map: SeatMap): () => void {
  const doc = map.root.ownerDocument;
  if (!doc.getElementById('seatjs-minimap-style')) {
    const s = doc.createElement('style');
    s.id = 'seatjs-minimap-style';
    s.textContent = CSS;
    doc.head.appendChild(s);
  }

  const b = map.expanded.bounds;
  const viewport = map.root.querySelector<HTMLElement>('.seatjs-viewport');
  const box = doc.createElement('div');
  box.className = 'seatjs-minimap';
  box.setAttribute('role', 'region');
  box.setAttribute('aria-label', map.strings.minimapLabel);
  box.innerHTML = `<svg viewBox="${b.x} ${b.y} ${b.width} ${b.height}" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><g class="seatjs-minimap-body"></g><rect class="seatjs-minimap-vp"/></svg>`;

  const svg = box.firstElementChild as SVGSVGElement;
  const body = svg.firstElementChild as SVGGElement;
  const vpRect = svg.lastElementChild as SVGRectElement;

  const drawFloor = () => {
    const floor = map.activeFloor;
    const onFloor = (item: { floor?: string }) => floor == null || item.floor === undefined || item.floor === floor;
    let html = '';
    for (const o of map.chart.objects) {
      if (o.type === 'shape' && o.shape === 'stage' && onFloor(o)) {
        const w = num(o.width);
        const h = num(o.height);
        html += `<rect class="seatjs-minimap-stage" x="${num(o.x) - w / 2}" y="${num(o.y) - h / 2}" width="${w}" height="${h}" rx="3"/>`;
      }
    }
    for (const a of map.expanded.areas) {
      if (!onFloor(a)) continue;
      html += `<rect class="seatjs-minimap-sec" x="${num(a.bounds.x)}" y="${num(a.bounds.y)}" width="${num(a.bounds.width)}" height="${num(a.bounds.height)}" rx="3"/>`;
    }
    for (const sec of map.expanded.sections) {
      if (!onFloor(sec)) continue;
      html += sec.outline?.length
        ? `<polygon class="seatjs-minimap-sec" points="${sec.outline.map((p) => `${num(p.x)},${num(p.y)}`).join(' ')}"/>`
        : `<rect class="seatjs-minimap-sec" x="${num(sec.bounds.x)}" y="${num(sec.bounds.y)}" width="${num(sec.bounds.width)}" height="${num(sec.bounds.height)}" rx="4"/>`;
    }
    body.innerHTML = html;
  };

  const syncView = () => {
    box.hidden = map.scale <= 1.01;
    const v = map.view;
    const W = viewport?.clientWidth || 0;
    const H = viewport?.clientHeight || 0;
    const vw = W && v.k ? W / v.k : b.width / (map.scale || 1);
    const vh = H && v.k ? H / v.k : b.height / (map.scale || 1);
    vpRect.setAttribute('x', String(v.x));
    vpRect.setAttribute('y', String(v.y));
    vpRect.setAttribute('width', String(vw));
    vpRect.setAttribute('height', String(vh));
  };

  const toChart = (e: PointerEvent) => {
    const r = svg.getBoundingClientRect();
    if (!r.width || !r.height) return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    const k = Math.min(r.width / b.width, r.height / b.height);
    const ox = r.left + (r.width - b.width * k) / 2;
    const oy = r.top + (r.height - b.height * k) / 2;
    return { x: b.x + (e.clientX - ox) / k, y: b.y + (e.clientY - oy) / k };
  };

  let dragging = false;
  const onDown = (e: PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    dragging = true;
    box.setPointerCapture?.(e.pointerId);
    map.panTo(toChart(e));
  };
  const onMove = (e: PointerEvent) => {
    if (dragging) map.panTo(toChart(e));
  };
  const onUp = () => {
    dragging = false;
  };

  box.addEventListener('pointerdown', onDown);
  box.addEventListener('pointermove', onMove);
  box.addEventListener('pointerup', onUp);
  box.addEventListener('pointercancel', onUp);

  drawFloor();
  syncView();
  const offZoom = map.on('zoom', syncView);
  const offFloor = map.on('floor', () => {
    drawFloor();
    syncView();
  });
  map.overlay.append(box);

  return () => {
    offZoom();
    offFloor();
    box.removeEventListener('pointerdown', onDown);
    box.removeEventListener('pointermove', onMove);
    box.removeEventListener('pointerup', onUp);
    box.removeEventListener('pointercancel', onUp);
    box.remove();
  };
}
