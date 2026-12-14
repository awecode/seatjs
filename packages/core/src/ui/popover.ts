import { esc, type ExpandedArea, type Seat } from '../chart';
import type { Price, SeatMap, SeatStatus, TicketType } from '../seatmap';

export interface PopoverOptions {
  /** Custom popover body (host-trusted HTML string or element). Return `null` to suppress. */
  render?: (
    seat: Seat,
    ctx: { price?: Price; status: SeatStatus; selected: boolean; ticketType?: string },
  ) => HTMLElement | string | null;
}

const CSS = `
.seatjs-popover,.seatjs-sheet{box-sizing:border-box;background:var(--seatjs-surface,light-dark(#fff,#1e293b));color:var(--seatjs-text,light-dark(#0f172a,#f8fafc))}
.seatjs-popover{position:absolute;z-index:5;inline-size:260px;padding:12px;border:1px solid var(--seatjs-border,light-dark(#cbd5e1,#475569));border-radius:10px;font-size:13px;box-shadow:0 10px 25px rgb(0 0 0/.18);transform:translateY(-100%)}
.seatjs-popover[data-below]{transform:none}
.seatjs-pop-head,.seatjs-pop-stepper{display:flex;align-items:center;justify-content:space-between;gap:8px}
.seatjs-pop-head{margin-block-end:6px}
.seatjs-pop-title,.seatjs-pop-qty{font-weight:700;font-size:15px}
.seatjs-pop-cat{display:flex;align-items:center;gap:6px;color:var(--seatjs-muted,light-dark(#475569,#94a3b8));margin-block-end:8px}
.seatjs-pop-swatch{inline-size:10px;block-size:10px;border-radius:3px;background:currentColor;flex-shrink:0}
.seatjs-pop-close,.seatjs-pop-step{display:grid;place-items:center;padding:0;background:transparent;color:inherit;font:600 18px/1 inherit;cursor:pointer}
.seatjs-pop-close{inline-size:28px;block-size:28px;border:none;border-radius:6px}
.seatjs-pop-step{inline-size:36px;block-size:36px;border:1px solid var(--seatjs-border,light-dark(#cbd5e1,#475569));border-radius:8px}
.seatjs-pop-step:disabled{opacity:.4;cursor:not-allowed}
.seatjs-pop-close:hover,.seatjs-pop-step:hover:not(:disabled){background:var(--seatjs-control-hover,light-dark(#f1f5f9,#334155))}
.seatjs-pop-flags{display:flex;flex-wrap:wrap;gap:4px;margin-block-end:8px}
.seatjs-pop-flag{padding:2px 6px;border-radius:4px;background:var(--seatjs-control-hover,light-dark(#f1f5f9,#334155));font-size:11px}
.seatjs-pop-price{font-weight:600;margin-block-end:10px}
.seatjs-pop-types{display:flex;flex-direction:column;gap:4px;margin:0 0 10px;padding:0;border:none}
.seatjs-pop-types legend{font-size:12px;color:var(--seatjs-muted,light-dark(#475569,#94a3b8));margin-block-end:4px}
.seatjs-pop-row{display:flex;align-items:center;gap:8px;min-block-size:36px;padding-inline:8px;border:1px solid var(--seatjs-border,light-dark(#e2e8f0,#334155));border-radius:8px;cursor:pointer}
.seatjs-pop-row input{margin:0;accent-color:var(--seatjs-primary,light-dark(#0f172a,#38bdf8))}
.seatjs-pop-row .seatjs-pop-tp{margin-inline-start:auto;font-weight:600}
.seatjs-pop-btn{inline-size:100%;min-block-size:38px;padding-inline:12px;border:none;border-radius:8px;background:var(--seatjs-primary,light-dark(#0f172a,#f8fafc));color:var(--seatjs-on-primary,light-dark(#fff,#0f172a));font:inherit;font-weight:600;cursor:pointer}
.seatjs-pop-btn[data-remove]{background:transparent;color:var(--seatjs-danger,light-dark(#b91c1c,#f87171));border:1px solid currentColor}
:is(.seatjs-pop-btn,.seatjs-pop-close,.seatjs-pop-step):focus-visible{outline:2px solid var(--seatjs-focus,light-dark(#0f172a,#f8fafc));outline-offset:2px}
.seatjs-backdrop{position:fixed;inset:0;z-index:50;background:rgb(15 23 42/.45);display:flex;align-items:flex-end}
.seatjs-sheet{inline-size:100%;padding:16px 16px calc(16px + env(safe-area-inset-bottom,0px));border-start-start-radius:12px;border-start-end-radius:12px;box-shadow:0 -8px 24px rgb(0 0 0/.2)}
.seatjs-sheet-handle{inline-size:36px;block-size:4px;margin:0 auto 12px;border-radius:999px;background:var(--seatjs-border,light-dark(#cbd5e1,#475569))}
.seatjs-sheet :is(.seatjs-pop-row,.seatjs-pop-btn){min-block-size:48px}
.seatjs-sheet .seatjs-pop-step{inline-size:44px;block-size:44px}
`;

const SELECTABLE: SeatStatus[] = ['available', 'heldByMe', 'selected'];
const isPhone = (e: MouseEvent) =>
  (e as PointerEvent).pointerType === 'touch' ||
  (typeof matchMedia === 'function' && (matchMedia('(pointer: coarse)').matches || matchMedia('(max-width: 640px)').matches));

/**
 * Seat detail popover on desktop; direct select / ticket-type bottom sheet / 2s taken toast on phones.
 */
export function mount(map: SeatMap, options: PopoverOptions = {}): () => void {
  const doc = map.root.ownerDocument;
  const st = map.strings;
  const mk = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '') => {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    return node;
  };
  if (!doc.getElementById('seatjs-popover-style')) {
    const s = mk('style');
    s.id = 'seatjs-popover-style';
    s.textContent = CSS;
    doc.head.appendChild(s);
  }

  let activeEl: HTMLElement | null = null;
  let triggerEl: SVGGElement | null = null;
  let activeCleanup: (() => void) | null = null;

  const close = (refocus = false) => {
    if (!activeEl) return;
    activeCleanup?.();
    activeCleanup = null;
    activeEl.remove();
    activeEl = null;
    if (refocus) triggerEl?.focus?.({ preventScroll: true });
    triggerEl = null;
  };

  const makeWrap = (title: string, category: string | undefined, sheet: boolean, extra = '') => {
    const wrap = mk('div');
    const cat = category !== undefined ? map.categoryLabel(category) : undefined;
    const col = category !== undefined ? map.colorOf(category) : undefined;
    wrap.innerHTML =
      (sheet ? '<div class="seatjs-sheet-handle" aria-hidden="true"></div>' : '') +
      `<div class="seatjs-pop-head"><span class="seatjs-pop-title">${esc(title)}</span><button type="button" class="seatjs-pop-close" aria-label="${esc(st.close)}">×</button></div>` +
      (cat ? `<div class="seatjs-pop-cat"><span class="seatjs-pop-swatch"${col ? ` style="color:${esc(col)}"` : ''}></span>${esc(cat)}</div>` : '') +
      extra;
    wrap.querySelector('.seatjs-pop-close')!.addEventListener('click', () => close(true));
    return wrap;
  };

  const buildBody = (seat: Seat, status: SeatStatus, types: TicketType[] | null, price: Price | undefined, sheet: boolean) => {
    const selected = status === 'selected';
    if (options.render) {
      const custom = options.render(seat, { price, status, selected, ticketType: map.getTicketType(seat.id) });
      if (custom === null) return null;
      const wrap = mk('div');
      if (typeof custom === 'string') wrap.innerHTML = custom;
      else wrap.append(custom);
      return wrap;
    }

    const name = map.seatName(seat);
    const flags = (['accessible', 'companion', 'restrictedView'] as const).filter((f) => seat[f]);

    let chosen = map.getTicketType(seat.id) ?? types?.[0]?.key;
    const wrap = makeWrap(
      name,
      seat.category,
      sheet,
      flags.length ? `<div class="seatjs-pop-flags">${flags.map((f) => `<span class="seatjs-pop-flag">${esc(st[f])}</span>`).join('')}</div>` : '',
    );

    if (types) {
      const fs = mk('fieldset', 'seatjs-pop-types');
      fs.innerHTML =
        `<legend>${esc(st.chooseTicketType)}</legend>` +
        types
          .map(
            (t) =>
              `<label class="seatjs-pop-row"><input type="radio" name="seatjs-tt" value="${esc(t.key)}"${t.key === chosen ? ' checked' : ''}/><span>${esc(t.label)}</span><span class="seatjs-pop-tp">${esc(map.formatPrice(t.price))}</span></label>`,
          )
          .join('');
      fs.addEventListener('change', (ev) => {
        chosen = (ev.target as HTMLInputElement).value;
        if (map.status(seat.id) === 'selected') map.setTicketType(seat.id, chosen);
      });
      wrap.append(fs);
    } else if (price) {
      const p = mk('div', 'seatjs-pop-price');
      p.textContent = map.formatPrice(map.seatPrice(seat.id));
      wrap.append(p);
    }

    if (SELECTABLE.includes(status)) {
      const btn = mk('button', 'seatjs-pop-btn');
      btn.type = 'button';
      btn.textContent = selected ? st.removeSeatAction : st.addSeat;
      if (selected) btn.dataset.remove = '';
      btn.addEventListener('click', () => {
        if (map.status(seat.id) === 'selected') map.deselect(seat.id);
        else map.select(seat.id, chosen);
        close(true);
      });
      wrap.append(btn);
    } else {
      const msg = mk('div', 'seatjs-pop-cat');
      msg.textContent = st.takenSeat(name, st.status[status] || status);
      wrap.append(msg);
    }
    return wrap;
  };

  const open = (label: string, body: HTMLElement | null, el: SVGGElement | null, sheet: boolean) => {
    if (!body) return;
    const dlg = mk('div', sheet ? 'seatjs-sheet' : 'seatjs-popover');
    dlg.setAttribute('role', 'dialog');
    dlg.setAttribute('aria-label', label);
    dlg.append(body);
    if (sheet) {
      dlg.setAttribute('aria-modal', 'true');
      const bd = mk('div', 'seatjs-backdrop');
      bd.append(dlg);
      bd.addEventListener('click', (ev) => ev.target === bd && close(true));
      map.root.append(bd);
      activeEl = bd;
      return;
    }
    map.overlay.append(dlg);
    if (el) {
      const r = el.getBoundingClientRect();
      const v = map.overlay.getBoundingClientRect();
      const w = dlg.offsetWidth || 260;
      const below = r.top - v.top < (dlg.offsetHeight || 160) + 16;
      dlg.style.left = `${Math.min(Math.max(r.left - v.left + r.width / 2 - w / 2, 8), Math.max(8, v.width - w - 8))}px`;
      dlg.style.top = `${below ? r.bottom - v.top + 8 : r.top - v.top - 8}px`;
      dlg.toggleAttribute('data-below', below);
    }
    activeEl = dlg;
  };

  const buildAreaBody = (area: ExpandedArea, sheet: boolean) => {
    const rem = map.areaRemaining(area.label);
    const wrap = makeWrap(
      area.label,
      area.category,
      sheet,
      `<div class="seatjs-pop-cat">${esc(rem > 0 ? st.availableCount(rem) : st.soldOut)}</div>` +
        (map.priceOf(area.label) ? `<div class="seatjs-pop-price">${esc(map.formatPrice(map.seatPrice(area.label)))}</div>` : '') +
        `<div class="seatjs-pop-stepper"><button type="button" class="seatjs-pop-step" aria-label="${esc(st.removeSeat(area.label))}">−</button><span class="seatjs-pop-qty"></span><button type="button" class="seatjs-pop-step" aria-label="${esc(st.addSeat)}">+</button></div>`,
    );
    const [minus, plus] = wrap.querySelectorAll<HTMLButtonElement>('.seatjs-pop-step');
    const qtyEl = wrap.querySelector('.seatjs-pop-qty')!;
    const qty = () => map.selectedAreas[area.label] ?? 0;
    const sync = () => {
      const cur = qty();
      qtyEl.textContent = String(cur);
      minus!.disabled = cur <= 0;
      plus!.disabled = cur >= map.areaRemaining(area.label);
    };
    minus!.addEventListener('click', () => map.selectArea(area.label, qty() - 1));
    plus!.addEventListener('click', () => map.selectArea(area.label, qty() + 1));
    sync();
    activeCleanup = map.on('change', sync);
    return wrap;
  };

  const svg = map.root.querySelector<SVGSVGElement>('.seatjs-svg');
  const onAreaClick = (e: MouseEvent) => {
    const areaEl = (e.target as Element | null)?.closest?.('[data-area]') as SVGGElement | null;
    const area = areaEl?.dataset.area ? map.expanded.areas.find((a) => a.label === areaEl.dataset.area) : undefined;
    if (!area) return;
    close();
    triggerEl = areaEl;
    const phone = isPhone(e);
    open(area.label, buildAreaBody(area, phone), areaEl, phone);
  };
  svg?.addEventListener('click', onAreaClick);

  const offClick = map.on('click', ({ seat, status, event }) => {
    close();
    const el = (event.target as Element | null)?.closest?.('.seatjs-seat') as SVGGElement | null;
    triggerEl = el;
    const price = map.priceOf(seat.id);
    const types = price && 'ticketTypes' in price && price.ticketTypes.length > 1 ? price.ticketTypes : null;

    if (isPhone(event)) {
      if (!SELECTABLE.includes(status)) {
        map.notify(st.takenSeat(map.seatName(seat), st.status[status] || status), 2000);
        return;
      }
      if (!types) {
        if (status === 'selected') map.deselect(seat.id);
        else map.select(seat.id);
        return;
      }
      open(map.seatName(seat), buildBody(seat, status, types, price, true), el, true);
      return;
    }
    open(map.seatName(seat), buildBody(seat, status, types, price, false), el, false);
  });

  const offZoom = map.on('zoom', () => {
    if (activeEl?.classList.contains('seatjs-popover')) close();
  });

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && activeEl) {
      e.preventDefault();
      close(true);
    }
  };
  const onDown = (e: PointerEvent) => {
    if (!activeEl || activeEl.contains(e.target as Node)) return;
    if ((e.target as Element | null)?.closest?.('.seatjs-seat,[data-area]')) return;
    close();
  };
  doc.addEventListener('keydown', onKey);
  doc.addEventListener('pointerdown', onDown);

  return () => {
    close();
    offClick();
    offZoom();
    svg?.removeEventListener('click', onAreaClick);
    doc.removeEventListener('keydown', onKey);
    doc.removeEventListener('pointerdown', onDown);
  };
}
