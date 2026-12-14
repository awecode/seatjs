import { esc } from '../chart';
import type { Issue } from '../rules';
import type { SeatMap } from '../seatmap';
import type { SeatStrings } from '../strings';

export interface CartOptions {
  /** `'auto'` uses side panel at >= 1024px and sticky bottom bar below. @default 'auto' */
  position?: 'auto' | 'bottom' | 'side';
  /** Override the Continue button text. */
  submitLabel?: string;
}

const CSS = `
.seatjs[data-cart=side]{display:grid;grid-template-columns:minmax(0,1fr) 320px;gap:16px;align-items:start}
.seatjs[data-cart=side] .seatjs-legend{grid-column:1/-1}
.seatjs-cart{box-sizing:border-box;color:var(--seatjs-text,light-dark(#0f172a,#f8fafc));font-size:14px}
.seatjs-cart[data-pos=side]{position:sticky;inset-block-start:16px;inline-size:320px;padding:16px;border:1px solid var(--seatjs-border,light-dark(#cbd5e1,#475569));border-radius:10px;background:var(--seatjs-surface,light-dark(#fff,#1e293b))}
.seatjs-cart[data-pos=bottom]{position:sticky;inset-block-end:0;z-index:10;margin-block-start:8px;border:1px solid var(--seatjs-border,light-dark(#cbd5e1,#475569));border-radius:12px 12px 0 0;background:var(--seatjs-surface,light-dark(#fff,#1e293b));box-shadow:0 -4px 16px rgb(0 0 0/.12);padding-block-end:env(safe-area-inset-bottom,0px)}
.seatjs-cart-bar{display:flex;align-items:center;justify-content:space-between;gap:12px;min-block-size:64px;padding-inline:14px;padding-block:8px;box-sizing:border-box}
.seatjs-cart[data-pos=side] .seatjs-cart-bar{display:none}
.seatjs-cart-toggle{display:flex;flex-direction:column;align-items:flex-start;min-inline-size:0;flex:1;padding:4px 0;border:none;background:transparent;color:inherit;font:inherit;text-align:start;cursor:pointer}
.seatjs-cart-toggle b{font-size:15px}
.seatjs-cart-seats{max-inline-size:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;color:var(--seatjs-muted,light-dark(#475569,#94a3b8))}
.seatjs-cart-body{display:flex;flex-direction:column;gap:12px}
.seatjs-cart[data-pos=bottom] .seatjs-cart-body{max-block-size:70vh;overflow-y:auto;padding:12px 14px 4px;border-block-end:1px solid var(--seatjs-border,light-dark(#e2e8f0,#334155))}
.seatjs-cart[data-pos=bottom]:not([data-expanded]) .seatjs-cart-body{display:none}
.seatjs-cart-chips{display:flex;flex-wrap:wrap;gap:6px}
.seatjs-cart-chip{display:inline-flex;align-items:center;gap:6px;min-block-size:44px;padding-inline:10px 4px;border:1px solid var(--seatjs-border,light-dark(#cbd5e1,#475569));border-radius:999px;background:var(--seatjs-bg,light-dark(#f8fafc,#0f172a));font-size:13px}
.seatjs-cart-rm{display:grid;place-items:center;inline-size:32px;block-size:32px;padding:0;border:none;border-radius:999px;background:transparent;color:inherit;font-size:16px;cursor:pointer}
.seatjs-cart-rm:hover{background:var(--seatjs-control-hover,light-dark(#e2e8f0,#334155))}
.seatjs-cart-subs{display:flex;flex-direction:column;gap:4px;font-size:13px;color:var(--seatjs-muted,light-dark(#475569,#94a3b8))}
.seatjs-cart-row{display:flex;justify-content:space-between;align-items:center;gap:8px}
.seatjs-cart-total{display:flex;justify-content:space-between;align-items:center;padding-block-start:8px;border-block-start:1px solid var(--seatjs-border,light-dark(#e2e8f0,#334155));font-weight:700;font-size:15px}
.seatjs-cart-empty{color:var(--seatjs-muted,light-dark(#475569,#94a3b8));font-size:13px}
.seatjs-cart-issues{display:flex;flex-direction:column;gap:4px;padding:6px 14px 0;color:var(--seatjs-danger,light-dark(#b91c1c,#f87171));font-size:12px}
.seatjs-cart[data-pos=side] .seatjs-cart-issues{padding:0}
.seatjs-cart-issues:empty{display:none}
.seatjs-cart-submit{min-inline-size:120px;min-block-size:48px;padding-inline:16px;border:none;border-radius:8px;background:var(--seatjs-primary,light-dark(#0f172a,#f8fafc));color:var(--seatjs-on-primary,light-dark(#fff,#0f172a));font:inherit;font-weight:600;cursor:pointer}
.seatjs-cart[data-pos=side] .seatjs-cart-submit{inline-size:100%}
.seatjs-cart-submit:disabled{opacity:.45;cursor:not-allowed}
.seatjs-cart-submit:focus-visible,.seatjs-cart-rm:focus-visible,.seatjs-cart-toggle:focus-visible{outline:2px solid var(--seatjs-focus,light-dark(#0f172a,#f8fafc));outline-offset:2px}
`;

function issueText(strings: SeatStrings, issue: Issue): string {
  const key = issue.message.replace(/^issues\./, '');
  return Object.hasOwn(strings.issues, key) ? strings.issues[key as keyof SeatStrings['issues']] : issue.message;
}

/**
 * Selection summary: sticky bottom bar on phones/narrow screens (hidden when empty),
 * or 320px sticky side panel on desktop (>= 1024px). Emits `submit` on Continue.
 */
export function mount(map: SeatMap, options: CartOptions = {}): () => void {
  const doc = map.root.ownerDocument;
  if (!doc.getElementById('seatjs-cart-style')) {
    const s = doc.createElement('style');
    s.id = 'seatjs-cart-style';
    s.textContent = CSS;
    doc.head.appendChild(s);
  }

  const root = doc.createElement('aside');
  root.className = 'seatjs-cart';
  const submitLabel = options.submitLabel ?? map.strings.continue;

  const body = doc.createElement('div');
  body.className = 'seatjs-cart-body';

  const bar = doc.createElement('div');
  bar.className = 'seatjs-cart-bar';

  const toggle = doc.createElement('button');
  toggle.type = 'button';
  toggle.className = 'seatjs-cart-toggle';
  toggle.setAttribute('aria-expanded', 'false');
  toggle.addEventListener('click', () => {
    const open = root.toggleAttribute('data-expanded');
    toggle.setAttribute('aria-expanded', String(open));
  });

  const barSubmit = doc.createElement('button');
  barSubmit.type = 'button';
  barSubmit.className = 'seatjs-cart-submit';
  barSubmit.textContent = submitLabel;
  barSubmit.addEventListener('click', () => map.emitSubmit());

  const sideSubmit = doc.createElement('button');
  sideSubmit.type = 'button';
  sideSubmit.className = 'seatjs-cart-submit';
  sideSubmit.textContent = submitLabel;
  sideSubmit.addEventListener('click', () => map.emitSubmit());

  const live = doc.createElement('div');
  live.className = 'seatjs-sr';
  live.setAttribute('aria-live', 'polite');

  const iss = doc.createElement('div');
  iss.className = 'seatjs-cart-issues';
  iss.setAttribute('role', 'alert');

  bar.append(toggle, barSubmit);
  root.append(body, iss, bar, live);
  map.root.append(root);

  let issues: Issue[] = [];
  let mode: 'bottom' | 'side' = 'bottom';

  const mq = options.position === 'auto' || !options.position
    ? typeof matchMedia === 'function' ? matchMedia('(min-width: 1024px)') : null
    : null;

  const syncMode = () => {
    mode = options.position === 'side' ? 'side' : options.position === 'bottom' ? 'bottom' : mq?.matches ? 'side' : 'bottom';
    root.dataset.pos = mode;
    map.root.dataset.cart = mode;
    render();
  };

  const render = (announce = false) => {
    const st = map.strings;
    const seats = map.selected.map((id) => map.expanded.byId.get(id)!).filter(Boolean);
    const areaEntries = Object.entries(map.selectedAreas).filter(([, qty]) => qty > 0);
    const totalCount = seats.length + areaEntries.reduce((n, [, qty]) => n + qty, 0);
    const total =
      seats.reduce((sum, s) => sum + map.seatPrice(s.id), 0) +
      areaEntries.reduce((sum, [label, qty]) => sum + map.seatPrice(label) * qty, 0);
    const totalFmt = map.formatPrice(total);
    const summary = `${st.seatsCount(totalCount)} · ${totalFmt}`;
    const blocked = totalCount === 0 || issues.some((i) => i.level === 'error');

    root.hidden = mode === 'bottom' && totalCount === 0;
    barSubmit.disabled = sideSubmit.disabled = blocked;

    const names = [...seats.map((s) => map.seatName(s)), ...areaEntries.map(([label, qty]) => `${label} × ${qty}`)];
    toggle.innerHTML = `<b>${esc(summary)}</b><span class="seatjs-cart-seats">${esc(names.join(', '))}</span>`;

    body.replaceChildren();
    if (!totalCount) {
      const empty = doc.createElement('div');
      empty.className = 'seatjs-cart-empty';
      empty.textContent = st.emptyCart;
      body.append(empty);
    } else {
      const chips = doc.createElement('div');
      chips.className = 'seatjs-cart-chips';
      for (const s of seats) {
        const name = map.seatName(s);
        const ttKey = map.getTicketType(s.id);
        const p = map.priceOf(s.id);
        const ttLabel = ttKey && p && 'ticketTypes' in p ? p.ticketTypes.find((t) => t.key === ttKey)?.label : undefined;
        const chip = doc.createElement('span');
        chip.className = 'seatjs-cart-chip';
        chip.innerHTML = `<span>${esc(ttLabel ? `${name} (${ttLabel})` : name)}</span>`;
        const rm = doc.createElement('button');
        rm.type = 'button';
        rm.className = 'seatjs-cart-rm';
        rm.setAttribute('aria-label', st.removeSeat(name));
        rm.textContent = '×';
        rm.addEventListener('click', () => map.deselect(s.id));
        chip.append(rm);
        chips.append(chip);
      }
      for (const [label, qty] of areaEntries) {
        const chip = doc.createElement('span');
        chip.className = 'seatjs-cart-chip';
        chip.innerHTML = `<span>${esc(`${label} × ${qty}`)}</span>`;
        const rm = doc.createElement('button');
        rm.type = 'button';
        rm.className = 'seatjs-cart-rm';
        rm.setAttribute('aria-label', st.removeSeat(label));
        rm.textContent = '×';
        rm.addEventListener('click', () => map.selectArea(label, 0));
        chip.append(rm);
        chips.append(chip);
      }

      const byCat = new Map<string, { label: string; count: number; sum: number }>();
      for (const s of seats) {
        const key = s.category ?? '';
        const entry = byCat.get(key) ?? { label: (key && map.categoryLabel(key)) || st.subtotal, count: 0, sum: 0 };
        entry.count++;
        entry.sum += map.seatPrice(s.id);
        byCat.set(key, entry);
      }
      for (const [label, qty] of areaEntries) {
        const area = map.expanded.areas.find((a) => a.label === label);
        const key = area?.category ?? `area:${label}`;
        const entry = byCat.get(key) ?? { label: (area?.category && map.categoryLabel(area.category)) || label, count: 0, sum: 0 };
        entry.count += qty;
        entry.sum += map.seatPrice(label) * qty;
        byCat.set(key, entry);
      }
      const subs = doc.createElement('div');
      subs.className = 'seatjs-cart-subs';
      for (const { label, count, sum } of byCat.values()) {
        subs.innerHTML += `<div class="seatjs-cart-row"><span>${esc(label)} × ${count}</span><span>${esc(map.formatPrice(sum))}</span></div>`;
      }

      const tot = doc.createElement('div');
      tot.className = 'seatjs-cart-total';
      tot.innerHTML = `<span>${esc(st.total)}</span><span>${esc(totalFmt)}</span>`;

      body.append(chips, subs, tot);
    }

    iss.replaceChildren();
    for (const i of issues) {
      const line = doc.createElement('div');
      line.textContent = `⚠ ${issueText(st, i)}`;
      iss.append(line);
    }
    if (mode === 'side') body.append(iss, sideSubmit);
    else root.insertBefore(iss, bar);

    if (announce) live.textContent = totalCount ? summary : st.emptyCart;
  };

  const offChange = map.on('change', () => render(true));
  const offIssue = map.on('issue', ({ issues: next }) => {
    issues = next;
    render();
  });
  mq?.addEventListener('change', syncMode);
  syncMode();

  return () => {
    offChange();
    offIssue();
    mq?.removeEventListener('change', syncMode);
    delete map.root.dataset.cart;
    root.remove();
  };
}
