import type { Point } from '../chart';
import type { SeatMap } from '../seatmap';

const CSS = `
.seatjs-admin{position:absolute;inset-block-start:8px;inset-inline-end:8px;display:flex;align-items:center;gap:4px;padding:4px;border:1px solid var(--seatjs-control-border,light-dark(#cbd5e1,#475569));border-radius:8px;background:var(--seatjs-control-bg,light-dark(#fff,#1e293b));color:var(--seatjs-control-text,light-dark(#0f172a,#f8fafc));box-shadow:0 1px 3px rgb(0 0 0/.1);font-size:12px}
.seatjs-overlay:has(.seatjs-controls) .seatjs-admin{inset-inline-end:48px}
.seatjs-admin button,.seatjs-admin select{block-size:28px;padding-inline:8px;border:1px solid var(--seatjs-control-border,light-dark(#cbd5e1,#475569));border-radius:6px;background:transparent;color:inherit;font:600 12px/1 inherit;cursor:pointer}
.seatjs-admin button:hover,.seatjs-admin select:hover{background:var(--seatjs-control-hover,light-dark(#f1f5f9,#334155))}
.seatjs-admin button[aria-pressed=true]{background:var(--seatjs-active-bg,light-dark(#0f172a,#f8fafc));color:var(--seatjs-active-text,light-dark(#fff,#0f172a));border-color:transparent}
.seatjs-admin button:focus-visible,.seatjs-admin select:focus-visible{outline:2px solid var(--seatjs-focus,light-dark(#0f172a,#f8fafc));outline-offset:2px}
.seatjs[data-mode=admin] .seatjs-row{cursor:pointer}
.seatjs[data-lasso] .seatjs-viewport{cursor:crosshair}
.seatjs-lasso{fill:var(--seatjs-primary,light-dark(#0f172a,#38bdf8));fill-opacity:.14;stroke:var(--seatjs-primary,light-dark(#0f172a,#38bdf8));stroke-width:1.5;stroke-dasharray:4 3;vector-effect:non-scaling-stroke;pointer-events:none}
`;

/**
 * Box-office admin toolbar: lasso selection (toggle or Shift+drag, Alt to remove),
 * section select dropdown, row-label click selection, and clear button.
 */
export function mount(map: SeatMap): () => void {
  const doc = map.root.ownerDocument;
  if (!doc.getElementById('seatjs-admin-style')) {
    const s = doc.createElement('style');
    s.id = 'seatjs-admin-style';
    s.textContent = CSS;
    doc.head.appendChild(s);
  }

  const viewport = map.root.querySelector<HTMLElement>('.seatjs-viewport')!;
  const svg = map.root.querySelector<SVGSVGElement>('.seatjs-svg')!;

  const bar = doc.createElement('div');
  bar.className = 'seatjs-admin';
  bar.setAttribute('role', 'toolbar');

  let lasso = false;
  const lassoBtn = doc.createElement('button');
  lassoBtn.type = 'button';
  lassoBtn.className = 'seatjs-admin-lasso';
  lassoBtn.setAttribute('aria-pressed', 'false');
  lassoBtn.textContent = map.strings.lasso;
  lassoBtn.addEventListener('click', () => {
    lasso = !lasso;
    lassoBtn.setAttribute('aria-pressed', String(lasso));
    map.root.toggleAttribute('data-lasso', lasso);
  });
  bar.append(lassoBtn);

  let secSelect: HTMLSelectElement | null = null;
  const fillSections = () => {
    if (!secSelect) return;
    const floor = map.activeFloor;
    const seen = new Set<string>();
    secSelect.replaceChildren();
    const def = doc.createElement('option');
    def.value = '';
    def.textContent = map.strings.selectSection;
    secSelect.append(def);
    for (const sec of map.expanded.sections) {
      if ((floor != null && sec.floor !== undefined && sec.floor !== floor) || !sec.label || seen.has(sec.label)) continue;
      seen.add(sec.label);
      const opt = doc.createElement('option');
      opt.value = sec.label;
      opt.textContent = sec.label;
      secSelect.append(opt);
    }
  };
  if (map.expanded.sections.length > 0) {
    secSelect = doc.createElement('select');
    secSelect.className = 'seatjs-admin-sec';
    secSelect.setAttribute('aria-label', map.strings.selectSection);
    secSelect.addEventListener('change', () => {
      if (!secSelect?.value) return;
      map.selectSection(secSelect.value);
      secSelect.value = '';
    });
    fillSections();
    bar.append(secSelect);
  }

  const clearBtn = doc.createElement('button');
  clearBtn.type = 'button';
  clearBtn.className = 'seatjs-admin-clear';
  clearBtn.textContent = map.strings.clearSelection;
  clearBtn.addEventListener('click', () => map.clear());
  bar.append(clearBtn);

  const rect = doc.createElementNS('http://www.w3.org/2000/svg', 'rect');
  rect.setAttribute('class', 'seatjs-lasso');
  rect.setAttribute('hidden', '');
  svg.append(rect);

  let start: Point | null = null;
  let alt = false;

  const paintRect = (a: Point, b: Point) => {
    rect.setAttribute('x', String(Math.min(a.x, b.x)));
    rect.setAttribute('y', String(Math.min(a.y, b.y)));
    rect.setAttribute('width', String(Math.abs(b.x - a.x)));
    rect.setAttribute('height', String(Math.abs(b.y - a.y)));
    rect.removeAttribute('hidden');
  };

  const onDown = (e: PointerEvent) => {
    if (e.button !== 0 || (!lasso && !e.shiftKey)) return;
    e.stopPropagation();
    e.preventDefault();
    start = map.screenToChart(e.clientX, e.clientY);
    alt = e.altKey;
    paintRect(start, start);
  };

  const onMove = (e: PointerEvent) => {
    if (!start) return;
    paintRect(start, map.screenToChart(e.clientX, e.clientY));
  };

  const finish = (e?: PointerEvent) => {
    if (!start) return;
    const a = start;
    start = null;
    rect.setAttribute('hidden', '');
    if (!e) return;
    const b = map.screenToChart(e.clientX, e.clientY);
    const x0 = Math.min(a.x, b.x);
    const x1 = Math.max(a.x, b.x);
    const y0 = Math.min(a.y, b.y);
    const y1 = Math.max(a.y, b.y);
    const floor = map.activeFloor;
    const ids = map.expanded.seats
      .filter((s) => (floor == null || s.floor === undefined || s.floor === floor) && s.x >= x0 && s.x <= x1 && s.y >= y0 && s.y <= y1)
      .map((s) => s.id);
    if (ids.length) map.selectMany(ids, alt || e.altKey ? 'remove' : 'add');
  };

  const onCancel = () => finish();

  const onSvgClick = (e: MouseEvent) => {
    const rowEl = (e.target as Element | null)?.closest?.('.seatjs-row') as SVGTextElement | null;
    if (!rowEl?.dataset.row) return;
    map.selectRow(rowEl.dataset.row, rowEl.dataset.section);
  };

  viewport.addEventListener('pointerdown', onDown, true);
  doc.addEventListener('pointermove', onMove);
  doc.addEventListener('pointerup', finish);
  doc.addEventListener('pointercancel', onCancel);
  svg.addEventListener('click', onSvgClick);
  const offFloor = map.on('floor', fillSections);
  map.overlay.append(bar);

  return () => {
    offFloor();
    viewport.removeEventListener('pointerdown', onDown, true);
    doc.removeEventListener('pointermove', onMove);
    doc.removeEventListener('pointerup', finish);
    doc.removeEventListener('pointercancel', onCancel);
    svg.removeEventListener('click', onSvgClick);
    delete map.root.dataset.lasso;
    rect.remove();
    bar.remove();
  };
}
