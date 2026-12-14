/**
 * Pure chart edits. Every function returns a new chart and leaves its input untouched, so history
 * snapshots stay valid and core's `expandChart` cache (keyed by object identity) stays correct.
 */
import { expandChart, SEAT_SIZE, type Chart, type ChartError, type ChartObject, type ExpandedChart, type Point, type Rect, type Section } from '@seatjs/core';
import { fmt, type Strings } from './strings';

export const SPACING = 36;

const objectCache = new WeakMap<ChartObject, ExpandedChart>();

/** A section with every `hidden` flag dropped. Hidden seats keep their space, so nothing moves. */
const unhide = (s: Section): Section => ({
  ...s,
  rows: s.rows.map((r) => (r.seats ? { ...r, seats: Object.fromEntries(Object.entries(r.seats).map(([p, { hidden: _, ...rest }]) => [p, rest])) } : r)),
});

/**
 * One object expanded on its own (cached by identity), for drawing, bounds and hit refs. Hidden
 * section seats are included, so the designer can draw them as ghosts and bring them back.
 */
export function expandObject(o: ChartObject): ExpandedChart {
  let e = objectCache.get(o);
  if (!e) objectCache.set(o, (e = expandChart({ objects: [o.type === 'section' ? unhide(o) : o] })));
  return e;
}

const rad = (deg: number) => (deg * Math.PI) / 180;

/** A local point of `o` in chart coordinates. */
export function place(p: Point, o: { x?: number; y?: number; rotation?: number }): Point {
  const a = rad(o.rotation ?? 0);
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  return { x: (o.x ?? 0) + p.x * cos - p.y * sin, y: (o.y ?? 0) + p.x * sin + p.y * cos };
}

/** Axis-aligned bounds, including a section's outline (core's bounds cover seats only). */
export function objectBounds(o: ChartObject): Rect {
  const e = expandObject(o);
  const b = e.bounds;
  if (o.type !== 'section' || !o.outline?.length) return b;
  let [x0, y0, x1, y1] = e.seats.length ? [b.x, b.y, b.x + b.width, b.y + b.height] : [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of o.outline.map((pt) => place(pt, o))) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

export const unionRect = (rs: Rect[]): Rect | undefined => {
  if (!rs.length) return undefined;
  const x0 = Math.min(...rs.map((r) => r.x));
  const y0 = Math.min(...rs.map((r) => r.y));
  const x1 = Math.max(...rs.map((r) => r.x + r.width));
  const y1 = Math.max(...rs.map((r) => r.y + r.height));
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
};

/** Each row's displayed label (its override, else the generated one), by 0-based row. */
export function rowNames(s: Section): string[] {
  const out: string[] = [];
  for (const seat of expandObject(s).seats) out[seat.ref.row] ??= seat.row!;
  return out;
}

/** Whether a section seat is hidden in the chart (`expandObject` still draws it). */
export const isHidden = (o: ChartObject | undefined, row: number, position: number) => o?.type === 'section' && !!o.rows[row]?.seats?.[position]?.hidden;

const replaceAt = <T>(list: readonly T[], i: number, v: T) => list.map((x, j) => (j === i ? v : x));

export function updateObject(chart: Chart, i: number, patch: Partial<ChartObject>): Chart {
  return { ...chart, objects: replaceAt(chart.objects, i, { ...chart.objects[i]!, ...patch } as ChartObject) };
}

export function addObject(chart: Chart, o: ChartObject): Chart {
  return { ...chart, objects: [...chart.objects, o] };
}

export function removeObjects(chart: Chart, idx: readonly number[]): Chart {
  return { ...chart, objects: chart.objects.filter((_, i) => !idx.includes(i)) };
}

export function moveObjects(chart: Chart, idx: readonly number[], dx: number, dy: number): Chart {
  return {
    ...chart,
    objects: chart.objects.map((o, i) => (idx.includes(i) ? { ...o, x: (o.x ?? 0) + dx, y: (o.y ?? 0) + dy } : o)),
  };
}

const labelOf = (o: ChartObject) => (o.type === 'text' ? o.text : o.type === 'image' ? undefined : o.label);

/** `base` if no object uses it, else the next free "base 2" / "T3"-style label. */
export function uniqueLabel(chart: Chart, base: string): string {
  const used = new Set(chart.objects.map(labelOf));
  if (!used.has(base)) return base;
  const m = /^(.*?)(\d+)$/.exec(base);
  const stem = m ? m[1]! : `${base} `;
  for (let n = m ? Number(m[2]) + 1 : 2; ; n++) if (!used.has(stem + n)) return stem + n;
}

/**
 * Unlabelled sections share one seat-ID namespace (`A-1`), so each new one starts its row letters
 * after the last letter any other unlabelled section uses.
 */
export function nextRowStart(chart: Chart): number {
  let next = 1;
  for (const o of chart.objects) {
    if (o.type !== 'section' || o.label) continue;
    next = Math.max(next, (o.rowLabels?.start ?? 1) + o.rows.length * (o.rowLabels?.step ?? 1));
  }
  return next;
}

/** Give a new or copied object labels that keep every seat ID unique. */
export function relabel(chart: Chart, o: ChartObject): ChartObject {
  if (o.type === 'section' && !o.label) {
    const start = nextRowStart(chart);
    return start === 1 ? o : { ...o, rowLabels: { ...o.rowLabels, start } };
  }
  if (o.type === 'text' || o.type === 'image' || o.type === 'shape' || !o.label) return o;
  return { ...o, label: uniqueLabel(chart, o.label) };
}

/**
 * Copies of the given objects, placed beside the originals (the selection's width plus one seat
 * spacing to the right) and relabelled; returns the chart and the copies' indices.
 */
export function duplicateObjects(chart: Chart, idx: readonly number[]): [Chart, number[]] {
  const dx = Math.round(unionRect(idx.map((i) => objectBounds(chart.objects[i]!)))!.width + SPACING);
  let out = chart;
  for (const i of idx) {
    const o = chart.objects[i]!;
    out = addObject(out, relabel(out, { ...structuredClone(o), x: (o.x ?? 0) + dx }));
  }
  return [out, idx.map((_, k) => chart.objects.length + k)];
}

/** A painted seat: object index, plus row and 1-based position inside a section. */
export type SeatRef = [object: number, row?: number, position?: number];

/**
 * Set the category of the given seats. Section seats get per-seat overrides, then any row whose
 * seats now all agree is folded back into `row.category` so the chart stays compact. Tables, booths
 * and areas carry one category for the whole object. Painting a hidden seat brings it back.
 */
export function paintSeats(chart: Chart, refs: readonly SeatRef[], category: string | undefined): Chart {
  const objects = [...chart.objects];
  const touched = new Map<number, Set<number>>();
  for (const [i, r, p] of refs) {
    const o = objects[i]!;
    if (o.type === 'section' && r !== undefined && p !== undefined) {
      const sec = (objects[i] = touched.has(i) ? o : { ...o, rows: [...(o as Section).rows] }) as Section;
      if (!touched.has(i)) touched.set(i, new Set());
      const row = sec.rows[r]!;
      const { hidden: _, ...over } = row.seats?.[p] ?? {};
      sec.rows[r] = { ...row, seats: { ...row.seats, [p]: { ...over, category: category ?? null } } };
      touched.get(i)!.add(r);
    } else if (o.type === 'table' || o.type === 'booth' || o.type === 'area' || o.type === 'section') {
      objects[i] = { ...o, category };
    }
  }
  for (const [i, rows] of touched) {
    const sec = objects[i] as Section;
    for (const r of rows) sec.rows[r] = foldRow(sec.rows[r]!, sec.category);
  }
  return { ...chart, objects };
}

type Row = Section['rows'][number];

/** Hide (or show) section seats. Other refs are skipped: only section seats can be hidden. */
export function hideSeats(chart: Chart, refs: readonly SeatRef[], hidden: boolean): Chart {
  const objects = [...chart.objects];
  for (const [i, r, p] of refs) {
    const o = objects[i]!;
    if (o.type !== 'section' || r === undefined || p === undefined) continue;
    const row = o.rows[r]!;
    const { hidden: _, ...rest } = row.seats?.[p] ?? {};
    const seats: NonNullable<Row['seats']> = { ...row.seats, [p]: hidden ? { ...rest, hidden } : rest };
    if (!Object.keys(seats[p]!).length) delete seats[p];
    const { seats: _s, ...bare } = row;
    objects[i] = { ...o, rows: replaceAt(o.rows, r, Object.keys(seats).length ? { ...bare, seats } : bare) };
  }
  return { ...chart, objects };
}

/** A row resized to `count` seats, dropping overrides for positions that no longer exist. */
export function resizeRow(row: Row, count: number): Row {
  const { seats: old, ...bare } = row;
  const seats = Object.fromEntries(Object.entries(old ?? {}).filter(([p]) => Number(p) <= count));
  return { ...bare, count, ...(Object.keys(seats).length && { seats }) };
}

/**
 * Store each seat's category at the highest level it can live: the row when all its shown seats
 * agree, the seat otherwise. `null` is an explicit "no category" that stops inheritance; it is
 * written only where something above would otherwise leak in.
 */
function foldRow(row: Row, sectionCategory: string | undefined): Row {
  const above = sectionCategory ?? null;
  const inherited = row.category !== undefined ? row.category : above;
  const eff = (p: number) => {
    const c = row.seats?.[p]?.category;
    return c !== undefined ? c : inherited;
  };
  const shown = Array.from({ length: row.count }, (_, k) => k + 1).filter((p) => !row.seats?.[p]?.hidden);
  const first = eff(shown[0] ?? 1);
  const rowCat = shown.every((p) => eff(p) === first) ? first : inherited;
  const seats: NonNullable<Row['seats']> = {};
  for (const [p, { category: _, ...rest }] of Object.entries(row.seats ?? {})) {
    const e = eff(Number(p));
    const over = e === rowCat || rest.hidden ? rest : { ...rest, category: e };
    if (Object.keys(over).length) seats[p] = over;
  }
  const { category: _c, seats: _s, ...out } = row;
  return {
    ...out,
    ...(rowCat !== above && { category: rowCat }),
    ...(Object.keys(seats).length && { seats }),
  };
}

/** Rename (`to` a key) or drop (`to` undefined) a category everywhere the chart points at it. */
export function replaceCategory(chart: Chart, from: string, to: string | undefined): Chart {
  const fix = <T extends { category?: string | null }>(x: T): T => {
    if (x.category !== from) return x;
    const { category: _, ...rest } = x;
    return (to === undefined ? rest : { ...rest, category: to }) as T;
  };
  return {
    ...chart,
    categories: chart.categories?.flatMap((c) => (c.key !== from ? [c] : to === undefined ? [] : [{ ...c, key: to }])),
    objects: chart.objects.map((o) => {
      if (o.type === 'section') {
        const rows = o.rows.map((row) => {
          const seats = row.seats && Object.fromEntries(Object.entries(row.seats).map(([p, s]) => [p, fix(s)]));
          return fix({ ...row, ...(seats && { seats }) });
        });
        return fix({ ...o, rows });
      }
      return 'category' in o ? fix(o) : o;
    }),
  };
}

/** Drop a floor and unassign every object on it. */
export function removeFloor(chart: Chart, key: string): Chart {
  const floors = chart.floors?.filter((f) => f.key !== key);
  return {
    ...chart,
    floors: floors?.length ? floors : undefined,
    objects: chart.objects.map((o) => {
      if (o.floor !== key) return o;
      const { floor: _, ...rest } = o;
      return rest as ChartObject;
    }),
  };
}

export type Align = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';

/** Align objects' bounds to the bounds of the whole selection. */
export function alignObjects(chart: Chart, idx: readonly number[], how: Align): Chart {
  const boxes = idx.map((i) => objectBounds(chart.objects[i]!));
  const all = unionRect(boxes)!;
  let out = chart;
  idx.forEach((i, k) => {
    const b = boxes[k]!;
    const dx =
      how === 'left' ? all.x - b.x : how === 'right' ? all.x + all.width - b.x - b.width : how === 'center' ? all.x + all.width / 2 - b.x - b.width / 2 : 0;
    const dy =
      how === 'top' ? all.y - b.y : how === 'bottom' ? all.y + all.height - b.y - b.height : how === 'middle' ? all.y + all.height / 2 - b.y - b.height / 2 : 0;
    out = moveObjects(out, [i], dx, dy);
  });
  return out;
}

/** Space three or more objects so the gaps between their bounds are equal; the two ends stay put. */
export function distributeObjects(chart: Chart, idx: readonly number[], axis: 'x' | 'y'): Chart {
  const [pos, size] = axis === 'x' ? (['x', 'width'] as const) : (['y', 'height'] as const);
  const items = idx.map((i) => ({ i, b: objectBounds(chart.objects[i]!) })).sort((a, b) => a.b[pos] + a.b[size] / 2 - (b.b[pos] + b.b[size] / 2));
  if (items.length < 3) return chart;
  const first = items[0]!.b;
  const last = items[items.length - 1]!.b;
  const gap = (last[pos] + last[size] - first[pos] - items.reduce((n, { b }) => n + b[size], 0)) / (items.length - 1);
  let out = chart;
  let at = first[pos];
  for (const { i, b } of items) {
    const d = round(at - b[pos]);
    if (d) out = moveObjects(out, [i], axis === 'x' ? d : 0, axis === 'y' ? d : 0);
    at += b[size] + gap;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Drawing: turn a gesture into a new object.

const round = (v: number) => Math.round(v * 100) / 100;

/** A one-row section from a drag: seats every `SPACING` from `a` to `b`. */
export function rowFromDrag(a: Point, b: Point): Section {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const rotation = round((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI);
  return {
    type: 'section',
    x: round((a.x + b.x) / 2),
    y: round((a.y + b.y) / 2),
    ...(rotation && { rotation }),
    rows: [{ count: Math.max(1, Math.round(len / SPACING) + 1) }],
  };
}

/** A block of rows filling a dragged rectangle (seat centres on its edges). */
export function blockFromRect(r: Rect): Section {
  return {
    type: 'section',
    x: round(r.x + r.width / 2),
    y: round(r.y),
    rows: Array.from({ length: Math.max(1, Math.round(r.height / SPACING) + 1) }, () => ({
      count: Math.max(1, Math.round(r.width / SPACING) + 1),
    })),
  };
}

/** A labelled section with a polygon outline, filled with rows that fit inside it. */
export function sectionFromPolygon(points: readonly Point[], label: string): Section {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const at = { x: round((Math.min(...xs) + Math.max(...xs)) / 2), y: round((Math.min(...ys) + Math.max(...ys)) / 2) };
  return fillOutline({ type: 'section', label, ...at, rows: [{ count: 1 }], outline: points.map((p) => ({ x: round(p.x - at.x), y: round(p.y - at.y) })) });
}

/**
 * Replace a section's rows with rows that fill its outline: seats on a grid at the section's
 * spacing, kept where the whole seat fits inside. Each row is trimmed to its first and last
 * fitting seat (so numbering starts at 1) and misses in between are hidden. If the section curves,
 * seats the curve pushes outside are hidden too. The origin moves to the first row.
 */
export function fillOutline(s: Section): Section {
  const poly = s.outline ?? [];
  const sp = s.seatSpacing ?? SPACING;
  const rs = s.rowSpacing ?? SPACING;
  const xs = poly.map((p) => p.x);
  const ys = poly.map((p) => p.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const m = SEAT_SIZE / 2 + 2;
  const fits = (x: number, y: number) => [-m, m].every((dx) => [-m, m].every((dy) => inPolygon({ x: x + dx, y: y + dy }, poly)));
  const nx = Math.max(1, Math.floor((x1 - x0 - 2 * m) / sp) + 1);
  const ny = Math.max(1, Math.floor((y1 - y0 - 2 * m) / rs) + 1);
  const gx = (x0 + x1) / 2 - ((nx - 1) * sp) / 2;
  const gy = (y0 + y1) / 2 - ((ny - 1) * rs) / 2;
  const empty: Row = { count: 1, seats: { 1: { hidden: true } } };
  let rows: Row[] = [];
  for (let r = 0; r < ny; r++) {
    const hit = Array.from({ length: nx }, (_, i) => fits(gx + i * sp, gy + r * rs));
    const a = hit.indexOf(true);
    const b = hit.lastIndexOf(true);
    if (a < 0) {
      rows.push(empty);
      continue;
    }
    const count = b - a + 1;
    const start = gx + a * sp;
    const offset = round((s.align ?? 'center') === 'center' ? start + ((count - 1) * sp) / 2 : start);
    const seats: NonNullable<Row['seats']> = {};
    for (let i = a; i <= b; i++) if (!hit[i]) seats[i - a + 1] = { hidden: true };
    rows.push({ count, ...(offset && { offset }), ...(Object.keys(seats).length && { seats }) });
  }
  // Rows that miss the outline at either end are dropped, and the origin follows the first kept row.
  let lead = 0;
  while (lead < rows.length - 1 && rows[lead] === empty) lead++;
  rows = rows.slice(lead);
  while (rows.length > 1 && rows[rows.length - 1] === empty) rows.pop();
  const shift = round(gy + lead * rs);
  const origin = place({ x: 0, y: shift }, s);
  const out: Section = { ...s, x: round(origin.x), y: round(origin.y), rows, outline: poly.map((p) => ({ x: p.x, y: round(p.y - shift) })) };
  // A curve bends rows off the grid: hide whatever it pushes outside (checked in the local frame).
  const flat = { ...out, x: 0, y: 0, rotation: 0 };
  const outside = expandObject(flat).seats.flatMap(({ ref, ...seat }): SeatRef[] => (inPolygon(seat, out.outline!) ? [] : [[0, ref.row, ref.position]]));
  return outside.length ? (hideSeats({ objects: [out] }, outside, true).objects[0] as Section) : out;
}

/** A rectangle outline around a section's seats, padded by half a seat spacing. */
export function outlineAround(s: Section): Point[] {
  const flat = { ...s, x: 0, y: 0, rotation: 0, outline: undefined };
  const b = expandObject(flat).bounds;
  const [x0, y0, x1, y1] = [b.x, b.y, b.x + b.width, b.y + b.height].map(round) as [number, number, number, number];
  return [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
  ];
}

/**
 * Smart guides: the smallest nudge (within `tol`) that lines one of `box`'s edges or centre up with
 * an edge or centre of another box, per axis. `gx`/`gy` are the guide positions, when snapped.
 * A zero-size box snaps a single point (drawing).
 */
export function alignSnap(box: Rect, others: readonly Rect[], tol: number): { dx: number; dy: number; gx?: number; gy?: number } {
  const stops = (r: Rect, axis: 'x' | 'y') => {
    const [p, s] = axis === 'x' ? [r.x, r.width] : [r.y, r.height];
    return [p, p + s / 2, p + s];
  };
  const best = (axis: 'x' | 'y') => {
    let d = tol + 1;
    let g: number | undefined;
    for (const o of others)
      for (const target of stops(o, axis))
        for (const mine of stops(box, axis))
          if (Math.abs(target - mine) < Math.abs(d)) [d, g] = [target - mine, target];
    return Math.abs(d) <= tol ? { d, g } : { d: 0, g: undefined };
  };
  const x = best('x');
  const y = best('y');
  return { dx: x.d, dy: y.d, gx: x.g, gy: y.g };
}

export const snapTo = (v: number, grid: number) => (grid ? Math.round(v / grid) * grid : v);

/** Ray-casting point-in-polygon, for the paint lasso and outline fill. */
export function inPolygon(p: Point, poly: readonly Point[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

// ---------------------------------------------------------------------------------------------
// Starting points for a blank canvas.

export type Template = 'theatre' | 'grid' | 'banquet';

/** A small, valid chart to start from. Labels come from `t` so a translated designer gets translated charts. */
export function template(kind: Template, t: Strings): Chart {
  const stage: ChartObject = { type: 'shape', shape: 'stage', x: 0, y: -150, width: 420, height: 60 };
  const base = { version: 1 as const, focalPoint: { x: 0, y: -120 } }; // the stage's front edge
  if (kind === 'theatre') {
    return {
      ...base,
      categories: [
        { key: 'premium', label: t.premium },
        { key: 'standard', label: t.standard },
      ],
      objects: [
        stage,
        {
          type: 'section',
          y: -40,
          curve: 24,
          category: 'standard',
          rows: Array.from({ length: 10 }, (_, r) => ({ count: 14 + 2 * r, ...(r < 3 && { category: 'premium' }) })),
        },
      ],
    };
  }
  if (kind === 'grid') {
    return { ...base, objects: [stage, { type: 'section', y: -60, rows: Array.from({ length: 10 }, () => ({ count: 16, gaps: [8] })) }] };
  }
  const tables: ChartObject[] = [];
  for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) tables.push({ type: 'table', label: `T${tables.length + 1}`, seats: 8, x: (c - 1) * 180, y: 20 + r * 180 });
  return { ...base, objects: [stage, ...tables] };
}

// ---------------------------------------------------------------------------------------------
// Validation errors in plain words.

export interface Problem {
  text: string;
  hint?: string;
  /** Object to select when the problem is clicked. */
  i?: number;
}

const kindOf = (o: ChartObject | undefined, t: Strings) => (o ? t[`kind_${o.type}`] : '');

/** "Table T1", "Unnamed section" and so on. */
export function objectName(o: ChartObject | undefined, t: Strings): string {
  if (!o) return t.chartName;
  const label = labelOf(o);
  const kind = kindOf(o, t);
  return label ? `${kind[0]!.toUpperCase()}${kind.slice(1)} ${label}` : fmt(t.unnamed, { kind });
}

/**
 * Turn `validateChart`'s path errors into sentences with a fix hint, keyed off the path and the
 * message shape (core's format is left alone). Repeats, such as one seat-ID clash per seat, are
 * grouped into one line.
 */
export function explainErrors(errors: readonly ChartError[], chart: Chart, t: Strings): Problem[] {
  const out = new Map<string, Problem>();
  const add = (p: Problem) => out.has(p.text) || out.set(p.text, p);
  for (const e of errors) {
    const m = /^objects\[(\d+)\](?:\.rows\[(\d+)\])?(?:\.seats\.(\w+))?/.exec(e.path);
    const i = m ? Number(m[1]) : undefined;
    const o = i === undefined ? undefined : chart.objects[i];
    const obj = objectName(o, t);
    const row = m?.[2] !== undefined && o?.type === 'section' ? (rowNames(o)[Number(m[2])] ?? String(Number(m[2]) + 1)) : '';
    const clash = /seat ID "(.*)" is already used by objects\[(\d+)\]/.exec(e.message);
    const missing = /"(.*)" is not in (categories|floors|zones)$/.exec(e.message);
    const min = /must be >= (\S+)$/.exec(e.message);
    const twice = /^(categories|floors|zones)\[\d+\]\.key "(.*)" is used twice/.exec(e.message);
    if (clash) {
      const j = Number(clash[2]);
      const other = chart.objects[j];
      const sameName = o && other && o.type === other.type && 'label' in o && 'label' in other && o.label && o.label === other.label;
      if (sameName) add({ text: fmt(t.errSameName, { kind: kindOf(o, t), label: o.label! }), hint: t.hintRename, i });
      else if (o?.type === 'section' && other?.type === 'section' && !o.label && !other.label)
        add({ text: fmt(t.errSameRows, { a: objectName(other, t), b: obj }), hint: t.hintRowStart, i });
      else add({ text: fmt(t.errClash, { a: objectName(other, t), b: obj }), hint: t.hintRename, i });
    } else if (missing) {
      add({ text: fmt(t[`errMissing_${missing[2] as 'categories' | 'floors' | 'zones'}`], { obj, key: missing[1]! }), hint: t.hintMissing, i });
    } else if (twice) {
      add({ text: fmt(t.errTwice, { key: twice[2]! }), hint: t.hintRename });
    } else if (/must be a seat position/.test(e.message)) {
      add({ text: fmt(t.errSeatPosition, { obj, row, seat: m?.[3] ?? '' }), hint: t.hintSeatPosition, i });
    } else if (e.path.endsWith('.count') && min) {
      add({ text: fmt(t.errEmptyRow, { obj, row }), hint: t.hintEmptyRow, i });
    } else if (min) {
      add({ text: fmt(t.errMin, { obj, field: e.path.split('.').pop()!, min: min[1]! }), i });
    } else if (/ is required$/.test(e.message)) {
      add({ text: fmt(t.errRequired, { obj, field: e.path.split('.').pop()! }), i });
    } else {
      add({ text: e.message, i });
    }
  }
  return [...out.values()];
}
