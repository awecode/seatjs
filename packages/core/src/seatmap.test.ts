// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Chart } from './chart';
import { ne } from './locales/ne';
import { luminance, PALETTE, PALETTE_DARK, renderSvg } from './render';
import { SeatMap, type SeatMapOptions } from './seatmap';

const chart: Chart = {
  categories: [
    { key: 'gold', label: 'Gold' },
    { key: 'silver', label: 'Silver' },
  ],
  objects: [
    { type: 'shape', shape: 'stage', y: -60, width: 200, height: 30 },
    { type: 'section', label: 'N', rows: [{ count: 4, category: 'gold' }, { count: 4, category: 'silver' }] },
  ],
};

let maps: SeatMap[] = [];
function make(opts: Partial<SeatMapOptions> = {}) {
  const el = document.createElement('div');
  document.body.append(el);
  const map = new SeatMap(el, { chart, controls: false, ...opts });
  maps.push(map);
  const seat = (id: string) => map.root.querySelector<SVGGElement>(`[data-id="${id}"]`)!;
  const click = (id: string) => seat(id).dispatchEvent(new MouseEvent('click', { bubbles: true }));
  return { map, seat, click };
}

afterEach(() => {
  maps.forEach((m) => m.destroy());
  maps = [];
});

describe('SeatMap', () => {
  it('draws every seat with status, category colour and an accessible name', () => {
    const { map, seat } = make({ status: { 'N-A-2': 'booked' }, pricing: { gold: { price: 1500 } }, locale: 'en-IN', strings: { price: (n) => `Rs ${n}` } });
    expect(map.root.querySelectorAll('.seatjs-seat')).toHaveLength(8);
    expect(seat('N-A-1').dataset.status).toBe('available');
    expect(seat('N-A-1').getAttribute('aria-label')).toBe('Seat N A1, Gold, Rs 1,500');
    expect(seat('N-A-1').getAttribute('aria-pressed')).toBe('false');
    expect(seat('N-A-2').getAttribute('aria-label')).toBe('Seat N A2, Gold, Rs 1,500, booked');
    expect(seat('N-A-2').getAttribute('aria-disabled')).toBe('true');
    expect(seat('N-B-1').getAttribute('data-palette')).toBe('1');
    expect(map.colorOf('silver')).toContain('#B54A00');
    expect(map.root.querySelector('.seatjs-stage text')!.textContent).toBe('STAGE');
  });

  it('toggles a seat on click and ignores taken ones', () => {
    const { map, seat, click } = make({ status: { 'N-A-2': 'booked' } });
    const change = vi.fn();
    const clicks = vi.fn();
    map.on('change', change);
    map.on('click', clicks);
    click('N-A-1');
    expect(map.selected).toEqual(['N-A-1']);
    expect(seat('N-A-1').dataset.status).toBe('selected');
    expect(change).toHaveBeenLastCalledWith({ selected: [expect.objectContaining({ id: 'N-A-1' })] });
    click('N-A-2');
    expect(map.selected).toEqual(['N-A-1']);
    expect(clicks).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'booked' }));
    click('N-A-1');
    expect(map.selected).toEqual([]);
    expect(change).toHaveBeenCalledTimes(2);
  });

  it('enforces maxSelected overall and per category, emitting limit', () => {
    const { map } = make({ maxSelected: { total: 3, categories: { gold: 2 } } });
    const limit = vi.fn();
    map.on('limit', limit);
    map.select(['N-A-1', 'N-A-2', 'N-A-3']);
    expect(map.selected).toEqual(['N-A-1', 'N-A-2']);
    expect(limit).toHaveBeenLastCalledWith(expect.objectContaining({ max: 2, category: 'gold' }));
    map.select(['N-B-1', 'N-B-2']);
    expect(map.selected).toEqual(['N-A-1', 'N-A-2', 'N-B-1']);
    expect(limit.mock.lastCall![0]).toMatchObject({ max: 3 });
    expect(limit.mock.lastCall![0].category).toBeUndefined();

    expect(map.root.querySelector('.seatjs-toast')!.textContent).toBe('You can pick up to 3 seats.');

    const plain = make({ maxSelected: 1 }).map;
    plain.select(['N-A-1', 'N-A-2']);
    expect(plain.selected).toEqual(['N-A-1']);
    // Initial picks obey the limit too, and a `selected` status preselects.
    expect(make({ maxSelected: 2, selected: ['N-A-1', 'N-A-2', 'N-A-3'] }).map.selected).toEqual(['N-A-1', 'N-A-2']);
    expect(make({ status: { 'N-B-2': 'selected' } }).map.selected).toEqual(['N-B-2']);
  });

  it('runs rules lazily: issue events, bestAvailable selects', async () => {
    const { map } = make({ rules: { orphans: 'warn' } });
    const issue = vi.fn();
    map.on('issue', issue);
    map.select('N-A-2');
    await vi.waitFor(() => expect(issue).toHaveBeenCalled());
    expect(issue.mock.lastCall![0].issues[0]).toMatchObject({ code: 'orphan', seatIds: ['N-A-1'], level: 'warning' });
    expect(map.root.querySelector('.seatjs-toast')!.textContent).toBe(map.strings.issues.orphan);
    expect(await map.bestAvailable(2)).toEqual({ seats: ['N-A-1', 'N-A-2'], together: true });
    expect(map.selected).toEqual(['N-A-1', 'N-A-2']);
  });

  it('formats a currency with its narrow symbol and no .00', () => {
    expect(make({ currency: 'NPR', locale: 'ne-NP', numerals: 'deva', strings: ne }).map.formatPrice(600)).toMatch(/^रू\s६००$/);
    expect(make({ currency: 'USD', locale: 'en-US' }).map.formatPrice(12.5)).toBe('$12.50');
  });

  it('setStatus updates seats live and drops selected seats others took', () => {
    const { map, seat } = make({ selected: ['N-A-1', 'N-A-2'] });
    const change = vi.fn();
    map.on('change', change);
    map.setStatus({ 'N-A-1': 'booked', 'N-B-1': 'hidden', 'N-B-2': 'heldByMe', nope: 'booked' });
    expect(map.selected).toEqual(['N-A-2']);
    expect(change).toHaveBeenCalledOnce();
    expect(change.mock.lastCall![0]).toMatchObject({ removed: [{ id: 'N-A-1' }], reason: 'taken' });
    expect(map.root.querySelector('.seatjs-toast')!.textContent).toBe('N A1 was just taken by someone else.');
    expect(seat('N-A-1').dataset.status).toBe('booked');
    expect(seat('N-B-1').dataset.status).toBe('hidden');
    // Seats held for this user stay pickable.
    map.select('N-B-2');
    expect(map.status('N-B-2')).toBe('selected');
    map.setStatus({ 'N-A-1': 'available', 'N-A-3': 'selected' });
    expect(map.status('N-A-1')).toBe('available');
    expect(map.selected).toEqual(['N-A-2', 'N-B-2', 'N-A-3']);
    map.clear();
    expect(map.selected).toEqual([]);
  });

  it('highlights a category by dimming the rest', () => {
    const { map, seat } = make({ highlight: 'gold' });
    expect(seat('N-A-1').hasAttribute('data-dim')).toBe(false);
    expect(seat('N-B-1').hasAttribute('data-dim')).toBe(true);
    map.highlight(null);
    expect(seat('N-B-1').hasAttribute('data-dim')).toBe(false);
  });

  it('steps through seats with arrow keys and toggles with Enter', () => {
    const { map, seat } = make();
    expect(seat('N-A-1').tabIndex).toBe(0);
    expect(seat('N-A-2').tabIndex).toBe(-1);
    const key = (id: string, k: string) => seat(id).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
    seat('N-A-1').focus();
    key('N-A-1', 'ArrowRight');
    expect(document.activeElement).toBe(seat('N-A-2'));
    key('N-A-2', 'ArrowDown');
    expect((document.activeElement as SVGGElement).dataset.id).toMatch(/^N-B-/);
    key((document.activeElement as SVGGElement).dataset.id!, 'Enter');
    expect(map.selected).toHaveLength(1);
    expect(map.root.querySelector('.seatjs-sr')!.textContent).toMatch(/^N B\d selected, 1 in total$/);
    key((document.activeElement as SVGGElement).dataset.id!, 'End');
    expect(document.activeElement).toBe(seat('N-B-4'));
    key('N-B-4', 'Home');
    expect(document.activeElement).toBe(seat('N-B-1'));
    expect(seat('N-B-1').tabIndex).toBe(0);
    expect(map.root.querySelectorAll('[tabindex="0"]')).toHaveLength(1);
    expect(seat('N-B-1').parentElement!.getAttribute('aria-label')).toBe('N, row B');
  });

  it('localises labels: Nepali strings and Devanagari numerals', () => {
    const { seat, map } = make({ strings: ne, numerals: 'deva' });
    expect(seat('N-A-2').querySelector('text')!.textContent).toBe('२');
    expect(seat('N-A-2').getAttribute('aria-label')).toBe('सिट N A२, Gold');
    expect(map.root.querySelector('.seatjs-stage text')!.textContent).toBe('मञ्च');
  });

  it('lazy-loads the zoom controls chunk, then fires ready', async () => {
    const el = document.createElement('div');
    const map = new SeatMap(el, { chart });
    maps.push(map);
    const ready = vi.fn();
    map.on('ready', ready);
    await map.ready;
    expect(ready).toHaveBeenCalledOnce();
    expect(map.root.querySelectorAll('.seatjs-controls button')).toHaveLength(3);
    expect(map.root.querySelector<HTMLButtonElement>('[data-control="zoomOut"]')!.hidden).toBe(true);
    map.destroy();
    expect(el.children).toHaveLength(0);
  });

  it('zoomTo finds seats, sections and tables', () => {
    const { map } = make();
    expect(map.zoomTo('N-A-1', false)).toBe(true);
    expect(map.zoomTo('N', false)).toBe(true);
    expect(map.zoomTo('missing')).toBe(false);
  });

  it('toggles bookAsWhole tables together and enforces maxSelected without partial picks', () => {
    const tableChart: Chart = {
      objects: [{ type: 'table', label: 'T1', seats: 4, bookAsWhole: true, category: 'gold' }],
    };
    const { map, click } = make({ chart: tableChart, maxSelected: 3 });
    const limit = vi.fn();
    map.on('limit', limit);
    click('T1-1');
    expect(map.selected).toEqual([]);
    expect(limit).toHaveBeenCalledOnce();

    const ok = make({ chart: tableChart, maxSelected: 4 });
    const change = vi.fn();
    ok.map.on('change', change);
    ok.click('T1-2');
    expect(ok.map.selected).toEqual(['T1-1', 'T1-2', 'T1-3', 'T1-4']);
    expect(change).toHaveBeenCalledTimes(1);
    ok.click('T1-3');
    expect(ok.map.selected).toEqual([]);
    expect(change).toHaveBeenCalledTimes(2);
  });

  it('supports GA areas: remaining capacity, selectArea, maxSelected, and click increment', () => {
    const gaChart: Chart = {
      objects: [
        { type: 'section', label: 'S', rows: [{ count: 2 }] },
        { type: 'area', label: 'Standing', x: 0, y: 120, width: 200, height: 60, capacity: 10, category: 'ga' },
      ],
    };
    const { map } = make({ chart: gaChart, status: { Standing: 3 }, maxSelected: 4 });
    const change = vi.fn();
    map.on('change', change);
    expect(map.areaRemaining('Standing')).toBe(3);
    map.selectArea('Standing', 5);
    expect(map.selectedAreas).toEqual({ Standing: 3 });
    expect(change).toHaveBeenLastCalledWith(expect.objectContaining({ areas: { Standing: 3 } }));
    map.selectArea('Standing', 0);
    expect(map.selectedAreas).toEqual({});
    map.select(['S-A-1', 'S-A-2']);
    map.selectArea('Standing', 3); // clamped to 2 by maxSelected=4 (2 seats + 2 GA)
    expect(map.selectedAreas).toEqual({ Standing: 2 });
    map.selectArea('Standing', 0);
    const areaEl = map.root.querySelector<SVGGElement>('.seatjs-area[data-area="Standing"]')!;
    areaEl.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(map.selectedAreas).toEqual({ Standing: 1 });
    map.setStatus({ Standing: 0 });
    expect(map.areaRemaining('Standing')).toBe(0);
    expect(map.selectedAreas).toEqual({});
  });

  it('filters floors and emits floor events on setFloor', () => {
    const floorChart: Chart = {
      floors: [
        { key: 'g', label: 'Ground' },
        { key: 'b', label: 'Balcony' },
      ],
      objects: [
        { type: 'shape', shape: 'stage', y: -60, width: 200, height: 30 },
        { type: 'section', label: 'G', floor: 'g', rows: [{ count: 2 }] },
        { type: 'section', label: 'B', floor: 'b', rows: [{ count: 3 }] },
      ],
    };
    const { map } = make({ chart: floorChart });
    const onFloor = vi.fn();
    map.on('floor', onFloor);
    expect(map.activeFloor).toBe('g');
    expect(map.root.querySelectorAll('.seatjs-seat')).toHaveLength(2);
    expect(map.root.querySelector('.seatjs-stage')).toBeTruthy();
    map.setFloor('b');
    expect(map.activeFloor).toBe('b');
    expect(map.root.querySelectorAll('.seatjs-seat')).toHaveLength(3);
    expect(map.root.querySelector('.seatjs-stage')).toBeTruthy();
    expect(onFloor).toHaveBeenCalledWith({ floor: 'b' });
  });

  it('admin mode selects taken seats with no maxSelected cap and provides batch helpers', () => {
    const { map, click } = make({
      mode: 'admin',
      maxSelected: 1,
      status: { 'N-A-1': 'booked', 'N-A-2': 'held', 'N-A-3': 'notForSale', 'N-A-4': 'hidden' },
    });
    expect(map.mode).toBe('admin');
    click('N-A-1');
    click('N-A-2');
    click('N-A-3');
    click('N-A-4'); // hidden stays unselectable
    expect(map.selected).toEqual(['N-A-1', 'N-A-2', 'N-A-3']);
    const change = vi.fn();
    map.on('change', change);
    map.selectRow('B', 'N');
    expect(map.selected).toHaveLength(7);
    expect(change).toHaveBeenCalledTimes(1);
    map.selectRow('B', 'N');
    expect(map.selected).toHaveLength(3);
    map.selectSection('N');
    expect(map.selected).toHaveLength(7); // all non-hidden seats in N
    map.selectMany(['N-A-1', 'N-A-2'], 'remove');
    expect(map.selected).toHaveLength(5);
    expect(map.view).toMatchObject({ k: expect.any(Number) });
    expect(map.screenToChart(0, 0)).toEqual({ x: expect.any(Number), y: expect.any(Number) });
  });

  it('uses section overview LOD when zoomed out on large charts and culls seats when zoomed in', async () => {
    const stadium: Chart = {
      objects: Array.from({ length: 8 }, (_, i) => ({
        type: 'section' as const,
        label: `S${i + 1}`,
        x: (i % 4) * 1400,
        y: Math.floor(i / 4) * 1000,
        rows: Array.from({ length: 20 }, () => ({ count: 25 })), // 500 seats per section = 4,000 seats
      })),
    };
    const wSpy = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
    const hSpy = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
    try {
      const el = document.createElement('div');
      document.body.append(el);
      const map = new SeatMap(el, { chart: stadium, controls: false });
      maps.push(map);
      // Zoomed out overview LOD: 8 section shapes, 0 individual seat DOM nodes.
      expect(map.root.querySelectorAll('.seatjs-section-lod')).toHaveLength(8);
      expect(map.root.querySelectorAll('.seatjs-seat')).toHaveLength(0);
      // Click section S1 to zoom in -> switches to culled seat rendering (far fewer than 4,000 DOM nodes).
      const s1 = map.root.querySelector<SVGGElement>('.seatjs-section-lod[data-section="S1"]')!;
      s1.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await vi.waitFor(() => {
        expect(map.root.querySelectorAll('.seatjs-section-lod')).toHaveLength(0);
        const mounted = map.root.querySelectorAll('.seatjs-seat').length;
        expect(mounted).toBeGreaterThan(0);
        expect(mounted).toBeLessThan(1500);
      });
      expect(map.root.querySelector<HTMLButtonElement>('.seatjs-overview')!.hidden).toBe(false);
    } finally {
      wSpy.mockRestore();
      hSpy.mockRestore();
    }
  });

  it('blocks buyer selection for unselectableCategories but allows admin mode', () => {
    const { map, seat, click } = make({ unselectableCategories: ['gold'] });
    expect(seat('N-A-1').hasAttribute('data-unselectable')).toBe(true);
    expect(seat('N-A-1').getAttribute('aria-disabled')).toBe('true');
    click('N-A-1');
    expect(map.selected).toEqual([]);
    map.select('N-A-1');
    expect(map.selected).toEqual([]);
    click('N-B-1');
    expect(map.selected).toEqual(['N-B-1']);

    const admin = make({ mode: 'admin', unselectableCategories: ['gold'] });
    admin.map.select('N-A-1');
    expect(admin.map.selected).toEqual(['N-A-1']);
  });

  it('requires a second touch tap when touchConfirm is enabled', () => {
    const { map, seat } = make({ touchConfirm: true });
    const tap = () => {
      const ev = new MouseEvent('click', { bubbles: true });
      Object.defineProperty(ev, 'pointerType', { value: 'touch' });
      seat('N-A-1').dispatchEvent(ev);
    };
    tap();
    expect(map.selected).toEqual([]);
    tap();
    expect(map.selected).toEqual(['N-A-1']);
    // Deselecting still works on the first tap.
    tap();
    expect(map.selected).toEqual([]);
  });

  it('supports custom seatShape and escaped seatLabel render hooks', () => {
    const { seat } = make({
      render: {
        seatShape: (_s, { width }) => `<circle r="${width / 2}"/>`,
        seatLabel: (s) => `<${s.row}${s.label}>`,
      },
    });
    expect(seat('N-A-1').querySelector('circle')).not.toBeNull();
    expect(seat('N-A-1').querySelector('rect')).toBeNull();
    expect(seat('N-A-1').querySelector('text')!.textContent).toBe('<A1>');

    const svg = renderSvg(chart, {
      render: {
        seatShape: (_s, { width, attrs }) => `<circle r="${width / 2}"${attrs}/>`,
        seatLabel: (s) => `${s.row}:${s.label}`,
      },
    });
    expect(svg).toContain('<circle r="14"');
    expect(svg).toContain('>A:1</text>');
  });
});

describe('renderSvg', () => {
  it('cannot be broken out of: numbers are coerced, strings escaped, colours are no CSS', () => {
    const evil = '1" onload="alert(1)';
    const bad = {
      categories: [{ key: 'c', label: '<b>', color: 'red;background:url(x)" onclick="alert(2)' }],
      objects: [
        { type: 'image', href: 'x', x: evil, y: evil, rotation: evil, width: '1" onload="alert(4)', height: evil, opacity: evil },
        { type: 'text', text: '<script>alert(3)</script>', size: evil },
        { type: 'shape', shape: 'polygon', points: [{ x: evil, y: evil }], fill: evil },
        { type: 'section', label: '<img src=x onerror=alert(5)>', x: evil, rotation: evil, rows: [{ count: 2, category: 'c', offset: evil }] },
        { type: 'booth', label: 'B"', width: evil, height: evil, rotation: evil },
      ],
    } as unknown as Chart;
    const el = document.createElement('div');
    for (const svg of [renderSvg(bad), (maps.push(new SeatMap(el, { chart: bad, controls: false })), el.innerHTML)]) {
      const doc = new DOMParser().parseFromString(svg.startsWith('<svg') ? svg : `<div>${svg}</div>`, svg.startsWith('<svg') ? 'image/svg+xml' : 'text/html');
      const attrs = [...doc.querySelectorAll('*')].flatMap((e) => [...e.attributes].map((a) => a.name));
      expect(attrs.filter((n) => n.startsWith('on'))).toEqual([]);
      expect(doc.querySelectorAll('script, img')).toHaveLength(0);
      expect(svg).not.toMatch(/style="[^"]*background/);
    }
  });

  it('ships palettes that pass WCAG AA on their seat fill', () => {
    const ratio = (a: string, b: string) => {
      const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
      return (hi! + 0.05) / (lo! + 0.05);
    };
    for (const c of PALETTE) expect(ratio(c, '#ffffff'), c).toBeGreaterThanOrEqual(4.5);
    for (const c of PALETTE_DARK) expect(ratio(c, '#1e293b'), c).toBeGreaterThanOrEqual(4.5);
  });

  it('writes a standalone document with literal colours and no hidden seats', () => {
    const svg = renderSvg(chart, { status: { 'N-A-1': 'selected', 'N-A-2': 'booked', 'N-A-3': 'hidden' } });
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" viewBox="[-\d. ]+" width="[\d.]+" height="[\d.]+"/);
    expect(svg).not.toContain('var(');
    expect(svg).not.toContain('N-A-3');
    expect(svg).toContain('data-id="N-A-1" data-kind="seat" transform');
    expect(svg).toMatch(/data-id="N-A-1"[^>]*><rect[^>]*fill="#0072B2"/);
    expect(svg).toMatch(/data-id="N-A-2"[^>]*><rect[^>]*fill="#cbd5e1" stroke="none"/);
    expect(svg).toContain('>STAGE</text>');
  });
});
