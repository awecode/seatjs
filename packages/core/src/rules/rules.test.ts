import { describe, expect, it } from 'vitest';
import type { Chart, Row, Section } from '../chart';
import { bestAvailable, orphanSeats, validateSelection, type Statuses } from './index';

const section = (rows: Row[], extra: Partial<Section> = {}): Section => ({ type: 'section', rows, ...extra });
const hall = (...rows: Row[]): Chart => ({ objects: [section(rows)] });
const booked = (...ids: string[]): Statuses => Object.fromEntries(ids.map((id) => [id, 'booked']));
const best = (chart: Chart, status: Statuses, number: number, opts = {}) => bestAvailable(chart, status, { number, ...opts });

describe('bestAvailable', () => {
  it('returns null for an empty venue, a full one, or a bad number', () => {
    expect(best({ objects: [] }, {}, 1)).toBeNull();
    expect(best(hall({ count: 2 }), booked('A-1', 'A-2'), 1)).toBeNull();
    expect(best(hall({ count: 2 }), {}, 0)).toBeNull();
    expect(best(hall({ count: 2 }), {}, 3)).toBeNull();
  });

  it('takes the row centre, and the earlier window on a tie', () => {
    expect(best(hall({ count: 10 }), {}, 2)).toEqual({ seats: ['A-5', 'A-6'], together: true });
    expect(best(hall({ count: 10 }), {}, 3)?.seats).toEqual(['A-4', 'A-5', 'A-6']);
  });

  it('prefers leaving no lone seat over the exact centre', () => {
    // A-2 booked: 4-6 is centred but strands A-3; 3-5 and 5-7 tie one seat off centre.
    expect(best(hall({ count: 9 }), booked('A-2'), 3)?.seats).toEqual(['A-3', 'A-4', 'A-5']);
  });

  it('allows one lone seat when nothing else fits side by side', () => {
    // Free run of 3 between booked seats, n = 2: either window strands one seat.
    expect(best(hall({ count: 5 }), booked('A-1', 'A-5'), 2)).toEqual({ seats: ['A-2', 'A-3'], together: true });
  });

  it('skips a full row and ranks rows by the focal point', () => {
    const chart: Chart = { focalPoint: { x: 0, y: -100 }, objects: [section([{ count: 6 }, { count: 6 }, { count: 6 }])] };
    expect(best(chart, {}, 2)?.seats).toEqual(['A-3', 'A-4']);
    expect(best(chart, booked('A-1', 'A-2', 'A-3', 'A-4', 'A-5', 'A-6'), 2)?.seats).toEqual(['B-3', 'B-4']);
    expect(best(chart, {}, 2, { focalPoint: { x: 0, y: 500 } })?.seats).toEqual(['C-3', 'C-4']);
    // Centred 2-of-4 would strand both ends, so it slides to an end.
    expect(best(hall({ count: 4 }), {}, 2)?.seats).toEqual(['A-1', 'A-2']);
  });

  it('never runs a group across an aisle or a hidden seat', () => {
    const aisle = hall({ count: 6, gaps: [3] });
    expect(best(aisle, {}, 3)?.together).toBe(true);
    const four = best(aisle, {}, 4)!;
    expect(four.together).toBe(false);
    expect(four.seats).toHaveLength(4);
    // Two seats with only an aisle between them are not side by side.
    expect(best(hall({ count: 2, gaps: [1] }), {}, 2)?.together).toBe(false);
    const hole = hall({ count: 5, seats: { 3: { hidden: true } } });
    expect(best(hole, {}, 3)).toEqual({ seats: expect.any(Array), together: false });
  });

  it('filters by category and still treats other-category empty seats as empty', () => {
    const chart = hall({ count: 6, category: 'std', seats: { 1: { category: 'vip' }, 2: { category: 'vip' } } });
    // std seats 3-6; 3-4 would strand nothing (A-2 is empty, A-1 empty too), centre-most is 3-4.
    expect(best(chart, {}, 2, { categories: ['std'] })?.seats).toEqual(['A-3', 'A-4']);
    expect(best(chart, {}, 3, { categories: ['vip'] })).toBeNull();
  });

  it('picks only accessible seats when asked', () => {
    const chart = hall({ count: 6, seats: { 6: { accessible: true } } });
    expect(best(chart, {}, 1, { accessible: true })?.seats).toEqual(['A-6']);
    expect(best(chart, {}, 2, { accessible: true })).toBeNull();
  });

  it('falls back to one section, then across sections', () => {
    const chart: Chart = {
      objects: [section([{ count: 2 }, { count: 2 }], { label: 'L', x: -200 }), section([{ count: 2 }], { label: 'R', x: 200 })],
    };
    expect(best(chart, {}, 3)).toEqual({ seats: expect.arrayContaining(['L-A-1', 'L-A-2']), together: false });
    expect(best(chart, {}, 3)!.seats.every((id) => id.startsWith('L-'))).toBe(true);
    const across = best(chart, booked('L-B-1', 'L-B-2'), 3)!;
    expect(across.together).toBe(false);
    expect(across.seats.some((id) => id.startsWith('R-'))).toBe(true);
    expect(best(chart, {}, 2, { sections: ['R'] })?.seats).toEqual(['R-A-1', 'R-A-2']);
  });

  it('filters by zone', () => {
    const chart: Chart = { objects: [section([{ count: 2 }], { label: 'P', zone: 'pit' }), section([{ count: 2 }], { label: 'U', y: 100, zone: 'upper' })] };
    expect(best(chart, {}, 2, { zone: 'upper' })?.seats).toEqual(['U-A-1', 'U-A-2']);
    // Unlabelled sections each keep their own zone.
    const bare: Chart = { objects: [section([{ count: 2 }], { zone: 'pit' }), section([{ count: 2, label: 'Z' }], { y: 100, zone: 'upper' })] };
    expect(best(bare, {}, 2, { zone: 'upper' })?.seats).toEqual(['Z-1', 'Z-2'])
  });

  it('uses tables after rows: chairs side by side, whole tables whole', () => {
    const chart: Chart = { objects: [{ type: 'table', label: 'T1', seats: 4 }] };
    expect(best(chart, booked('T1-2'), 2)).toEqual({ seats: ['T1-3', 'T1-4'], together: true });
    expect(best(chart, booked('T1-1', 'T1-3'), 2)?.seats).toEqual(['T1-2', 'T1-4']);
    const whole: Chart = { objects: [{ type: 'table', label: 'W', seats: 6, bookAsWhole: true }, { type: 'table', label: 'S', seats: 3, bookAsWhole: true, x: 500 }] };
    expect(best(whole, {}, 2)?.seats).toHaveLength(3);
    expect(best(whole, booked('S-1'), 2)?.seats).toHaveLength(6);
    expect(best({ objects: [section([{ count: 2 }]), ...chart.objects] }, {}, 2)?.seats).toEqual(['A-1', 'A-2']);
  });

  it('uses a booth for one place, then GA by remaining count', () => {
    expect(best({ objects: [{ type: 'booth', label: 'B1' }] }, {}, 1)).toEqual({ seats: ['B1'], together: true });
    expect(best({ objects: [{ type: 'booth', label: 'B1' }] }, {}, 2)).toBeNull();
    const ga: Chart = { objects: [{ type: 'area', label: 'Floor', capacity: 100 }] };
    expect(best(ga, {}, 2)).toEqual({ seats: ['Floor', 'Floor'], together: true });
    expect(best(ga, { Floor: 1 }, 2)).toBeNull();
    expect(best(ga, {}, 2, { accessible: true })).toBeNull();
  });
});

describe('orphanSeats', () => {
  const chart = hall({ count: 6, gaps: [3] }); // A-1..3 | aisle | A-4..6

  it('flags a seat left alone against a row end or an aisle', () => {
    expect(orphanSeats(chart, {}, ['A-2']).sort()).toEqual(['A-1', 'A-3']);
    expect(orphanSeats(chart, {}, ['A-3'])).toEqual([]);
    expect(orphanSeats(chart, {}, ['A-5']).sort()).toEqual(['A-4', 'A-6']);
  });

  it('flags a seat between the selection and a taken seat, not old lone seats', () => {
    expect(orphanSeats(chart, booked('A-4'), ['A-6'])).toEqual(['A-5']);
    expect(orphanSeats(chart, booked('A-1', 'A-3'), ['A-5']).sort()).toEqual(['A-4', 'A-6']);
    expect(orphanSeats(chart, {}, ['A-1', 'A-3'])).toEqual(['A-2']);
    expect(orphanSeats(chart, {}, ['nope'])).toEqual([]);
  });
});

describe('validateSelection', () => {
  const chart = hall({ count: 6, category: 'std', seats: { 1: { category: 'vip' }, 2: { category: 'vip' } } });

  it('reports limits, orphans by mode, and custom issues', () => {
    expect(validateSelection(chart, {}, ['A-3'])).toEqual([]);
    expect(validateSelection(chart, {}, ['A-1', 'A-2', 'A-3'], { maxSelected: 2 })).toEqual([
      { code: 'maxSelected', seatIds: ['A-3'], message: 'issues.maxSelected', level: 'error' },
    ]);
    expect(validateSelection(chart, {}, ['A-1', 'A-2', 'A-3'], { maxSelected: { categories: { vip: 1, std: 1 } } })).toEqual([
      { code: 'maxPerCategory', seatIds: ['A-2'], message: 'issues.maxPerCategory', level: 'error' },
    ]);
    expect(validateSelection(chart, {}, ['A-2'], { orphans: 'warn' })).toEqual([
      { code: 'orphan', seatIds: ['A-1'], message: 'issues.orphan', level: 'warning' },
    ]);
    expect(validateSelection(chart, {}, ['A-2'], { orphans: 'block' })[0]?.level).toBe('error');
    expect(validateSelection(chart, {}, ['A-2'], { orphans: false })).toEqual([]);
    const custom = { code: 'pairOnly', seatIds: ['A-2'], message: 'issues.pairOnly', level: 'error' as const };
    expect(validateSelection(chart, {}, ['A-2'], { validate: (s) => (s.length % 2 ? [custom] : []) })).toEqual([custom]);
  });
});

describe('scale', () => {
  it('stays fast on 80k seats', () => {
    // 8 sections x 100 rows x 100 seats, an aisle mid-row, ~70% booked (seeded).
    const objects = Array.from({ length: 8 }, (_, i): Section => section(Array.from({ length: 100 }, () => ({ count: 100, gaps: [50] })), { label: `S${i}`, x: (i % 4) * 4000, y: Math.floor(i / 4) * 4000 }));
    const chart: Chart = { focalPoint: { x: 6000, y: -500 }, objects };
    let seed = 1;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const status: Statuses = {};
    for (const o of objects) for (let r = 0; r < 100; r++) for (let s = 1; s <= 100; s++) if (rnd() < 0.7) status[`${o.label}-${String.fromCharCode(65 + (r % 26)).repeat(Math.floor(r / 26) + 1)}-${s}`] = 'booked';

    let t = performance.now();
    const first = best(chart, status, 4);
    const cold = performance.now() - t;
    t = performance.now();
    const warm = best(chart, status, 4);
    const hot = performance.now() - t;
    t = performance.now();
    validateSelection(chart, status, warm!.seats, { orphans: 'block', maxSelected: 10 });
    const check = performance.now() - t;
    console.log(`80k seats: cold ${cold.toFixed(1)}ms (expand + index + pick), warm ${hot.toFixed(1)}ms, validate ${check.toFixed(2)}ms`);
    expect(first?.seats).toHaveLength(4);
    expect(hot).toBeLessThan(50);
    expect(cold).toBeLessThan(1000);
  });
});
