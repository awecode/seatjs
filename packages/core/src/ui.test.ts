// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Chart } from './chart';
import { SeatMap, type SeatMapOptions } from './seatmap';

const chart: Chart = {
  categories: [
    { key: 'gold', label: 'Gold' },
    { key: 'silver', label: 'Silver' },
  ],
  objects: [
    { type: 'shape', shape: 'stage', y: -60, width: 200, height: 30 },
    {
      type: 'section',
      label: 'N',
      rows: [
        { count: 4, category: 'gold' },
        { count: 4, category: 'silver' },
      ],
    },
  ],
};

const pricing: SeatMapOptions['pricing'] = {
  gold: {
    ticketTypes: [
      { key: 'adult', label: 'Adult', price: 1500 },
      { key: 'student', label: 'Student', price: 900 },
    ],
  },
  silver: { price: 800 },
};

let maps: SeatMap[] = [];
async function make(opts: Partial<SeatMapOptions> = {}) {
  const el = document.createElement('div');
  document.body.append(el);
  const map = new SeatMap(el, { chart, pricing, controls: false, locale: 'en-IN', strings: { price: (n) => `Rs ${n}` }, ...opts });
  maps.push(map);
  await map.ready;
  const seat = (id: string) => map.root.querySelector<SVGGElement>(`[data-id="${id}"]`)!;
  const click = (id: string, init?: MouseEventInit) => seat(id).dispatchEvent(new MouseEvent('click', { bubbles: true, ...init }));
  return { map, seat, click };
}

afterEach(() => {
  maps.forEach((m) => m.destroy());
  maps = [];
});

describe('lazy UI chunks', () => {
  it('mounts no legend, popover or cart DOM nodes when disabled (default)', async () => {
    const { map } = await make();
    expect(map.root.querySelector('.seatjs-legend')).toBeNull();
    expect(map.root.querySelector('.seatjs-popover')).toBeNull();
    expect(map.root.querySelector('.seatjs-sheet')).toBeNull();
    expect(map.root.querySelector('.seatjs-cart')).toBeNull();
  });

  it('legend renders category chips, toggles highlight, and syncs external highlight', async () => {
    const { map, seat } = await make({ legend: true });
    const chips = map.root.querySelectorAll<HTMLButtonElement>('.seatjs-chip');
    expect(chips).toHaveLength(2);
    expect(chips[0]!.textContent).toContain('Gold');
    expect(chips[0]!.textContent).toContain('from Rs 900');
    expect(chips[1]!.textContent).toContain('Silver');
    expect(chips[1]!.textContent).toContain('Rs 800');

    chips[0]!.click();
    expect(chips[0]!.getAttribute('aria-pressed')).toBe('true');
    expect(seat('N-B-1').hasAttribute('data-dim')).toBe(true);

    chips[0]!.click();
    expect(chips[0]!.getAttribute('aria-pressed')).toBe('false');
    expect(seat('N-B-1').hasAttribute('data-dim')).toBe(false);

    map.highlight('silver');
    expect(chips[1]!.getAttribute('aria-pressed')).toBe('true');
    expect(map.root.querySelectorAll('.seatjs-key-item')).toHaveLength(5);
  });

  it('popover opens dialog on desktop click, selects ticket type, and closes on Escape', async () => {
    const { map, seat, click } = await make({ popover: true });
    click('N-A-1');
    const dialog = map.root.querySelector<HTMLElement>('.seatjs-popover[role="dialog"]')!;
    expect(dialog).not.toBeNull();
    expect(dialog.textContent).toContain('N A1');
    expect(dialog.textContent).toContain('Gold');

    const student = dialog.querySelector<HTMLInputElement>('input[value="student"]')!;
    student.checked = true;
    student.dispatchEvent(new Event('change', { bubbles: true }));
    dialog.querySelector<HTMLButtonElement>('.seatjs-pop-btn')!.click();

    expect(map.selected).toEqual(['N-A-1']);
    expect(map.getTicketType('N-A-1')).toBe('student');
    expect(map.seatPrice('N-A-1')).toBe(900);
    expect(map.root.querySelector('.seatjs-popover')).toBeNull();

    // Open again and close on Escape -> focus returns to seat
    click('N-A-1');
    expect(map.root.querySelector('.seatjs-popover')).not.toBeNull();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(map.root.querySelector('.seatjs-popover')).toBeNull();
    expect(document.activeElement).toBe(seat('N-A-1'));
  });

  it('popover handles touch: direct select for single-price, bottom sheet for multi-type, 2s toast for taken', async () => {
    const { map, seat } = await make({ popover: true, status: { 'N-B-2': 'booked' } });
    const touch = (id: string) => {
      const ev = new MouseEvent('click', { bubbles: true });
      Object.defineProperty(ev, 'pointerType', { value: 'touch' });
      seat(id).dispatchEvent(ev);
    };

    // Single-price silver seat selects immediately with no popover/sheet
    touch('N-B-1');
    expect(map.selected).toEqual(['N-B-1']);
    expect(map.root.querySelector('.seatjs-popover, .seatjs-sheet')).toBeNull();

    // Multi-ticket-type gold seat opens bottom sheet
    touch('N-A-1');
    const sheet = map.root.querySelector<HTMLElement>('.seatjs-sheet[role="dialog"]')!;
    expect(sheet).not.toBeNull();
    sheet.querySelector<HTMLButtonElement>('.seatjs-pop-btn')!.click();
    expect(map.selected).toEqual(['N-B-1', 'N-A-1']);

    // Taken seat shows toast
    touch('N-B-2');
    expect(map.root.querySelector('.seatjs-toast')!.textContent).toBe('N B2 is booked');
  });

  it('cart updates totals, removes seats via chip button, blocks on orphan error, and emits submit', async () => {
    const { map } = await make({ cart: { position: 'side' }, rules: { orphans: 'block' } });
    const submit = vi.fn();
    map.on('submit', submit);

    const btn = () => map.root.querySelector<HTMLButtonElement>('.seatjs-cart-submit')!;
    expect(btn().disabled).toBe(true);

    // Selecting N-A-2 leaves N-A-1 as an orphan -> blocking error disables Continue
    map.select('N-A-2', 'student');
    await vi.waitFor(() => expect(map.root.querySelector('.seatjs-cart-issues')!.textContent).toContain('⚠'));
    expect(btn().disabled).toBe(true);

    // Adding N-A-1 resolves the orphan -> Continue enabled
    map.select('N-A-1', 'adult');
    await vi.waitFor(() => expect(btn().disabled).toBe(false));
    expect(map.root.querySelector('.seatjs-cart-total')!.textContent).toContain('Rs 2,400');

    // Clicking Continue emits submit with selected, ticketTypes, total
    btn().click();
    expect(submit).toHaveBeenCalledWith({
      selected: [expect.objectContaining({ id: 'N-A-2' }), expect.objectContaining({ id: 'N-A-1' })],
      ticketTypes: { 'N-A-2': 'student', 'N-A-1': 'adult' },
      total: 2400,
    });

    // Remove N-A-2 via its chip button
    const rm = map.root.querySelector<HTMLButtonElement>('button[aria-label="Remove N A2"]')!;
    rm.click();
    expect(map.selected).toEqual(['N-A-1']);
    expect(map.root.querySelector('.seatjs-cart-total')!.textContent).toContain('Rs 1,500');
  });

  it('minimap stays hidden at scale 1, shows when zoomed, pans on pointerdown/move, and cleans up', async () => {
    const wSpy = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
    const hSpy = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
    try {
      const { map } = await make({ minimap: true });
      const box = map.root.querySelector<HTMLElement>('.seatjs-minimap')!;
      expect(box).not.toBeNull();
      expect(box.hidden).toBe(true);
      expect(box.querySelectorAll('.seatjs-minimap-sec').length).toBeGreaterThan(0);

      map.zoomIn();
      await vi.waitFor(() => expect(box.hidden).toBe(false));
      expect(box.querySelector('.seatjs-minimap-vp')!.getAttribute('width')).not.toBeNull();

      const panSpy = vi.spyOn(map, 'panTo');
      box.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 50, clientY: 50, pointerId: 1 }));
      box.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 80, clientY: 60, pointerId: 1 }));
      box.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: 80, clientY: 60, pointerId: 1 }));
      expect(panSpy).toHaveBeenCalledTimes(2);
    } finally {
      wSpy.mockRestore();
      hSpy.mockRestore();
    }
  });

  it('floors switcher auto-mounts for multi-floor charts, switches floors, and respects floors: false', async () => {
    const multiChart: Chart = {
      floors: [
        { key: 'g', label: 'Ground' },
        { key: 'b', label: 'Balcony' },
      ],
      objects: [
        { type: 'section', label: 'Main', floor: 'g', rows: [{ count: 2 }] },
        { type: 'section', label: 'Upper', floor: 'b', rows: [{ count: 2 }] },
      ],
    };
    const { map } = await make({ chart: multiChart });
    const tabs = map.root.querySelectorAll<HTMLButtonElement>('.seatjs-floors [role="tab"]');
    expect(tabs).toHaveLength(2);
    expect(tabs[0]!.getAttribute('aria-selected')).toBe('true');
    expect(tabs[1]!.getAttribute('aria-selected')).toBe('false');

    tabs[1]!.click();
    expect(map.activeFloor).toBe('b');
    expect(tabs[0]!.getAttribute('aria-selected')).toBe('false');
    expect(tabs[1]!.getAttribute('aria-selected')).toBe('true');

    map.setFloor('g');
    expect(tabs[0]!.getAttribute('aria-selected')).toBe('true');

    const { map: disabled } = await make({ chart: multiChart, floors: false });
    expect(disabled.root.querySelector('.seatjs-floors')).toBeNull();
  });

  it('admin toolbar supports lasso drag, section dropdown, row label click, and clear', async () => {
    const { map } = await make({ mode: 'admin' });
    const bar = map.root.querySelector<HTMLElement>('.seatjs-admin')!;
    expect(bar).not.toBeNull();

    // Section dropdown selects all seats in N and resets
    const sel = bar.querySelector<HTMLSelectElement>('.seatjs-admin-sec')!;
    sel.value = 'N';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    expect(map.selected).toHaveLength(8);
    expect(sel.value).toBe('');

    // Clear button clears selection
    bar.querySelector<HTMLButtonElement>('.seatjs-admin-clear')!.click();
    expect(map.selected).toEqual([]);

    // Clicking a row label toggles that row
    const rowA = map.root.querySelector<SVGTextElement>('.seatjs-row[data-row="A"]')!;
    rowA.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(map.selected).toEqual(['N-A-1', 'N-A-2', 'N-A-3', 'N-A-4']);

    // Clear then lasso-select row B seats via pointer drag
    map.clear();
    const lassoBtn = bar.querySelector<HTMLButtonElement>('.seatjs-admin-lasso')!;
    lassoBtn.click();
    expect(lassoBtn.getAttribute('aria-pressed')).toBe('true');
    expect(map.root.hasAttribute('data-lasso')).toBe(true);

    const b1 = map.expanded.byId.get('N-B-1')!;
    const b4 = map.expanded.byId.get('N-B-4')!;
    vi.spyOn(map, 'screenToChart').mockImplementation((cx, cy) => ({ x: cx, y: cy }));
    const vp = map.root.querySelector<HTMLElement>('.seatjs-viewport')!;
    vp.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: b1.x - 5, clientY: b1.y - 5 }));
    document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: b4.x + 5, clientY: b4.y + 5 }));
    document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: b4.x + 5, clientY: b4.y + 5 }));
    expect(map.selected).toEqual(['N-B-1', 'N-B-2', 'N-B-3', 'N-B-4']);

    // Alt + lasso removes seats in rect
    vp.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, altKey: true, clientX: b1.x - 5, clientY: b1.y - 5 }));
    document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, altKey: true, clientX: b1.x + 5, clientY: b1.y + 5 }));
    expect(map.selected).toEqual(['N-B-2', 'N-B-3', 'N-B-4']);
  });

  it('supports GA areas in popover stepper and cart summary + submit payload', async () => {
    const gaChart: Chart = {
      categories: [
        { key: 'gold', label: 'Gold' },
        { key: 'ga', label: 'General Admission' },
      ],
      objects: [
        { type: 'section', label: 'N', rows: [{ count: 2, category: 'gold' }] },
        { type: 'area', label: 'Lawn', x: 0, y: 120, width: 160, height: 60, capacity: 10, category: 'ga' },
      ],
    };
    const { map } = await make({
      chart: gaChart,
      pricing: { gold: { price: 1000 }, ga: { price: 500 } },
      status: { Lawn: 4 },
      popover: true,
      cart: { position: 'side' },
    });

    // Clicking [data-area] opens popover with capacity, price, and stepper
    const areaEl = map.root.querySelector<SVGGElement>('[data-area="Lawn"]')!;
    areaEl.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    const pop = map.root.querySelector<HTMLElement>('.seatjs-popover[role="dialog"]')!;
    expect(pop).not.toBeNull();
    expect(pop.textContent).toContain('Lawn');
    expect(pop.textContent).toContain('4 available');
    expect(pop.textContent).toContain('Rs 500');

    const [minus, plus] = pop.querySelectorAll<HTMLButtonElement>('.seatjs-pop-step');
    expect(minus!.disabled).toBe(true);
    plus!.click();
    plus!.click();
    expect(map.selectedAreas).toEqual({ Lawn: 2 });
    expect(pop.querySelector('.seatjs-pop-qty')!.textContent).toBe('2');

    // Cart shows GA chip, subtotals, total, and submit includes areas + GA total
    map.select('N-A-1');
    expect(map.root.querySelector('.seatjs-cart-chips')!.textContent).toContain('Lawn × 2');
    expect(map.root.querySelector('.seatjs-cart-total')!.textContent).toContain('Rs 2,000');

    const submit = vi.fn();
    map.on('submit', submit);
    map.root.querySelector<HTMLButtonElement>('.seatjs-cart-submit')!.click();
    expect(submit).toHaveBeenCalledWith({
      selected: [expect.objectContaining({ id: 'N-A-1' })],
      areas: { Lawn: 2 },
      ticketTypes: {},
      total: 2000,
    });

    // Removing GA chip clears the area selection
    map.root.querySelector<HTMLButtonElement>('.seatjs-cart button[aria-label="Remove Lawn"]')!.click();
    expect(map.selectedAreas).toEqual({});
    expect(map.root.querySelector('.seatjs-cart-total')!.textContent).toContain('Rs 1,000');
  });

  describe('view3d', () => {
    const parts = (map: SeatMap) => {
      const btn = (name: string) => map.root.querySelector<HTMLButtonElement>(`.seatjs-view3d [data-control="${name}"]`)!;
      return { btn, transform: () => map.root.querySelector<SVGSVGElement>('.seatjs-svg')!.style.transform };
    };

    it('is absent by default; when on, it opens flat and toggles 3D with selection still working', async () => {
      expect((await make()).map.root.querySelector('.seatjs-view3d')).toBeNull();

      const { map, click } = await make({ view3d: true });
      const { btn, transform } = parts(map);
      expect(transform()).toBe('');
      expect(btn('view3d').getAttribute('aria-pressed')).toBe('false');
      expect(btn('tiltMore').hidden).toBe(true);

      btn('view3d').click();
      expect(btn('view3d').getAttribute('aria-pressed')).toBe('true');
      expect(btn('tiltMore').hidden).toBe(false);
      expect(transform()).toContain('perspective(1200px) rotateX(45deg) rotateZ(0deg)');
      click('N-A-1');
      expect(map.selected).toEqual(['N-A-1']);

      btn('view3d').click();
      expect(transform()).toBe('');
      expect(map.unproject).toBeNull();
      expect(map.root.hasAttribute('data-view3d')).toBe(false);
    });

    it('tilts within 0 to 60 degrees, rotates, and resets to the given options', async () => {
      const { map } = await make({ view3d: { enabled: true, pitch: 50, yaw: 10, perspective: 900 } });
      const { btn, transform } = parts(map);
      expect(transform()).toContain('perspective(900px) rotateX(50deg) rotateZ(10deg)');
      btn('tiltMore').click();
      btn('tiltMore').click();
      btn('rotateView').click();
      expect(transform()).toContain('rotateX(60deg) rotateZ(55deg)');
      for (let i = 0; i < 7; i++) btn('tiltLess').click();
      expect(transform()).toContain('rotateX(0deg)');
      btn('resetView').click();
      expect(transform()).toContain('rotateX(50deg) rotateZ(10deg)');
    });

    it('maps screen points back onto the tilted chart and keeps its corners in view', async () => {
      const wSpy = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
      const hSpy = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
      try {
        const { map } = await make({ view3d: { enabled: true, pitch: 55, yaw: 30 } });
        const { transform } = parts(map);
        const scale = Number(/scale\(([\d.]+)\)/.exec(transform())![1]);
        // What the browser does with the transform, step by step, about the centre.
        const project = (x: number, y: number) => {
          const [p, q] = [(55 * Math.PI) / 180, (30 * Math.PI) / 180];
          const [u, v] = [x - 400, y - 300];
          const turned = u * Math.sin(q) + v * Math.cos(q);
          const w = 1 - (turned * Math.sin(p)) / 1200;
          return { x: 400 + (scale * (u * Math.cos(q) - v * Math.sin(q))) / w, y: 300 + (scale * turned * Math.cos(p)) / w };
        };
        for (const [x, y] of [[0, 0], [800, 0], [0, 600], [800, 600], [250, 420]] as const) {
          const s = project(x, y);
          expect(s.x).toBeGreaterThan(-0.01);
          expect(s.x).toBeLessThan(800.01);
          expect(s.y).toBeGreaterThan(-0.01);
          expect(s.y).toBeLessThan(600.01);
          const back = map.screenToChart(s.x, s.y);
          expect(back.x).toBeCloseTo(map.view.x + x / map.view.k, 4);
          expect(back.y).toBeCloseTo(map.view.y + y / map.view.k, 4);
        }
      } finally {
        wSpy.mockRestore();
        hSpy.mockRestore();
      }
    });

    it('animates only when reduced motion is not requested', async () => {
      await make({ view3d: true });
      const css = document.getElementById('seatjs-view3d-style')!.textContent!;
      const safe = /@media \(prefers-reduced-motion:no-preference\)\{[^}]*transition:transform[^}]*\}\}/;
      expect(css).toMatch(safe);
      expect(css.replace(safe, '')).not.toContain('transition');
    });

    it('unmounts cleanly', async () => {
      const { map } = await make();
      const { mount } = await import('./ui/view3d');
      const unmount = mount(map, { enabled: true });
      expect(parts(map).transform()).not.toBe('');
      unmount();
      expect(map.root.querySelector('.seatjs-view3d')).toBeNull();
      expect(parts(map).transform()).toBe('');
      expect(map.unproject).toBeNull();
      expect(map.root.hasAttribute('data-view3d')).toBe(false);
    });
  });
});
