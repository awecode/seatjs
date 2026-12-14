import { esc, type Seat } from '../chart';
import type { Price, SeatMap, SeatStatus, TicketType } from '../seatmap';

export interface PopoverOptions {
  /** Custom popover body (host-trusted HTML string or element). Return `null` to suppress. */
  render?: (
    seat: Seat,
    ctx: { price?: Price; status: SeatStatus; selected: boolean; ticketType?: string },
  ) => HTMLElement | string | null;
}

const CSS = `
.seatjs-popover{position:absolute;z-index:5;inline-size:260px;box-sizing:border-box;padding:12px;border:1px solid var(--seatjs-border,light-dark(#cbd5e1,#475569));border-radius:10px;background:var(--seatjs-surface,light-dark(#fff,#1e293b));color:var(--seatjs-text,light-dark(#0f172a,#f8fafc));font-size:13px;box-shadow:0 10px 25px rgb(0 0 0/.18);transform:translateY(-100%)}
.seatjs-popover[data-below]{transform:none}
.seatjs-pop-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-block-end:6px}
.seatjs-pop-title{font-weight:700;font-size:15px}
.seatjs-pop-cat{display:flex;align-items:center;gap:6px;color:var(--seatjs-muted,light-dark(#475569,#94a3b8));margin-block-end:8px}
.seatjs-pop-swatch{inline-size:10px;block-size:10px;border-radius:3px;background:currentColor;flex-shrink:0}
.seatjs-pop-close{display:grid;place-items:center;inline-size:28px;block-size:28px;padding:0;border:none;border-radius:6px;background:transparent;color:inherit;font-size:18px;line-height:1;cursor:pointer}
.seatjs-pop-close:hover{background:var(--seatjs-control-hover,light-dark(#f1f5f9,#334155))}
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
.seatjs-pop-btn:focus-visible,.seatjs-pop-close:focus-visible{outline:2px solid var(--seatjs-focus,light-dark(#0f172a,#f8fafc));outline-offset:2px}
.seatjs-backdrop{position:fixed;inset:0;z-index:50;background:rgb(15 23 42/.45);display:flex;align-items:flex-end}
.seatjs-sheet{inline-size:100%;box-sizing:border-box;padding:16px;padding-block-end:calc(16px + env(safe-area-inset-bottom,0px));border-start-start-radius:12px;border-start-end-radius:12px;background:var(--seatjs-surface,light-dark(#fff,#1e293b));color:var(--seatjs-text,light-dark(#0f172a,#f8fafc));box-shadow:0 -8px 24px rgb(0 0 0/.2)}
.seatjs-sheet-handle{inline-size:36px;block-size:4px;margin:0 auto 12px;border-radius:999px;background:var(--seatjs-border,light-dark(#cbd5e1,#475569))}
.seatjs-sheet .seatjs-pop-row{min-block-size:48px}
.seatjs-sheet .seatjs-pop-btn{min-block-size:48px}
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
  if (!doc.getElementById('seatjs-popover-style')) {
    const s = doc.createElement('style');
    s.id = 'seatjs-popover-style';
    s.textContent = CSS;
    doc.head.appendChild(s);
  }

  let activeEl: HTMLElement | null = null;
  let triggerEl: SVGGElement | null = null;

  const close = (refocus = false) => {
    if (!activeEl) return;
    activeEl.remove();
    activeEl = null;
    if (refocus) triggerEl?.focus?.({ preventScroll: true });
    triggerEl = null;
  };

  const buildBody = (seat: Seat, status: SeatStatus, types: TicketType[] | null, price: Price | undefined, sheet: boolean) => {
    const wrap = doc.createElement('div');
    const selected = status === 'selected';
    if (options.render) {
      const custom = options.render(seat, { price, status, selected, ticketType: map.getTicketType(seat.id) });
      if (custom === null) return null;
      if (typeof custom === 'string') wrap.innerHTML = custom;
      else wrap.append(custom);
      return wrap;
    }

    const st = map.strings;
    const name = map.seatName(seat);
    const cat = seat.category !== undefined ? map.categoryLabel(seat.category) : undefined;
    const col = seat.category !== undefined ? map.colorOf(seat.category) : undefined;
    const flags = (['accessible', 'companion', 'restrictedView'] as const).filter((f) => seat[f]);

    let chosen = map.getTicketType(seat.id) ?? types?.[0]?.key;
    wrap.innerHTML =
      (sheet ? '<div class="seatjs-sheet-handle" aria-hidden="true"></div>' : '') +
      `<div class="seatjs-pop-head"><span class="seatjs-pop-title">${esc(name)}</span><button type="button" class="seatjs-pop-close" aria-label="${esc(st.close)}">×</button></div>` +
      (cat ? `<div class="seatjs-pop-cat"><span class="seatjs-pop-swatch"${col ? ` style="color:${esc(col)}"` : ''}></span>${esc(cat)}</div>` : '') +
      (flags.length ? `<div class="seatjs-pop-flags">${flags.map((f) => `<span class="seatjs-pop-flag">${esc(st[f])}</span>`).join('')}</div>` : '');

    wrap.querySelector('.seatjs-pop-close')!.addEventListener('click', () => close(true));

    if (types) {
      const fs = doc.createElement('fieldset');
      fs.className = 'seatjs-pop-types';
      fs.innerHTML = `<legend>${esc(st.chooseTicketType)}</legend>`;
      for (const t of types) {
        const row = doc.createElement('label');
        row.className = 'seatjs-pop-row';
        const checked = t.key === chosen ? ' checked' : '';
        row.innerHTML = `<input type="radio" name="seatjs-tt" value="${esc(t.key)}"${checked}/><span>${esc(t.label)}</span><span class="seatjs-pop-tp">${esc(map.formatPrice(t.price))}</span>`;
        row.querySelector('input')!.addEventListener('change', () => {
          chosen = t.key;
          if (map.status(seat.id) === 'selected') map.setTicketType(seat.id, t.key);
        });
        fs.append(row);
      }
      wrap.append(fs);
    } else if (price) {
      const p = doc.createElement('div');
      p.className = 'seatjs-pop-price';
      p.textContent = map.formatPrice('price' in price ? price.price : price.ticketTypes[0]!.price);
      wrap.append(p);
    }

    if (SELECTABLE.includes(status)) {
      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = 'seatjs-pop-btn';
      btn.textContent = selected ? st.removeSeatAction : st.addSeat;
      if (selected) btn.dataset.remove = '';
      btn.addEventListener('click', () => {
        if (map.status(seat.id) === 'selected') map.deselect(seat.id);
        else map.select(seat.id, chosen);
        close(true);
      });
      wrap.append(btn);
    } else {
      const msg = doc.createElement('div');
      msg.className = 'seatjs-pop-cat';
      msg.textContent = st.takenSeat(name, st.status[status] || status);
      wrap.append(msg);
    }
    return wrap;
  };

  const openSheet = (seat: Seat, status: SeatStatus, types: TicketType[], price: Price | undefined) => {
    const body = buildBody(seat, status, types, price, true);
    if (!body) return;
    const backdrop = doc.createElement('div');
    backdrop.className = 'seatjs-backdrop';
    const sheet = doc.createElement('div');
    sheet.className = 'seatjs-sheet';
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.setAttribute('aria-label', map.seatName(seat));
    sheet.append(body);
    backdrop.append(sheet);
    backdrop.addEventListener('click', (ev) => {
      if (ev.target === backdrop) close(true);
    });
    map.root.append(backdrop);
    activeEl = backdrop;
  };

  const openPopover = (seat: Seat, status: SeatStatus, types: TicketType[] | null, price: Price | undefined, el: SVGGElement | null) => {
    const body = buildBody(seat, status, types, price, false);
    if (!body) return;
    const pop = doc.createElement('div');
    pop.className = 'seatjs-popover';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', map.seatName(seat));
    pop.append(body);
    map.overlay.append(pop);
    if (el) {
      const r = el.getBoundingClientRect();
      const v = map.overlay.getBoundingClientRect();
      const w = pop.offsetWidth || 260;
      const h = pop.offsetHeight || 160;
      const below = r.top - v.top < h + 16;
      const cx = r.left - v.left + r.width / 2;
      pop.style.left = `${Math.min(Math.max(cx - w / 2, 8), Math.max(8, v.width - w - 8))}px`;
      pop.style.top = `${below ? r.bottom - v.top + 8 : r.top - v.top - 8}px`;
      pop.toggleAttribute('data-below', below);
    }
    activeEl = pop;
  };

  const offClick = map.on('click', ({ seat, status, event }) => {
    close();
    const el = (event.target as Element | null)?.closest?.('.seatjs-seat') as SVGGElement | null;
    triggerEl = el;
    const price = map.priceOf(seat.id);
    const types = price && 'ticketTypes' in price && price.ticketTypes.length > 1 ? price.ticketTypes : null;

    if (isPhone(event)) {
      if (!SELECTABLE.includes(status)) {
        map.notify(map.strings.takenSeat(map.seatName(seat), map.strings.status[status] || status), 2000);
        return;
      }
      if (!types) {
        if (status === 'selected') map.deselect(seat.id);
        else map.select(seat.id);
        return;
      }
      openSheet(seat, status, types, price);
      return;
    }
    openPopover(seat, status, types, price, el);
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
    if ((e.target as Element | null)?.closest?.('.seatjs-seat')) return;
    close();
  };
  doc.addEventListener('keydown', onKey);
  doc.addEventListener('pointerdown', onDown);

  return () => {
    close();
    offClick();
    offZoom();
    doc.removeEventListener('keydown', onKey);
    doc.removeEventListener('pointerdown', onDown);
  };
}
