// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { expandChart, validateChart, type Chart, type Section } from '@seatjs/core';
import {
  alignSnap,
  blockFromRect,
  distributeObjects,
  duplicateObjects,
  expandObject,
  explainErrors,
  fillOutline,
  hideSeats,
  inPolygon,
  isHidden,
  moveObjects,
  objectBounds,
  paintSeats,
  place,
  replaceCategory,
  resizeRow,
  rowFromDrag,
  sectionFromPolygon,
  template,
} from './edit';
import { unplace } from './canvas';
import { strings } from './strings';
import { createHistory } from './history';
import { Designer } from './index';

const chart: Chart = {
  version: 1,
  categories: [
    { key: 'vip', label: 'VIP', color: '#c00' },
    { key: 'std', label: 'Standard' },
  ],
  objects: [
    { type: 'shape', shape: 'stage', x: 0, y: -80, width: 300, height: 40 },
    { type: 'section', label: 'North', x: 0, y: 0, rows: [{ count: 4 }, { count: 5, seats: { 2: { hidden: true } } }], curve: 20 },
    { type: 'table', label: 'T1', x: 300, y: 0, seats: 6 },
  ],
};

describe('history', () => {
  it('undoes and redoes, and a drag is one step', () => {
    const h = createHistory(0);
    h.set(1);
    h.set(2); // drag start
    h.replace(3);
    h.replace(4); // drag end
    expect(h.present).toBe(4);
    h.undo();
    expect(h.present).toBe(1);
    h.undo();
    expect([h.present, h.canUndo, h.canRedo]).toEqual([0, false, true]);
    h.redo();
    h.redo();
    expect(h.present).toBe(4);
    h.undo();
    h.set(9); // a new edit drops the redo stack
    expect(h.canRedo).toBe(false);
  });
});

describe('Designer', () => {
  it('round-trips a chart unchanged and keeps it private', () => {
    const el = document.createElement('div');
    document.body.append(el);
    const d = new Designer(el, { chart });
    expect(d.getChart()).toEqual(chart);
    d.getChart().objects.pop();
    expect(d.getChart()).toEqual(chart);
    const next = moveObjects(chart, [1], 10, 0);
    d.setChart(next);
    expect(d.getChart()).toEqual(next);
    expect(el.querySelectorAll('.sjd-seat').length).toBe(expandChart(chart).seats.length);
    expect(el.querySelectorAll('.sjd-seat-hidden').length).toBe(1); // drawn as a ghost so it can come back
    d.destroy();
    expect(el.innerHTML).toBe('');
  });

  it('reports removedIds in onChange when a row shrinks or a section is renamed, and resets on setChart', async () => {
    const el = document.createElement('div');
    document.body.append(el);
    const events: string[][] = [];
    const d = new Designer(el, { chart, onChange: (_c, { removedIds }) => events.push(removedIds) });
    const svg = el.querySelector('.sjd-canvas svg') as SVGSVGElement;
    svg.setPointerCapture = () => {};
    svg.focus = () => {};
    const flush = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
    const fire = (node: EventTarget, type: string, extra?: object) => {
      node.dispatchEvent(Object.assign(new Event(type, { bubbles: true }), extra));
    };
    const clickObj = (selector: string) => {
      fire(el.querySelector(selector)!, 'pointerdown', { button: 0, pointerId: 1, clientX: 0, clientY: 0 });
      fire(svg, 'pointerup');
    };

    // Select the "North" section (object 1)
    await flush();
    clickObj('[data-i="1"] .sjd-seat');
    await flush();

    // Shrink row A from 4 seats to 2 -> North-A-3 and North-A-4 are removed
    const seatsA = el.querySelector('input[aria-label="Seats, A"]') as HTMLInputElement;
    seatsA.value = '2';
    fire(seatsA, 'change');
    await flush();
    expect(events.at(-1)).toEqual(['North-A-3', 'North-A-4']);

    // Rename section North -> South -> all original North-* seats are gone from the base chart
    const labelInput = [...el.querySelectorAll<HTMLInputElement>('label.sjd-field input[type="text"]')].find((i) => i.value === 'North')!;
    labelInput.value = 'South';
    fire(labelInput, 'change');
    await flush();
    expect(events.at(-1)).toEqual(['North-A-1', 'North-A-2', 'North-A-3', 'North-A-4', 'North-B-1', 'North-B-3', 'North-B-4', 'North-B-5']);

    // setChart resets the baseline IDs
    const renamed = d.getChart();
    d.setChart(renamed);
    await flush();
    clickObj('[data-i="1"] .sjd-seat');
    await flush();
    const nextSeatsA = el.querySelector('input[aria-label="Seats, A"]') as HTMLInputElement;
    nextSeatsA.value = '1';
    fire(nextSeatsA, 'change');
    await flush();
    expect(events.at(-1)).toEqual(['South-A-2']);

    d.destroy();
  });

  it('selects and removes the focal point via button and Delete key', async () => {
    const el = document.createElement('div');
    document.body.append(el);
    const withFocal: Chart = { ...chart, focalPoint: { x: 100, y: -40 } };
    const d = new Designer(el, { chart: withFocal });
    const svg = el.querySelector('.sjd-canvas svg') as SVGSVGElement;
    svg.setPointerCapture = () => {};
    svg.focus = () => {};
    const flush = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
    const fire = (node: EventTarget, type: string, extra?: object) => {
      node.dispatchEvent(Object.assign(new Event(type, { bubbles: true }), extra));
    };

    await flush();
    const hit = el.querySelector('[data-focal="1"]');
    expect(hit).toBeTruthy();

    // Select focal point -> shows focal point properties and Remove button
    fire(hit!, 'pointerdown', { button: 0, pointerId: 1, clientX: 0, clientY: 0 });
    fire(svg, 'pointerup');
    await flush();
    expect(el.querySelector('.sjd-focal-sel')).toBeTruthy();
    const removeBtn = [...el.querySelectorAll('button')].find((b) => b.textContent?.includes(strings.focalRemove))!;
    expect(removeBtn).toBeTruthy();

    // Remove via button
    removeBtn.click();
    await flush();
    expect(d.getChart().focalPoint).toBeUndefined();
    expect(el.querySelector('[data-focal="1"]')).toBeNull();

    // Restore focal point, select it, and remove via Delete key
    d.setChart(withFocal);
    await flush();
    fire(el.querySelector('[data-focal="1"]')!, 'pointerdown', { button: 0, pointerId: 1, clientX: 0, clientY: 0 });
    fire(svg, 'pointerup');
    await flush();
    fire(el.querySelector('.sjd')!, 'keydown', { key: 'Delete' });
    await flush();
    expect(d.getChart().focalPoint).toBeUndefined();
    expect(el.querySelector('[data-focal="1"]')).toBeNull();

    d.destroy();
  });

  it('drags a selected object through a pointermove sequence and rotates its handle by 15° steps', async () => {
    const el = document.createElement('div');
    document.body.append(el);
    const d = new Designer(el, { chart });
    const svg = el.querySelector('.sjd-canvas svg') as SVGSVGElement;
    svg.setPointerCapture = () => {};
    svg.focus = () => {};
    const flush = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
    const fire = (node: EventTarget, type: string, extra?: object) => {
      node.dispatchEvent(Object.assign(new Event(type, { bubbles: true }), extra));
    };
    // The view is the untouched default (happy-dom never sizes the SVG, so no fit runs): x -400, y -300, k 1.
    // So a chart point is (clientX - 400, clientY - 300); dragging by N client px moves the object by N units.

    await flush();
    // Turn off grid snapping so the drag/rotate geometry is exact (no grid or smart-guide rounding).
    (el.querySelector(`[aria-label="${strings.snap}"]`) as HTMLButtonElement).click();
    await flush();

    // Select table T1 (object 2, at 300,0), then drag its rotate handle from 0° to 90° with Shift held (→ 15° steps).
    // A flush between each event lets Preact commit the new drag state the next handler reads.
    fire(el.querySelector('[data-i="2"] .sjd-seat')!, 'pointerdown', { button: 0, pointerId: 1, clientX: 50, clientY: 50 });
    fire(svg, 'pointerup');
    await flush();
    const rot = el.querySelector('[data-h="rot"]')!;
    fire(rot, 'pointerdown', { button: 0, pointerId: 1, clientX: 800, clientY: 300 }); // chart (400,0): angle 0 from T1
    await flush();
    fire(svg, 'pointermove', { clientX: 700, clientY: 400, shiftKey: true }); // chart (300,100): angle 90
    await flush();
    fire(svg, 'pointerup');
    await flush();
    expect(d.getChart().objects[2]!.rotation).toBe(90);

    // Now drive a real move through a two-step pointermove sequence: +30x, then +30x/+60y.
    fire(el.querySelector('[data-i="2"] .sjd-seat')!, 'pointerdown', { button: 0, pointerId: 1, clientX: 50, clientY: 50 });
    await flush();
    fire(svg, 'pointermove', { clientX: 80, clientY: 50 });
    await flush();
    fire(svg, 'pointermove', { clientX: 80, clientY: 110 });
    await flush();
    fire(svg, 'pointerup');
    await flush();
    const t1 = d.getChart().objects[2]!;
    expect([t1.x, t1.y, t1.rotation]).toEqual([330, 60, 90]);

    d.destroy();

    // Pure round-trip: unplace is the inverse of place for any placed, rotated object.
    const o = { type: 'text' as const, text: 'x', x: 40, y: -25, rotation: 37 };
    const p = { x: 12.5, y: -8 };
    const back = place(unplace(p, o), o);
    expect(back.x).toBeCloseTo(p.x);
    expect(back.y).toBeCloseTo(p.y);
  });

  it('uploads and removes a background floor plan and resets the file input', async () => {
    const el = document.createElement('div');
    document.body.append(el);
    const origImage = globalThis.Image;
    const origCreate = URL.createObjectURL;
    const origRevoke = URL.revokeObjectURL;
    const revoke = vi.fn();
    URL.createObjectURL = vi.fn(() => 'blob:floor-plan');
    URL.revokeObjectURL = revoke;
    globalThis.Image = class {
      naturalWidth = 1000;
      naturalHeight = 500;
      onload: (() => void) | null = null;
      set src(_v: string) {
        this.onload?.();
      }
    } as unknown as typeof Image;

    try {
      const d = new Designer(el, { chart });
      const flush = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
      await flush();

      const input = el.querySelector(`input[type="file"][aria-label="${strings.background}"]`) as HTMLInputElement;
      expect(input.hidden).toBe(true);
      const file = new File(['x'], 'hall.png', { type: 'image/png' });
      Object.defineProperty(input, 'files', { value: [file], configurable: true });
      Object.defineProperty(input, 'value', { value: 'C:\\fakepath\\hall.png', writable: true, configurable: true });
      input.dispatchEvent(new Event('change', { bubbles: true }));
      await flush();

      expect(el.querySelector('.sjd-bg-name')?.textContent).toBe('hall.png');
      expect(el.querySelector('.sjd-canvas image')?.getAttribute('href')).toBe('blob:floor-plan');

      const removeBtn = [...el.querySelectorAll('button')].find((b) => b.textContent?.includes(strings.backgroundRemove))!;
      expect(removeBtn.className).toContain('sjd-btn-danger');
      removeBtn.click();
      await flush();

      expect(revoke).toHaveBeenCalledWith('blob:floor-plan');
      expect(el.querySelector('.sjd-canvas image')).toBeNull();
      expect(input.value).toBe('');
      d.destroy();
    } finally {
      globalThis.Image = origImage;
      URL.createObjectURL = origCreate;
      URL.revokeObjectURL = origRevoke;
    }
  });

  it('opens the start-from picker when empty, reopens it over objects, and runs the first-run coach', async () => {
    const el = document.createElement('div');
    document.body.append(el);
    const sample: Chart = { version: 1, objects: [{ type: 'table', label: 'S1', seats: 6 }] };
    const d = new Designer(el, { samples: [{ label: 'Sample theatre', hint: 'Explore it', chart: sample }] });
    const flush = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
    await flush();

    // Empty chart => picker is the first thing shown, with a tile per template + the sample + upload + blank.
    const picker = () => el.querySelector('.sjd-empty');
    expect(picker()).toBeTruthy();
    const tiles = [...el.querySelectorAll('.sjd-template strong')].map((s) => s.textContent);
    expect(tiles).toEqual([strings.theatre, strings.grid, strings.banquet, 'Sample theatre', strings.startUpload, strings.blank]);

    // The empty-state coach is a numbered list, not the bare "nothing selected" line.
    expect(el.querySelector('.sjd-coach')).toBeTruthy();
    expect(el.textContent).not.toContain(strings.nothingSelected);

    // Pick the Theatre template => chart gets objects and the picker closes.
    const theatreTile = [...el.querySelectorAll('.sjd-template')].find((b) => b.querySelector('strong')?.textContent === strings.theatre) as HTMLButtonElement;
    theatreTile.click();
    await flush();
    expect(d.getChart().objects.length).toBeGreaterThan(0);
    expect(picker()).toBeNull();

    // Coach step 1 activates the Section tool (coach still shows: nothing is selected).
    const draw = [...el.querySelectorAll('.sjd-coach button')].find((b) => b.textContent === strings.coachStep1Do) as HTMLButtonElement;
    draw.click();
    await flush();
    expect(el.querySelector('.sjd-canvas')?.getAttribute('data-tool')).toBe('section');

    // The Templates toolbar button reopens the picker even though the chart has objects.
    const templatesBtn = el.querySelector(`.sjd-toolbar button[aria-label="${strings.templates}"]`) as HTMLButtonElement;
    templatesBtn.click();
    await flush();
    expect(picker()).toBeTruthy();

    // Picking a template now confirms before replacing; decline keeps the chart.
    const before = d.getChart();
    const confirm = vi.fn(() => false);
    const origConfirm = globalThis.confirm;
    globalThis.confirm = confirm;
    (el.querySelector('.sjd-template') as HTMLButtonElement).click();
    await flush();
    expect(confirm).toHaveBeenCalled();
    expect(d.getChart()).toEqual(before);
    globalThis.confirm = origConfirm;

    // The picker's close button dismisses it without touching the chart.
    const closeBtn = el.querySelector(`.sjd-empty-head button[aria-label="${strings.close}"]`) as HTMLButtonElement;
    closeBtn.click();
    await flush();
    expect(picker()).toBeNull();
    d.destroy();
  });

  it('opens the floor-plan file picker from the upload tile', async () => {
    const el = document.createElement('div');
    document.body.append(el);
    const d = new Designer(el, {});
    const flush = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
    await flush();

    const bgInput = el.querySelector(`input[type="file"][aria-label="${strings.background}"]`) as HTMLInputElement;
    const clicked = vi.fn();
    bgInput.click = clicked;
    const uploadTile = [...el.querySelectorAll('.sjd-template')].find((b) => b.querySelector('strong')?.textContent === strings.startUpload) as HTMLButtonElement;
    uploadTile.click();
    await flush();
    expect(clicked).toHaveBeenCalled();
    expect(el.querySelector('.sjd-empty')).toBeNull(); // the tile also dismisses the picker
    d.destroy();
  });

  it('shows instant toolbar tooltips on hover/focus and seat ID preview for sections and tables', async () => {
    const el = document.createElement('div');
    document.body.append(el);
    const d = new Designer(el, { chart });
    const svg = el.querySelector('.sjd-canvas svg') as SVGSVGElement;
    svg.setPointerCapture = () => {};
    svg.focus = () => {};
    const flush = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
    const fire = (node: EventTarget, type: string, extra?: object) => {
      node.dispatchEvent(Object.assign(new Event(type, { bubbles: true }), extra));
    };

    await flush();
    const rowBtn = el.querySelector(`.sjd-toolbar button[aria-label="${strings.row} (R)"]`) as HTMLButtonElement;
    expect(rowBtn).toBeTruthy();
    expect(rowBtn.getAttribute('title')).toBeNull();

    // Hover shows custom tooltip with title, key, and description; leave hides it
    fire(rowBtn, 'mouseenter');
    await flush();
    let tip = el.querySelector('[role="tooltip"]');
    expect(tip?.textContent).toContain(strings.row);
    expect(tip?.textContent).toContain('R');
    expect(tip?.textContent).toContain(strings.tipRow);
    fire(rowBtn, 'mouseleave');
    await flush();
    expect(el.querySelector('[role="tooltip"]')).toBeNull();

    // Focus also shows tooltip and blur hides it
    fire(rowBtn, 'focus');
    await flush();
    expect(el.querySelector('[role="tooltip"]')?.textContent).toContain(strings.tipRow);
    fire(rowBtn, 'blur');
    await flush();
    expect(el.querySelector('[role="tooltip"]')).toBeNull();

    // Select section "North" (4 + 5 - 1 hidden = 8 seats) -> Seat ID preview shown
    fire(el.querySelector('[data-i="1"] .sjd-seat')!, 'pointerdown', { button: 0, pointerId: 1, clientX: 0, clientY: 0 });
    fire(svg, 'pointerup');
    await flush();
    expect(el.querySelector('.sjd-seat-ids')?.textContent).toBe(`${strings.seatIds}: North-A-1 … North-B-5 (8)`);

    // Select table "T1" (6 seats) -> Seat ID preview shown
    fire(el.querySelector('[data-i="2"] .sjd-seat')!, 'pointerdown', { button: 0, pointerId: 1, clientX: 0, clientY: 0 });
    fire(svg, 'pointerup');
    await flush();
    expect(el.querySelector('.sjd-seat-ids')?.textContent).toBe(`${strings.seatIds}: T1-1 … T1-6 (6)`);

    d.destroy();
  });
});

describe('edits', () => {
  it('paints seats and folds a uniform row back into row.category', () => {
    let c = paintSeats(chart, [[1, 0, 1], [1, 0, 2]], 'vip');
    let s = c.objects[1] as Section;
    expect(s.rows[0]).toEqual({ count: 4, seats: { 1: { category: 'vip' }, 2: { category: 'vip' } } });
    c = paintSeats(c, [[1, 0, 3], [1, 0, 4]], 'vip');
    s = c.objects[1] as Section;
    expect(s.rows[0]).toEqual({ count: 4, category: 'vip' });
    // Row 1 has a hidden seat at 2: it keeps its override, and the other seats fold.
    c = paintSeats(c, [[1, 1, 1], [1, 1, 3], [1, 1, 4], [1, 1, 5]], 'std');
    expect((c.objects[1] as Section).rows[1]).toEqual({ count: 5, category: 'std', seats: { 2: { hidden: true } } });
    c = paintSeats(c, [[1, 0, 1], [1, 0, 2], [1, 0, 3], [1, 0, 4]], undefined);
    expect((c.objects[1] as Section).rows[0]).toEqual({ count: 4 });
    expect((chart.objects[1] as Section).rows[0]).toEqual({ count: 4 }); // input untouched
    expect(validateChart(c)).toEqual([]);
  });

  it('renames and removes a category everywhere', () => {
    const painted = paintSeats(paintSeats(chart, [[2]], 'vip'), [[1, 0, 1]], 'vip');
    const renamed = replaceCategory(painted, 'vip', 'gold');
    expect(JSON.stringify(renamed)).not.toContain('"vip"');
    expect(validateChart(renamed)).toEqual([]);
    const removed = replaceCategory(renamed, 'gold', undefined);
    expect(JSON.stringify(removed)).not.toContain('gold');
    expect(validateChart(removed)).toEqual([]);
  });

  it('duplicates without seat ID clashes', () => {
    const clash: Chart = { version: 1, objects: [rowFromDrag({ x: 0, y: 0 }, { x: 108, y: 0 }), blockFromRect({ x: 0, y: 50, width: 72, height: 36 })] };
    expect(validateChart(clash).length).toBeGreaterThan(0); // both unlabelled sections start at row A
    const [two, idx] = duplicateObjects({ version: 1, objects: [clash.objects[0]!] }, [0]);
    expect(idx).toEqual([1]);
    const [four] = duplicateObjects(two, [0, 1]);
    expect(validateChart(four)).toEqual([]);
    const [tables] = duplicateObjects(chart, [1, 2]);
    expect(validateChart(tables)).toEqual([]);
    expect((tables.objects[3] as Section).label).toBe('North 2');
    // The copies sit beside the originals, not on top of them.
    const src = objectBounds(chart.objects[2]!);
    expect(objectBounds(tables.objects[4]!).x).toBeGreaterThan(src.x + src.width);
  });

  it('paints "None" inside a categorised section as an explicit null', () => {
    const c: Chart = { version: 1, categories: [{ key: 'std', label: 'S' }], objects: [{ type: 'section', category: 'std', rows: [{ count: 3 }] }] };
    const out = paintSeats(c, [[0, 0, 2]], undefined);
    expect((out.objects[0] as Section).rows[0]).toEqual({ count: 3, seats: { 2: { category: null } } });
    expect(expandChart(out).seats.map((s) => s.category)).toEqual(['std', undefined, 'std']);
    expect(validateChart(out)).toEqual([]);
  });

  it('hides and shows seats, and painting a hidden seat shows it', () => {
    const hidden = hideSeats(chart, [[1, 0, 2]], true);
    expect((hidden.objects[1] as Section).rows[0]).toEqual({ count: 4, seats: { 2: { hidden: true } } });
    expect(hideSeats(hidden, [[1, 0, 2]], false).objects[1]).toEqual(chart.objects[1]);
    expect((paintSeats(hidden, [[1, 0, 2]], 'vip').objects[1] as Section).rows[0]!.seats?.[2]).toEqual({ category: 'vip' });
    expect(resizeRow({ count: 5, seats: { 2: { hidden: true }, 5: { label: 'x' } } }, 3)).toEqual({ count: 3, seats: { 2: { hidden: true } } });
  });

  it('spaces objects evenly between the outer two', () => {
    const c: Chart = { objects: [0, 30, 300].map((x) => ({ type: 'booth' as const, label: `B${x}`, x, y: 0 })) };
    expect(distributeObjects(c, [0, 1, 2], 'x').objects.map((o) => o.x)).toEqual([0, 150, 300]);
  });

  it('explains validation errors in plain words, grouped', () => {
    const c: Chart = {
      objects: [
        { type: 'table', label: 'T1', seats: 6 },
        { type: 'table', label: 'T1', seats: 6, x: 200 },
        { type: 'section', label: 'S', rows: [{ count: 0 }] },
      ],
    };
    expect(explainErrors(validateChart(c), c, strings).map((x) => x.text)).toEqual(['Section S, row 1, has no seats.']);
    const tables = { ...c, objects: c.objects.slice(0, 2) };
    expect(validateChart(tables)).toHaveLength(6); // one per clashing chair
    expect(explainErrors(validateChart(tables), tables, strings)).toEqual([{ text: 'Two tables are named T1; seat IDs would clash.', hint: strings.hintRename, i: 1 }]);
  });

  it('ships templates that validate', () => {
    for (const k of ['theatre', 'grid', 'banquet'] as const) expect(validateChart(template(k, strings))).toEqual([]);
  });

  it('snaps edges and centres to other objects within tolerance', () => {
    const other = { x: 100, y: 100, width: 50, height: 50 };
    // Left edge 3 units right of the other's right edge; y centre 2 below its centre.
    expect(alignSnap({ x: 153, y: 102, width: 20, height: 50 }, [other], 5)).toEqual({ dx: -3, dy: -2, gx: 150, gy: 100 });
    expect(alignSnap({ x: 300, y: 300, width: 20, height: 20 }, [other], 5)).toEqual({ dx: 0, dy: 0, gx: undefined, gy: undefined });
  });

  it('draws rows, blocks and polygon sections that expand as drawn', () => {
    const row = rowFromDrag({ x: 0, y: 0 }, { x: 0, y: 180 });
    expect(row).toMatchObject({ x: 0, y: 90, rotation: 90, rows: [{ count: 6 }] });
    const block = blockFromRect({ x: 0, y: 0, width: 108, height: 72 });
    expect(block.rows).toHaveLength(3);
    expect(expandChart({ objects: [block] }).seats[0]).toMatchObject({ x: 0, y: 0 });
    const sec = sectionFromPolygon([{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 150 }, { x: 0, y: 150 }], 'S');
    expect(sec.rows).toEqual([{ count: 5 }, { count: 5 }, { count: 5 }, { count: 5 }]);
    for (const s of expandChart({ objects: [sec] }).seats) {
      expect(s.x).toBeGreaterThan(0);
      expect(s.x).toBeLessThan(200);
      expect(s.y).toBeGreaterThan(0);
      expect(s.y).toBeLessThan(150);
    }
  });

  it('fills a polygon outline with rows, and keeps a curved section inside it', () => {
    const tri = [{ x: 0, y: 0 }, { x: 400, y: 0 }, { x: 200, y: 300 }];
    const sec = sectionFromPolygon(tri, 'V');
    const counts = sec.rows.map((r) => r.count);
    expect(counts[0]).toBeGreaterThan(counts[counts.length - 1]!); // wide at the top, narrow at the tip
    const seats = expandChart({ objects: [sec] }).seats;
    expect(seats.length).toBeGreaterThan(20);
    const half = 15;
    for (const s of seats) for (const [dx, dy] of [[-half, -half], [half, -half], [half, half], [-half, half]] as const) expect(inPolygon({ x: s.x + dx, y: s.y + dy }, tri)).toBe(true);
    // Seat numbers start at 1 in every row.
    expect(seats.filter((s) => s.ref.position === 1).length).toBe(sec.rows.length);
    // A curve bends rows outward; refilling hides what would fall outside.
    const curved = fillOutline({ ...sec, curve: 60 });
    for (const s of expandChart({ objects: [curved] }).seats) expect(inPolygon(s, tri)).toBe(true);
  });

  it('expandObject matches expandChart seat IDs, order and refs, keeping hidden seats at their refs', () => {
    const sec = chart.objects[1] as Section;
    const fromCore = expandChart({ objects: [sec] }).seats;
    const fromDesigner = expandObject(sec).seats;
    const shown = fromDesigner.filter((s) => !isHidden(sec, s.ref.row, s.ref.position));
    expect(shown.map((s) => ({ id: s.id, ref: s.ref }))).toEqual(fromCore.map((s) => ({ id: s.id, ref: s.ref })));
    const hidden = fromDesigner.filter((s) => isHidden(sec, s.ref.row, s.ref.position));
    expect(hidden.map((s) => s.ref)).toEqual([{ object: 0, row: 1, position: 2 }]);
  });
});
