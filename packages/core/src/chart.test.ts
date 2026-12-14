import { describe, expect, it } from 'vitest';
import { expandChart, fromGrid, labels, type Chart, type GridPlan } from './chart';

const near = (a: number, b: number) => expect(a).toBeCloseTo(b, 6);

describe('expandChart', () => {
  it('lays a straight centred section out row by row with stable IDs', () => {
    const chart: Chart = { objects: [{ type: 'section', label: 'North', rows: [{ count: 3 }, { count: 2 }] }] };
    const { seats, rows, byId } = expandChart(chart);
    expect(seats.map((s) => s.id)).toEqual(['North-A-1', 'North-A-2', 'North-A-3', 'North-B-1', 'North-B-2']);
    expect(seats.slice(0, 3).map((s) => s.x)).toEqual([-36, 0, 36]);
    expect(byId.get('North-B-2')).toMatchObject({ x: 18, y: 36, row: 'B', label: '2', section: 'North' });
    expect(rows[0]).toMatchObject({ label: 'A', seats: ['North-A-1', 'North-A-2', 'North-A-3'], start: { x: -72, y: 0 }, end: { x: 72, y: 0 } });
  });

  it('caches per chart object', () => {
    const chart: Chart = { objects: [{ type: 'section', rows: [{ count: 1 }] }] };
    expect(expandChart(chart)).toBe(expandChart(chart));
  });

  it('applies gaps, rotation, overrides and hidden seats', () => {
    const chart: Chart = {
      objects: [
        {
          type: 'section',
          x: 100,
          y: 50,
          rotation: 90,
          align: 'start',
          rows: [{ count: 4, gaps: [2, 2], seats: { 1: { hidden: true }, 4: { id: 'vip', label: 'X', category: 'gold', accessible: true } } }],
        },
      ],
    };
    const { seats } = expandChart(chart);
    expect(seats.map((s) => s.id)).toEqual(['A-2', 'A-3', 'vip']);
    // Index 2 has two gaps before it: 2 * 36 + 2 * 16 = 104 along the row, which points down (+y).
    near(seats[1]!.x, 100);
    near(seats[1]!.y, 50 + 104);
    expect(seats[1]!.rotation).toBe(90);
    expect(seats[2]).toMatchObject({ label: 'X', category: 'gold', accessible: true });
  });

  it('bends a curved row into an arc, ends towards the stage, seats turned with it', () => {
    const { seats } = expandChart({ objects: [{ type: 'section', curve: 60, rows: [{ count: 5 }] }] });
    const [first, , middle, , last] = seats;
    near(middle!.x, 0);
    near(middle!.y, 0);
    expect(first!.y).toBeLessThan(0);
    near(first!.y, last!.y);
    near(first!.x, -last!.x);
    near(first!.rotation, 30); // half the arc, turned to face the middle
    near(last!.rotation, -30);
    // Neighbours keep their spacing along the arc (chord slightly shorter than 36).
    const chord = Math.hypot(seats[1]!.x - first!.x, seats[1]!.y - first!.y);
    expect(chord).toBeGreaterThan(35);
    expect(chord).toBeLessThan(36);
  });

  it('puts chairs round a table and gives a booth one bookable unit', () => {
    const { seats } = expandChart({
      objects: [
        { type: 'table', label: 'T1', seats: 4, width: 60 },
        { type: 'booth', label: 'B1', x: 300 },
      ],
    });
    expect(seats.map((s) => s.id)).toEqual(['T1-1', 'T1-2', 'T1-3', 'T1-4', 'B1']);
    near(seats[0]!.x, 0);
    near(seats[0]!.y, -(30 + 15 + 4));
    expect(seats[4]).toMatchObject({ kind: 'booth', x: 300, width: 60 });
  });

  it('carries floor, zone, a back-reference and the row pitch; null opts out of a category', () => {
    const { seats, rows } = expandChart({
      objects: [
        { type: 'booth', label: 'B' },
        { type: 'section', category: 'std', zone: 'pit', floor: 'g', seatSpacing: 40, rows: [{ count: 1 }, { count: 3, category: null, seats: { 2: { hidden: true }, 3: { category: 'vip' } } }] },
      ],
    });
    expect(seats.map((s) => [s.id, s.category, s.ref])).toEqual([
      ['B', undefined, { object: 0, row: 0, position: 1 }],
      ['A-1', 'std', { object: 1, row: 0, position: 1 }],
      ['B-1', undefined, { object: 1, row: 1, position: 1 }],
      ['B-3', 'vip', { object: 1, row: 1, position: 3 }],
    ]);
    expect(seats[1]).toMatchObject({ zone: 'pit', floor: 'g' });
    expect(rows[1]!.pitch).toBe(40);
  });

  it('coerces string numbers instead of concatenating them', () => {
    const { seats } = expandChart({ objects: [{ type: 'section', x: '10', rotation: '0', rows: [{ count: 1 }] }] } as unknown as Chart);
    expect(seats[0]).toMatchObject({ x: 10, rotation: 0 });
  });

  it('bounds everything drawn, padded', () => {
    const { bounds } = expandChart({ objects: [{ type: 'shape', x: 0, y: 0, width: 100, height: 20 }] });
    expect(bounds).toEqual({ x: -58, y: -18, width: 116, height: 36 });
  });

  it('collects expanded sections (with transformed outline), areas, and table bookAsWhole', () => {
    const { sections, areas, seats } = expandChart({
      objects: [
        {
          type: 'section',
          label: 'East',
          x: 100,
          y: 200,
          floor: 'g',
          zone: 'lower',
          category: 'gold',
          outline: [{ x: -50, y: -20 }, { x: 50, y: -20 }, { x: 50, y: 60 }, { x: -50, y: 60 }],
          rows: [{ count: 2 }],
        },
        { type: 'area', label: 'Lawn', x: 300, y: 400, width: 120, height: 80, capacity: 50, floor: 'g', category: 'ga' },
        { type: 'table', label: 'VIP1', seats: 4, bookAsWhole: true },
      ],
    });
    expect(sections).toHaveLength(1);
    expect(sections[0]).toMatchObject({
      label: 'East',
      object: 0,
      floor: 'g',
      zone: 'lower',
      category: 'gold',
      seatIds: ['East-A-1', 'East-A-2'],
    });
    expect(sections[0]!.outline).toEqual([
      { x: 50, y: 180 },
      { x: 150, y: 180 },
      { x: 150, y: 260 },
      { x: 50, y: 260 },
    ]);
    expect(sections[0]!.bounds.x).toBeLessThanOrEqual(50);
    expect(sections[0]!.bounds.width).toBeGreaterThanOrEqual(100);
    expect(areas).toEqual([
      { label: 'Lawn', object: 1, floor: 'g', zone: undefined, category: 'ga', capacity: 50, bounds: { x: 240, y: 360, width: 120, height: 80 } },
    ]);
    const tableSeats = seats.filter((s) => s.table === 'VIP1');
    expect(tableSeats).toHaveLength(4);
    expect(tableSeats.every((s) => s.bookAsWhole)).toBe(true);
  });
});

describe('labels', () => {
  it('counts letters the grid way and honours start, step, skip, prefix and reverse', () => {
    expect(labels(undefined, 3, 'letters')).toEqual(['A', 'B', 'C']);
    expect(labels({ start: 26 }, 3, 'letters')).toEqual(['Z', 'AA', 'BB']);
    expect(labels({ skip: ['I'], start: 8 }, 3, 'letters')).toEqual(['H', 'J', 'K']);
    expect(labels({ step: 2, start: 2, prefix: 'S' }, 3, 'numbers')).toEqual(['S2', 'S4', 'S6']);
    expect(labels({ reverse: true }, 3, 'numbers')).toEqual(['3', '2', '1']);
  });
});

describe('fromGrid', () => {
  const plan: GridPlan = {
    rows: 10,
    columns: 10,
    row_spacers: [0, 1],
    column_spacers: [0, 2, 2],
    seats: [
      { index: { row: 0, col: 0 }, label: 'A1', default_variant_id: 7 },
      { index: { row: 0, col: 3 }, label: 'A4', category: 'gold' },
      { index: { row: 1, col: 0 }, label: null },
      { index: { row: 1, col: 1 }, label: 'B2', public: false },
      { index: { row: 2, col: 2 }, label: ' c3 ', available: false },
    ],
  };

  it('keeps grid indexes as IDs and reads labels', () => {
    const { seats, rows } = expandChart(fromGrid(plan));
    expect(seats.map((s) => [s.id, s.row, s.label, s.category])).toEqual([
      ['0-0', 'A', '1', '7'],
      ['0-3', 'A', '4', 'gold'],
      ['1-0', 'B', '1', undefined],
    ]);
    // Row 2 has only an unavailable seat, so it draws nothing, but its letter came from "c3".
    expect(rows.map((r) => r.label)).toEqual(['A', 'B']);
  });

  it('spacer i is a gap before index i; 0 is ignored; repeats stack', () => {
    const { byId } = expandChart(fromGrid(plan));
    // Columns 0..3 with spacers [0, 2, 2]: two gaps before column 2, so column 3 sits at 3*36 + 2*16.
    expect(byId.get('0-0')!.x).toBe(0);
    expect(byId.get('0-3')!.x).toBe(3 * 36 + 2 * 16);
    // Row spacers [0, 1]: one gap before row 1.
    expect(byId.get('1-0')!.y).toBe(36 + 16);
  });

  it('drops rows and columns past the last seat and puts a stage in front', () => {
    const chart = fromGrid(plan);
    const section = chart.objects[1]!;
    expect(section.type === 'section' && section.rows.length).toBe(3);
    expect(section.type === 'section' && section.rows[0]!.count).toBe(4);
    expect(chart.objects[0]).toMatchObject({ type: 'shape', shape: 'stage' });
    const { bounds } = expandChart(chart);
    expect(bounds.y).toBeLessThan(-60); // stage above the front row
  });
});
