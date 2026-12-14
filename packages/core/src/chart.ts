/**
 * The chart format: a compact, event-independent description of a venue, and the maths that turns
 * it into positioned seats.
 *
 * Coordinates are chart units (1 unit = 1 CSS px at zoom 1), y grows downwards like SVG, and every
 * object's `x`/`y` is its centre. Rotation is in degrees, clockwise. These types are the source of
 * `chart.schema.json` (`pnpm schema`), so their JSDoc is the schema's documentation.
 */

export interface Point {
  x: number;
  y: number;
}

export interface Chart {
  /** Format version. */
  version?: 1;
  name?: string;
  /** Price tiers / seat types. Seats point at one by `key`. */
  categories?: Category[];
  objects: ChartObject[];
  /** Where the audience looks (stage centre). Best-available ranks seats by distance to it. */
  focalPoint?: Point;
  floors?: Floor[];
  zones?: Zone[];
}

export interface Category {
  key: string;
  label: string;
  /** Any CSS colour. Defaults to the colour-blind-safe palette, in category order. */
  color?: string;
}

export interface Floor {
  key: string;
  label: string;
}

export interface Zone {
  key: string;
  label: string;
}

export type ChartObject = Section | Table | Booth | Area | Shape | Text | Image;

interface Placed {
  /** Centre x. */
  x?: number;
  /** Centre y. */
  y?: number;
  /** Degrees, clockwise, around the object's centre (a section's origin). */
  rotation?: number;
  floor?: string;
  zone?: string;
}

/** How a run of rows or seats is labelled. */
export interface LabelScheme {
  /** `letters` counts A..Z, AA, BB, ... Default: letters for rows, numbers for seats. */
  type?: 'numbers' | 'letters';
  /**
   * First value, 1-based for both types (1 = "1" or "A").
   * @minimum 1
   * @asType integer
   */
  start?: number;
  /**
   * Increment between consecutive labels (2 gives odd- or even-only numbering).
   * @minimum 1
   * @asType integer
   */
  step?: number;
  /** Number from the far end (right-to-left for seats, back-to-front for rows). */
  reverse?: boolean;
  /** Labels never used, e.g. ["I", "O"]. */
  skip?: string[];
  prefix?: string;
}

/** Per-seat exceptions, keyed in `Row.seats` by the seat's 1-based position in the row. */
export interface SeatOverride {
  /** Replaces the generated ID. Must stay unique in the chart. */
  id?: string;
  /** Replaces the generated seat label. */
  label?: string;
  /** `null` opts this seat out of the row's or section's category. */
  category?: string | null;
  /** No seat here; the space is kept. */
  hidden?: boolean;
  accessible?: boolean;
  companion?: boolean;
  restrictedView?: boolean;
}

export interface Row {
  /** Replaces the label from the section's `rowLabels` scheme. */
  label?: string;
  /**
   * Seats in the row, hidden ones included.
   * @minimum 1
   * @asType integer
   */
  count: number;
  /** `null` opts the row out of the section's category. */
  category?: string | null;
  /** Degrees of arc the row bends through, ends towards the stage. Overrides the section's. */
  curve?: number;
  /** A gap goes before each listed 0-based seat index; repeat an index for a wider gap. 0 is ignored. */
  gaps?: number[];
  /** Shift along the row, in chart units. */
  offset?: number;
  seatLabels?: LabelScheme;
  /** Keyed by 1-based position: `"1"`, `"2"`, ... */
  seats?: { [position: string]: SeatOverride };
}

export interface Section extends Placed {
  type: 'section';
  /** Section name. Prefixes seat IDs (`North-A-12`); omit for a single-section hall. */
  label?: string;
  category?: string;
  /** Rows front (nearest the stage, smallest y) to back. */
  rows: Row[];
  /**
   * Centre-to-centre seat distance along a row.
   * @default 36
   */
  seatSpacing?: number;
  /**
   * Centre-to-centre distance between rows.
   * @default 36
   */
  rowSpacing?: number;
  /**
   * Extra space each gap adds.
   * @default 16
   */
  gapSize?: number;
  /** A gap goes before each listed 0-based row index. 0 is ignored. */
  rowGaps?: number[];
  /** Default `curve` for every row. */
  curve?: number;
  /**
   * `center` centres every row on the section origin; `start` lines rows up on their first seat.
   * @default "center"
   */
  align?: 'center' | 'start';
  rowLabels?: LabelScheme;
  seatLabels?: LabelScheme;
  /**
   * Where row labels are drawn.
   * @default "both"
   */
  rowLabelPosition?: 'both' | 'start' | 'end' | 'none';
  /** Section outline for zoomed-out views, relative to the section origin. */
  outline?: Point[];
}

export interface Table extends Placed {
  type: 'table';
  label: string;
  /** @default "round" */
  shape?: 'round' | 'rect';
  /**
   * Chairs around the table.
   * @minimum 1
   * @asType integer
   */
  seats: number;
  /** Table width (diameter when round). Defaults to fit the chairs. */
  width?: number;
  height?: number;
  category?: string;
  /** Sold as one unit rather than chair by chair. */
  bookAsWhole?: boolean;
  seatLabels?: LabelScheme;
}

export interface Booth extends Placed {
  type: 'booth';
  label: string;
  /** Replaces the generated ID (the label). */
  id?: string;
  /** @default 60 */
  width?: number;
  /** @default 60 */
  height?: number;
  category?: string;
}

interface Geometry {
  /** @default "rect" */
  shape?: 'rect' | 'ellipse' | 'polygon' | 'stage';
  width?: number;
  height?: number;
  /** Polygon corners, relative to the centre. */
  points?: Point[];
}

/** General admission: a space sold by count, not by seat. */
export interface Area extends Placed, Geometry {
  type: 'area';
  label: string;
  /**
   * @minimum 1
   * @asType integer
   */
  capacity: number;
  category?: string;
}

/** Decoration: walls, bars, the stage. `stage` is a rect whose front edge bows towards the seats. */
export interface Shape extends Placed, Geometry {
  type: 'shape';
  /** Text in the middle. A stage without one shows the localised "STAGE". */
  label?: string;
  fill?: string;
  stroke?: string;
}

export interface Text extends Placed {
  type: 'text';
  text: string;
  /** @default 14 */
  size?: number;
  color?: string;
}

export interface Image extends Placed {
  type: 'image';
  href: string;
  width: number;
  height: number;
  opacity?: number;
}

// ---------------------------------------------------------------------------------------------
// Expanded form

export interface Seat {
  /** Stable ID: `section-row-label`, `table-label`, a booth's label, or the override. */
  id: string;
  /** Seat label (usually its number). */
  label: string;
  row?: string;
  section?: string;
  table?: string;
  kind: 'seat' | 'booth';
  x: number;
  y: number;
  rotation: number;
  /** Booths only; seats are `SEAT_SIZE` square. */
  width?: number;
  height?: number;
  category?: string;
  floor?: string;
  zone?: string;
  accessible?: boolean;
  companion?: boolean;
  restrictedView?: boolean;
  /** True when the seat belongs to a `bookAsWhole` table. */
  bookAsWhole?: boolean;
  /**
   * Where the seat comes from: `chart.objects[object]`, then for a section `rows[row]` and the
   * 1-based `position` that keys `Row.seats`. Table chairs have row 0 and the chair number; a booth
   * is row 0, position 1. Stable across chart edits elsewhere, unlike the seat's index.
   */
  ref: { object: number; row: number; position: number };
}

/** A row as drawn: where its labels sit and which seats it holds, in order. */
export interface RowLine {
  section?: string;
  floor?: string;
  label: string;
  seats: string[];
  /** Label anchors one seat-spacing beyond each end. */
  start: Point;
  end: Point;
  labels: 'both' | 'start' | 'end' | 'none';
  /** Centre-to-centre seat spacing; neighbours further apart than this sit across a gap. */
  pitch: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ExpandedSection {
  label: string;
  object: number;
  floor?: string;
  zone?: string;
  category?: string;
  /** Section outline transformed into chart coordinates. */
  outline?: Point[];
  bounds: Rect;
  seatIds: string[];
}

export interface ExpandedArea {
  label: string;
  object: number;
  floor?: string;
  zone?: string;
  category?: string;
  capacity: number;
  bounds: Rect;
}

export interface ExpandedChart {
  seats: Seat[];
  byId: Map<string, Seat>;
  rows: RowLine[];
  sections: ExpandedSection[];
  areas: ExpandedArea[];
  /** Everything drawn, padded. */
  bounds: Rect;
}

/** Rendered seat edge length in chart units. */
export const SEAT_SIZE = 30;
const SPACING = 36;
const GAP = 16;
const PAD = 8;

const rad = (deg: number) => (deg * Math.PI) / 180;

/**
 * Chart JSON is untrusted: a "number" may be a string. Coerce before any `+` (which would
 * concatenate) and before writing it into markup (where it could close an attribute).
 */
export const num = (v: unknown): number => Number(v) || 0;

function place(p: Point, at: Placed): Point {
  const a = rad(num(at.rotation));
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  return { x: num(at.x) + p.x * cos - p.y * sin, y: num(at.y) + p.x * sin + p.y * cos };
}

/** 0 => A, 25 => Z, 26 => AA, 27 => BB (the scheme Thuprai's grid plans use). */
export function rowAlpha(i: number): string {
  return 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[i % 26]!.repeat(Math.floor(i / 26) + 1);
}

/** Spacer semantics: each entry `s > 0` with `s <= index` puts one gap before `index`. */
export function gapsBefore(index: number, gaps?: readonly number[] | null): number {
  let n = 0;
  for (const g of gaps ?? []) if (g > 0 && g <= index) n++;
  return n;
}

/** `count` labels in position order. */
export function labels(scheme: LabelScheme | undefined, count: number, type: 'numbers' | 'letters'): string[] {
  const kind = scheme?.type ?? type;
  const step = scheme?.step ?? 1;
  const skip = new Set(scheme?.skip);
  const out: string[] = [];
  // ponytail: a skip list that rejects every candidate would loop forever; cap the walk.
  for (let v = scheme?.start ?? 1, guard = 0; out.length < count && guard < count + 10_000; v += step, guard++) {
    const text = (scheme?.prefix ?? '') + (kind === 'letters' ? rowAlpha(v - 1) : String(v));
    if (!skip.has(text)) out.push(text);
  }
  return scheme?.reverse ? out.reverse() : out;
}

/** A table's drawn width and height: given, or just big enough for its chairs. */
export function tableSize(o: Table): [number, number] {
  const round = (o.shape ?? 'round') === 'round';
  const w = o.width ?? (round ? Math.max(40, (o.seats * SPACING) / Math.PI - SEAT_SIZE) : Math.ceil(o.seats / 2) * SPACING);
  return [w, round ? w : o.height ?? 40];
}

/** Most seats one booking may hold: a total, or a total plus caps per category key. */
export type MaxSelected = number | { total?: number; categories?: { [category: string]: number } };

/**
 * The limit that adding `seat` to `selected` would break, or `undefined`. One rule for the map
 * (which refuses the seat) and `validateSelection` (which reports it).
 */
export function limitHit(max: MaxSelected | undefined, ex: ExpandedChart, selected: Iterable<string>, seat: Seat): { max: number; category?: string } | undefined {
  if (max === undefined) return;
  const ids = [...selected];
  const total = typeof max === 'number' ? max : max.total;
  if (total !== undefined && ids.length >= total) return { max: total };
  const cap = typeof max === 'object' && seat.category !== undefined ? max.categories?.[seat.category] : undefined;
  if (cap !== undefined && ids.filter((id) => ex.byId.get(id)?.category === seat.category).length >= cap) return { max: cap, category: seat.category };
}

const cache = new WeakMap<Chart, ExpandedChart>();

/**
 * Turn a chart into positioned seats. Pure and cached per chart object, so treat a chart as
 * immutable: build a new one (or a shallow copy) to change it.
 */
export function expandChart(chart: Chart): ExpandedChart {
  let out = cache.get(chart);
  if (out) return out;

  const seats: Seat[] = [];
  const rows: RowLine[] = [];
  const sections: ExpandedSection[] = [];
  const areas: ExpandedArea[] = [];
  type Box = { x0: number; y0: number; x1: number; y1: number };
  const makeBox = (): Box => ({ x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
  const box = makeBox();
  const growTo = (b: Box, p: Point, r: number) => {
    b.x0 = Math.min(b.x0, p.x - r);
    b.y0 = Math.min(b.y0, p.y - r);
    b.x1 = Math.max(b.x1, p.x + r);
    b.y1 = Math.max(b.y1, p.y + r);
  };
  const grow = (p: Point, r: number) => growTo(box, p, r);
  // Corners of a w×h box centred at the object's origin, rotated with it.
  const growBox = (o: Placed, w: number, h: number, b: Box = box) => {
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) growTo(b, place({ x: (sx * w) / 2, y: (sy * h) / 2 }, o), 0);
  };
  const rectOf = (b: Box, pad = 0): Rect =>
    b.x0 === Infinity ? { x: 0, y: 0, width: 0, height: 0 } : { x: b.x0 - pad, y: b.y0 - pad, width: b.x1 - b.x0 + 2 * pad, height: b.y1 - b.y0 + 2 * pad };
  const seatR = SEAT_SIZE * 0.71; // half-diagonal: covers any rotation

  chart.objects.forEach((o, object) => {
    const where = { floor: o.floor, zone: o.zone };
    if (o.type === 'section') {
      const sbox = makeBox();
      const seatIds: string[] = [];
      const spacing = o.seatSpacing ?? SPACING;
      const gapSize = o.gapSize ?? GAP;
      const rowLabels = labels(o.rowLabels, o.rows.length, 'letters');
      o.rows.forEach((row, r) => {
        const rowLabel = row.label ?? rowLabels[r]!;
        const rowY = r * (o.rowSpacing ?? SPACING) + gapsBefore(r, o.rowGaps) * gapSize;
        const along = (i: number) => i * spacing + gapsBefore(i, row.gaps) * gapSize;
        const length = along(row.count - 1);
        const mid = num(row.offset) + ((o.align ?? 'center') === 'center' ? 0 : length / 2);
        const curve = row.curve ?? o.curve ?? 0;
        // A circular arc through the row midpoint: seats keep their spacing along it and turn
        // with it, ends rising towards the stage (negative y).
        const radius = curve ? Math.max(length, spacing) / rad(curve) : 0;
        const at = (u: number): Point & { rotation: number } => {
          const d = u - length / 2;
          if (!radius) return { x: mid + d, y: rowY, rotation: 0 };
          const phi = d / radius;
          return { x: mid + radius * Math.sin(phi), y: rowY - radius * (1 - Math.cos(phi)), rotation: (-phi * 180) / Math.PI };
        };
        const seatLabels = labels(row.seatLabels ?? o.seatLabels, row.count, 'numbers');
        const ids: string[] = [];
        for (let i = 0; i < row.count; i++) {
          const over = row.seats?.[i + 1];
          if (over?.hidden) continue;
          const label = over?.label ?? seatLabels[i]!;
          const local = at(along(i));
          const p = place(local, o);
          // `null` stops inheritance; only `undefined` falls through to the row, then the section.
          const category = over?.category !== undefined ? over.category : row.category !== undefined ? row.category : o.category;
          const seat: Seat = {
            id: over?.id ?? [o.label, rowLabel, label].filter(Boolean).join('-'),
            label,
            row: rowLabel,
            section: o.label,
            kind: 'seat',
            x: p.x,
            y: p.y,
            rotation: local.rotation + num(o.rotation),
            category: category ?? undefined,
            ...where,
            ref: { object, row: r, position: i + 1 },
          };
          if (over?.accessible) seat.accessible = true;
          if (over?.companion) seat.companion = true;
          if (over?.restrictedView) seat.restrictedView = true;
          seats.push(seat);
          ids.push(seat.id);
          seatIds.push(seat.id);
          grow(p, seatR);
          growTo(sbox, p, seatR);
        }
        if (!ids.length) return;
        const start = place(at(-spacing), o);
        const end = place(at(length + spacing), o);
        const show = o.rowLabelPosition ?? 'both';
        if (show === 'both' || show === 'start') grow(start, 12);
        if (show === 'both' || show === 'end') grow(end, 12);
        rows.push({ section: o.label, floor: o.floor, label: rowLabel, seats: ids, start, end, labels: show, pitch: num(spacing) });
      });
      const outline = o.outline?.length ? o.outline.map((pt) => place(pt, o)) : undefined;
      if (outline) for (const pt of outline) (grow(pt, 0), growTo(sbox, pt, 0));
      sections.push({
        label: o.label ?? '',
        object,
        ...where,
        category: o.category,
        ...(outline && { outline }),
        bounds: rectOf(sbox),
        seatIds,
      });
    } else if (o.type === 'table') {
      const round = (o.shape ?? 'round') === 'round';
      const perSide = Math.ceil(o.seats / 2);
      const [w, h] = tableSize(o);
      const seatLabels = labels(o.seatLabels, o.seats, 'numbers');
      for (let i = 0; i < o.seats; i++) {
        let local: Point;
        let rotation: number;
        if (round) {
          const a = (i / o.seats) * 2 * Math.PI - Math.PI / 2;
          const r = w / 2 + SEAT_SIZE / 2 + 4;
          local = { x: r * Math.cos(a), y: r * Math.sin(a) };
          rotation = (a * 180) / Math.PI + 90;
        } else {
          // Chairs fill the top side left to right, then the bottom side right to left.
          const top = i < perSide;
          const k = top ? i : o.seats - 1 - i;
          const n = top ? perSide : o.seats - perSide;
          local = { x: (k + 0.5) * (w / n) - w / 2, y: (top ? -1 : 1) * (h / 2 + SEAT_SIZE / 2 + 4) };
          rotation = top ? 0 : 180;
        }
        const p = place(local, o);
        const label = seatLabels[i]!;
        const seat: Seat = {
          id: `${o.label}-${label}`,
          label,
          table: o.label,
          kind: 'seat',
          x: p.x,
          y: p.y,
          rotation: rotation + num(o.rotation),
          category: o.category,
          ...where,
          ref: { object, row: 0, position: i + 1 },
        };
        if (o.bookAsWhole) seat.bookAsWhole = true;
        seats.push(seat);
        grow(p, seatR);
      }
      growBox(o, w, h);
    } else if (o.type === 'booth') {
      const width = num(o.width ?? 60);
      const height = num(o.height ?? 60);
      const p = place({ x: 0, y: 0 }, o);
      seats.push({ id: o.id ?? o.label, label: o.label, kind: 'booth', x: p.x, y: p.y, rotation: num(o.rotation), width, height, category: o.category, ...where, ref: { object, row: 0, position: 1 } });
      growBox(o, width, height);
    } else if (o.type === 'area') {
      const abox = makeBox();
      if (o.points?.length) {
        for (const pt of o.points) {
          const tp = place(pt, o);
          grow(tp, 0);
          growTo(abox, tp, 0);
        }
      } else {
        growBox(o, o.width ?? 0, o.height ?? 0);
        growBox(o, o.width ?? 0, o.height ?? 0, abox);
      }
      areas.push({ label: o.label, object, ...where, category: o.category, capacity: num(o.capacity), bounds: rectOf(abox) });
    } else if (o.type === 'text') {
      const size = num(o.size ?? 14);
      growBox(o, String(o.text).length * size * 0.6, size * 1.2); // ponytail: no font metrics in Node; rough width
    } else if (o.type === 'image') {
      growBox(o, o.width, o.height);
    } else if (o.points?.length) {
      for (const pt of o.points) grow(place(pt, o), 0);
    } else {
      growBox(o, o.width ?? 0, o.height ?? 0);
    }
  });

  out = {
    seats,
    byId: new Map(seats.map((s) => [s.id, s])),
    rows,
    sections,
    areas,
    bounds: rectOf(box, PAD),
  };
  cache.set(chart, out);
  return out;
}

// ---------------------------------------------------------------------------------------------
// Grid plans (Thuprai, seatchart)

export interface GridSeat {
  index: { row: number; col: number };
  /** Organizer label such as "A12": leading letters name the row, trailing digits the seat. */
  label?: string | null;
  /** Category key. Falls back to `default_variant_id`. */
  category?: string | number | null;
  default_variant_id?: string | number | null;
  /** `false` hides the seat. */
  public?: boolean;
  /** `false` hides the seat. */
  available?: boolean;
}

export interface GridPlan {
  rows: number;
  columns: number;
  /** Spacer i puts a gap before row i; 0 is ignored. */
  row_spacers?: number[] | null;
  /** Spacer i puts a gap before column i; 0 is ignored. */
  column_spacers?: number[] | null;
  seats: GridSeat[];
}

/**
 * Convert a grid plan (rows × columns with spacer gaps) to a chart: a stage, then one
 * start-aligned section. Seat IDs are `row-col` from the grid index, so the host's existing
 * index-based booking data maps straight across. Rows and columns past the last listed seat are
 * dropped rather than padding the map.
 */
export function fromGrid(plan: GridPlan): Chart {
  const byRow = new Map<number, GridSeat[]>();
  let lastCol = 0;
  for (const s of plan.seats) {
    if (s.index.row >= plan.rows || s.index.col >= plan.columns) continue;
    byRow.set(s.index.row, [...(byRow.get(s.index.row) ?? []), s]);
    lastCol = Math.max(lastCol, s.index.col);
  }
  const rowCount = byRow.size ? Math.max(...byRow.keys()) + 1 : 0;
  const rows: Row[] = [];
  for (let r = 0; r < rowCount; r++) {
    const inRow = byRow.get(r) ?? [];
    const seats: Row['seats'] = {};
    for (let c = 0; c <= lastCol; c++) seats[c + 1] = { hidden: true };
    for (const s of inRow) {
      const label = s.label?.trim();
      const category = s.category ?? s.default_variant_id;
      seats[s.index.col + 1] = {
        id: `${r}-${s.index.col}`,
        label: label?.match(/\d+$/)?.[0] ?? String(s.index.col + 1),
        ...(category != null && { category: String(category) }),
        ...((s.public === false || s.available === false) && { hidden: true }),
      };
    }
    const first = inRow.find((s) => s.label?.trim());
    rows.push({
      label: first?.label?.trim().match(/^[a-z]+/i)?.[0].toUpperCase() ?? rowAlpha(r),
      count: lastCol + 1,
      ...(plan.column_spacers?.length && { gaps: plan.column_spacers }),
      seats,
    });
  }
  const section: Section = { type: 'section', align: 'start', rows, ...(plan.row_spacers?.length && { rowGaps: plan.row_spacers }) };
  const width = lastCol * SPACING + gapsBefore(lastCol, plan.column_spacers) * GAP;
  return {
    version: 1,
    objects: [
      // A shallow-bowed stage 22 units above the front row, inset 20 from the outer seats.
      { type: 'shape', shape: 'stage', x: width / 2, y: -SEAT_SIZE / 2 - 22 - 15, width: Math.max(60, width + SEAT_SIZE - 40), height: 30 },
      section,
    ],
  };
}

/** Escape untrusted text for HTML/SVG interpolation. */
export const esc = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
