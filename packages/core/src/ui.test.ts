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
});
