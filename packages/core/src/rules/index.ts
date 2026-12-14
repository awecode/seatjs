/**
 * Booking rules: best available, orphan seats and selection checks. Pure functions over a chart and
 * the host's statuses, no DOM, so they run the same in the browser and on the server.
 */
import { expandChart, limitHit, type Chart, type MaxSelected, type Point, type Seat } from '../chart';
import type { SeatStatus } from '../seatmap';

/** Seat ID => status. A missing ID is available. A GA area's label => seats still for sale. */
export type Statuses = { [id: string]: SeatStatus | number | undefined };

export interface BestAvailableOptions {
  /** How many places. */
  number: number;
  /** Category keys to pick from. */
  categories?: string[];
  /** Section labels to pick from. Tables, booths and GA areas have none, so this skips them. */
  sections?: string[];
  zone?: string;
  /** Only seats flagged `accessible`. */
  accessible?: boolean;
  /** Overrides the chart's `focalPoint`. */
  focalPoint?: Point;
}

export interface BestAvailable {
  /** Seat IDs; for a GA area its label, repeated `number` times. */
  seats: string[];
  /** False when the seats are only near each other, not side by side. */
  together: boolean;
}

export interface Issue {
  code: 'maxSelected' | 'maxPerCategory' | 'orphan' | (string & {});
  seatIds: string[];
  /** Key into the `strings` object, e.g. `issues.orphan`. */
  message: string;
  /** `error` blocks submit; `warning` is only shown. */
  level: 'error' | 'warning';
}

export interface ValidateOptions {
  /** The same shape as the `SeatMap` option: a total, or a total plus caps per category key. */
  maxSelected?: MaxSelected;
  /** Default `false`. */
  orphans?: 'block' | 'warn' | false;
  /** Custom rules; their issues are appended. */
  validate?: (selection: string[]) => Issue[];
}

/** A run of side-by-side seats: one row, cut at gaps, aisles and hidden seats. */
interface Block {
  seats: Seat[];
  /** Row centre, for the centre-of-row tie-break. */
  mid: Point;
}

interface Index {
  blocks: Block[];
  at: Map<string, [Block, number]>;
  tables: Map<string, Seat[]>;
  booths: Seat[];
  whole: Set<string>;
}

const indexes = new WeakMap<Chart, Index>();

function index(chart: Chart): Index {
  let ix = indexes.get(chart);
  if (ix) return ix;
  const ex = expandChart(chart);
  ix = { blocks: [], at: new Map(), tables: new Map(), booths: [], whole: new Set() };
  for (const o of chart.objects) if (o.type === 'table' && o.bookAsWhole) ix.whole.add(o.label);
  for (const r of ex.rows) {
    const seats = r.seats.map((id) => ex.byId.get(id)!);
    // Neighbours further apart than the seat pitch sit across a gap, an aisle or a hidden seat.
    const pitch = r.pitch * 1.1;
    const mid = { x: (r.start.x + r.end.x) / 2, y: (r.start.y + r.end.y) / 2 };
    let block: Block | undefined;
    seats.forEach((s, i) => {
      if (!block || dist(seats[i - 1]!, s) > pitch) ix!.blocks.push((block = { seats: [], mid }));
      ix!.at.set(s.id, [block, block.seats.length]);
      block.seats.push(s);
    });
  }
  for (const s of ex.seats) {
    if (s.kind === 'booth') ix.booths.push(s);
    else if (s.table !== undefined) ix.tables.get(s.table)?.push(s) ?? ix.tables.set(s.table, [s]);
  }
  indexes.set(chart, ix);
  return ix;
}

const dist = (a: Point, b: Point) => Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2); // hypot is ~10x slower
const isFree = (v: Statuses[string]) => v === undefined || v === 'available';
const centroid = (ps: Point[]) => ({ x: ps.reduce((t, p) => t + p.x, 0) / ps.length, y: ps.reduce((t, p) => t + p.y, 0) / ps.length });

/** Lexicographic, with float noise treated as a tie so the earlier (front, chart-order) pick wins. */
function less(a: number[], b: number[]): boolean {
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i]! - b[i]!) > 1e-6) return a[i]! < b[i]!;
  return false;
}

/** Seat `k` of `seats` is empty and would be alone: the next one outward is taken or missing. */
function lone(seats: Seat[], k: number, dir: 1 | -1, empty: (s: Seat) => boolean): boolean {
  const s = seats[k];
  const next = seats[k + dir];
  return !!s && empty(s) && !(next && empty(next));
}

/**
 * The best `number` places. Preference: side by side in one row leaving no lone empty seat, then
 * side by side leaving one, then nearest seats in one section, then nearest across sections, then a
 * table or booth, then a GA area. Within a step, closer to the focal point wins, then closer to the
 * row centre, then chart order. A booth counts as one place; a `bookAsWhole` table goes whole (all
 * its chairs, possibly more than `number`), smallest fit first.
 */
export function bestAvailable(chart: Chart, status: Statuses, opts: BestAvailableOptions): BestAvailable | null {
  const n = opts.number;
  if (!(n >= 1)) return null;
  const ix = index(chart);
  const fp = opts.focalPoint ?? chart.focalPoint;
  const far = (p: Point) => (fp ? dist(p, fp) : 0);
  const fits = (o: { category?: string; section?: string; accessible?: boolean; zone?: string }) =>
    (!opts.categories || (o.category !== undefined && opts.categories.includes(o.category))) &&
    (!opts.sections || (o.section !== undefined && opts.sections.includes(o.section))) &&
    (!opts.accessible || !!o.accessible) &&
    (opts.zone === undefined || o.zone === opts.zone);
  const empty = (s: Seat) => isFree(status[s.id]);
  const ok = (s: Seat) => empty(s) && fits(s);

  // 1-2. A window of n side-by-side seats, slid along every block with a running centroid.
  let best: { key: number[]; seats: Seat[] } | undefined;
  for (const b of ix.blocks) {
    const s = b.seats;
    let run = 0;
    let sx = 0;
    let sy = 0;
    for (let j = 0; j < s.length; j++) {
      const seat = s[j]!;
      if (!ok(seat)) {
        run = sx = sy = 0;
        continue;
      }
      run++;
      sx += seat.x;
      sy += seat.y;
      if (run > n) {
        sx -= s[j - n]!.x;
        sy -= s[j - n]!.y;
      }
      if (run < n) continue;
      const i = j - n + 1;
      const orphans = +lone(s, i - 1, -1, empty) + +lone(s, j + 1, 1, empty);
      if (orphans > 1) continue;
      const c = { x: sx / n, y: sy / n };
      const key = [orphans, far(c), dist(c, b.mid)];
      if (!best || less(key, best.key)) best = { key, seats: s.slice(i, j + 1) };
    }
  }
  if (best) return { seats: best.seats.map((s) => s.id), together: true };

  // 3-4. Nearest seats around the best one, first within a section, then anywhere.
  // ponytail: one seed (the best seat) per pool, not every seat; O(m log m) per pool, fine as a fallback.
  const nearest = (pool: Seat[]) => {
    let seed = pool[0]!;
    let seedKey = [Infinity, Infinity];
    for (const s of pool) {
      const key = [far(s), dist(s, ix.at.get(s.id)![0].mid)];
      if (less(key, seedKey)) [seed, seedKey] = [s, key];
    }
    const seats = pool.map((s) => [dist(s, seed), s] as const).sort((a, b) => a[0] - b[0]).slice(0, n).map((e) => e[1]);
    return { key: [far(centroid(seats)), seats.reduce((t, s) => t + dist(s, seed), 0)], seats };
  };
  const pool = ix.blocks.flatMap((b) => b.seats.filter(ok));
  const bySection = new Map<string | undefined, Seat[]>();
  for (const s of pool) bySection.get(s.section)?.push(s) ?? bySection.set(s.section, [s]);
  for (const group of bySection.values()) {
    if (group.length < n) continue;
    const pick = nearest(group);
    if (!best || less(pick.key, best.key)) best = pick;
  }
  if (!best && pool.length >= n) best = nearest(pool);
  if (best) return { seats: best.seats.map((s) => s.id), together: false };

  // 5. Tables and booths. Key: chairs beyond n (whole tables only), then focal distance.
  for (const [label, chairs] of ix.tables) {
    const open = chairs.map(ok);
    let seats: Seat[] | undefined;
    if (ix.whole.has(label)) {
      if (chairs.length >= n && open.every(Boolean)) seats = chairs;
    } else if (open.filter(Boolean).length >= n) {
      // n chairs in a row around the table if they exist, else any n free ones.
      const c = chairs.length;
      for (let i = 0; i < c && !seats; i++) {
        if (Array.from({ length: n }, (_, k) => open[(i + k) % c]).every(Boolean)) seats = Array.from({ length: n }, (_, k) => chairs[(i + k) % c]!);
      }
      seats ??= chairs.filter((_, i) => open[i]).slice(0, n);
    }
    const key = seats && [seats.length - n, far(centroid(chairs))];
    if (seats && key && (!best || less(key, best.key))) best = { key, seats };
  }
  if (n === 1) {
    for (const b of ix.booths) {
      const key = [0, far(b)];
      if (ok(b) && (!best || less(key, best.key))) best = { key, seats: [b] };
    }
  }
  if (best) return { seats: best.seats.map((s) => s.id), together: true };

  // 6. General admission.
  let area: { key: number[]; label: string } | undefined;
  for (const o of chart.objects) {
    if (o.type !== 'area' || opts.sections || opts.accessible || !fits(o)) continue;
    const left = status[o.label];
    if ((typeof left === 'number' ? left : o.capacity) < n) continue;
    const key = [far({ x: o.x ?? 0, y: o.y ?? 0 })];
    if (!area || less(key, area.key)) area = { key, label: o.label };
  }
  return area ? { seats: Array<string>(n).fill(area.label), together: true } : null;
}

/**
 * Seats the selection would leave as a lone empty seat: empty, next to a selected seat, with
 * nothing empty on its other side (a taken or selected seat, the row end, an aisle or a gap).
 * Lone seats the selection did not cause are not reported.
 */
export function orphanSeats(chart: Chart, status: Statuses, selection: string[]): string[] {
  const { at } = index(chart);
  const picked = new Set(selection);
  const empty = (s: Seat) => isFree(status[s.id]) && !picked.has(s.id);
  const out = new Set<string>();
  for (const id of picked) {
    const p = at.get(id);
    if (!p) continue;
    const [{ seats }, k] = p;
    for (const dir of [-1, 1] as const) if (lone(seats, k + dir, dir, empty)) out.add(seats[k + dir]!.id);
  }
  return [...out];
}

/** Everything wrong with a selection, for the renderer and the cart to show. */
export function validateSelection(chart: Chart, status: Statuses, selection: string[], opts: ValidateOptions = {}): Issue[] {
  const issues: Issue[] = [];
  if (opts.maxSelected !== undefined) {
    // Replay the picks in order through the map's own limit rule; whatever it refuses is over.
    const ex = expandChart(chart);
    const kept: string[] = [];
    const over = { maxSelected: [] as string[], maxPerCategory: [] as string[] };
    for (const id of selection) {
      // A GA area's label is no seat; it counts towards the total only.
      const hit = limitHit(opts.maxSelected, ex, kept, ex.byId.get(id) ?? ({} as Seat));
      if (!hit) kept.push(id);
      else over[hit.category === undefined ? 'maxSelected' : 'maxPerCategory'].push(id);
    }
    for (const code of ['maxSelected', 'maxPerCategory'] as const) if (over[code].length) issues.push({ code, seatIds: over[code], message: `issues.${code}`, level: 'error' });
  }
  if (opts.orphans) {
    const seatIds = orphanSeats(chart, status, selection);
    if (seatIds.length) issues.push({ code: 'orphan', seatIds, message: 'issues.orphan', level: opts.orphans === 'block' ? 'error' : 'warning' });
  }
  if (opts.validate) issues.push(...opts.validate(selection));
  return issues;
}
