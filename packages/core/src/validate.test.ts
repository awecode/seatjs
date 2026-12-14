import { describe, expect, it } from 'vitest';
import { fromGrid } from './chart';
import { validateChart } from './validate';

const paths = (chart: unknown) => validateChart(chart).map((e) => e.message);

describe('validateChart', () => {
  it('accepts a valid chart and a converted grid', () => {
    expect(paths({ objects: [{ type: 'section', label: 'N', rows: [{ count: 2 }] }] })).toEqual([]);
    expect(paths(fromGrid({ rows: 1, columns: 2, seats: [{ index: { row: 0, col: 0 }, label: 'A1' }] }))).toEqual([]);
  });

  it('reports structural errors with precise paths', () => {
    expect(
      paths({
        objects: [
          { type: 'text', text: 'hi' },
          { type: 'shape' },
          { type: 'section', rows: [{ count: 0 }, { count: 1.5, cuve: 3 }], align: 'left' },
          { type: 'sofa' },
        ],
      }),
    ).toEqual([
      'objects[2].rows[0].count must be >= 1',
      'objects[2].rows[1].count must be integer',
      'objects[2].rows[1].cuve is not allowed',
      'objects[2].align must be one of center, start',
      'objects[3].type must be one of section, table, booth, area, shape, text, image',
    ]);
    expect(paths(null)).toEqual(['chart must be object']);
    expect(paths({})).toEqual(['objects is required']);
  });

  it('checks references and duplicate seat IDs', () => {
    const errors = validateChart({
      categories: [{ key: 'gold', label: 'Gold' }, { key: 'gold', label: 'Again' }],
      objects: [
        { type: 'section', label: 'N', category: 'silver', rows: [{ count: 2, seats: { 3: { category: 'gold' } } }] },
        { type: 'booth', label: 'N-A-1' },
      ],
    });
    expect(errors.map((e) => e.path)).toEqual(['categories[1].key', 'objects[0].category', 'objects[0].rows[0].seats.3', 'objects[1]']);
    expect(errors[3]!.message).toBe('objects[1] seat ID "N-A-1" is already used by objects[0]');
  });

  it('accepts category null and rejects seat keys that are not positions', () => {
    const chart = (seats: object) => ({ categories: [{ key: 'g', label: 'G' }], objects: [{ type: 'section', category: 'g', rows: [{ count: 2, category: null, seats }] }] });
    expect(validateChart(chart({ 1: { category: null } }))).toEqual([]);
    expect(validateChart(chart({ x: {} })).map((e) => e.message)).toEqual(['objects[0].rows[0].seats.x is not a valid key']);
  });
});
