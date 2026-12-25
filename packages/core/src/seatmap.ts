import { expandChart, limitHit, num, SEAT_SIZE, type Chart, type ExpandedChart, type ExpandedSection, type MaxSelected, type Point, type Rect, type RowLine, type Seat } from './chart';
import { categorySlots, digits, drawChart, drawSeats, drawSectionOverview, esc, PALETTE, PALETTE_DARK, type DrawContext, type SectionStat } from './render';
import { createPanZoom, type PanZoom, type View } from './panzoom';
import { en, type SeatStrings } from './strings';
import type { BestAvailable, BestAvailableOptions, Issue } from './rules';

export type SeatStatus = 'available' | 'selected' | 'heldByMe' | 'held' | 'booked' | 'notForSale' | 'hidden';

export interface TicketType {
  key: string;
  label: string;
  price: number;
}

/** Display-only price for a category or a single seat. The host re-prices on its server. */
export type Price = { price: number } | { ticketTypes: TicketType[] };

export interface View3dOptions {
  /** Start in 3D; otherwise the map opens flat and the button switches. @default false */
  enabled?: boolean;
  /** Tilt away from the viewer in degrees, 0 (flat) to 60. @default 45 */
  pitch?: number;
  /** Clockwise turn in degrees. @default 0 */
  yaw?: number;
  /** Camera distance in px; smaller is more dramatic. Never closer than the map's diagonal. @default 1200 */
  perspective?: number;
}

export interface SeatMapOptions {
  chart: Chart;
  /** Host-owned statuses by seat ID, or remaining capacity (number) by GA area label. Unlisted seats are `available`; `selected` preselects. */
  status?: { [seatId: string]: SeatStatus | number };
  /** Seat IDs selected at start (within `maxSelected`). */
  selected?: string[];
  /** Prices keyed by category key, or by seat ID to override one seat. */
  pricing?: { [categoryOrSeatId: string]: Price };
  /** Most seats one booking may hold, overall and per category. Reaching it emits `limit`. */
  maxSelected?: MaxSelected;
  /** Category keys that buyers cannot select (still clickable in `admin` mode). */
  unselectableCategories?: string[];
  /** On touch screens (without `popover`), first tap previews the seat and second tap selects it. @default false */
  touchConfirm?: boolean;
  /** Custom seat shape and label hooks. `seatShape` returns host-trusted SVG markup; `seatLabel` returns plain text. */
  render?: {
    seatShape?: (seat: Seat, box: { width: number; height: number; attrs: string }) => string | void;
    seatLabel?: (seat: Seat) => string;
  };
  /** Interaction mode: `buyer` enforces status and `maxSelected`; `admin` lets staff pick any non-hidden seat with no max. @default "buyer" */
  mode?: 'buyer' | 'admin';
  /** Active floor key for multi-floor charts. Defaults to the first floor if `chart.floors` is set. */
  floor?: string;
  /** Floor switcher tabs for multi-floor charts (lazy chunk). Defaults to `true` when `chart.floors.length > 1`. */
  floors?: boolean;
  /** Zoomed-in overview minimap (lazy chunk). @default false */
  minimap?: boolean;
  /** Tilted 3D view with a 2D/3D button, tilt and rotate controls (lazy chunk). @default false */
  view3d?: boolean | View3dOptions;
  /** Booking rules, checked after every selection change; problems emit `issue` (lazy `./rules` chunk). */
  rules?: {
    /**
     * Picks that leave a lone empty seat: `block` reports an error, `warn` a warning.
     * @default false
     */
    orphans?: 'block' | 'warn' | false;
    /** Custom checks; their issues join the built-in ones. */
    validate?: (selection: string[]) => Issue[];
  };
  /** Dim every seat outside this category. */
  highlight?: string | null;
  /** BCP 47 locale for prices. Defaults to the browser's. */
  locale?: string;
  /** ISO 4217 code; prices show as currency (narrow symbol, no `.00`) and skip `strings.price`. */
  currency?: string;
  /**
   * `deva` writes seat and row numbers, and prices, in Devanagari digits.
   * @default "latn"
   */
  numerals?: 'latn' | 'deva';
  /** Override any UI text; pass a whole locale such as `ne` from `@seatjs/core/locales/ne`. */
  strings?: Partial<SeatStrings>;
  /** Force a colour scheme. By default the map follows the page's `color-scheme`. */
  colorScheme?: 'light' | 'dark';
  /**
   * Seat name, category and price on hover, and briefly after a touch pick.
   * @default true
   */
  tooltip?: boolean;
  /**
   * Zoom in / out / reset and full-screen buttons (lazy chunk).
   * @default true
   */
  controls?: boolean;
  /**
   * Horizontally scrollable category filter chips and status key above the map (lazy chunk).
   * @default false
   */
  legend?: boolean;
  /**
   * Seat detail card on desktop, or ticket-type bottom sheet on phones (lazy chunk).
   * @default false
   */
  popover?:
    | boolean
    | {
        /** Custom popover body (host-trusted HTML string or element). Return `null` to suppress. */
        render?: (
          seat: Seat,
          ctx: { price?: Price; status: SeatStatus; selected: boolean; ticketType?: string },
        ) => HTMLElement | string | null;
      };
  /**
   * Selection summary bar (narrow) or 320px sticky side panel (desktop) with Continue button (lazy chunk).
   * @default false
   */
  cart?: boolean | { position?: 'auto' | 'bottom' | 'side'; submitLabel?: string };
  /**
   * Largest zoom, relative to the fitted chart. Raised if needed so seats can always reach tap size.
   * @default 8
   */
  maxZoom?: number;
}

export interface SeatMapEvents {
  ready: undefined;
  /** `removed` and `reason` are set when `setStatus` dropped picked seats someone else took. */
  change: { selected: Seat[]; areas?: Record<string, number>; removed?: Seat[]; reason?: 'taken' };
  limit: { max: number; category?: string; seat: Seat };
  click: { seat: Seat; status: SeatStatus; event: MouseEvent };
  hover: { seat: Seat | null };
  zoom: { scale: number };
  highlight: { category: string | null };
  /** Active floor changed. */
  floor: { floor: string | null };
  /** After each selection change while `rules` is set; an empty list clears earlier issues. */
  issue: { issues: Issue[] };
  /** Fired when the user clicks Continue in the cart UI. */
  submit: { selected: Seat[]; areas?: Record<string, number>; ticketTypes: Record<string, string>; total: number };
}

/**
 * Optional UI is loaded on demand: each entry is a literal `import()` so the bundler splits it
 * into its own file, fetched only when its option is on. A chunk exports
 * `mount(map, options) => cleanup`, draws into `map.overlay` (or anywhere in `map.root`), and
 * talks to the map only through its public API and events. To add one (popover, legend, cart,
 * minimap, admin tools): write `src/ui/<name>.ts`, add it here, add its option to
 * `SeatMapOptions`, and give it a size-limit budget.
 */
const ui = {
  controls: () => import('./ui/controls'),
  legend: () => import('./ui/legend'),
  popover: () => import('./ui/popover'),
  cart: () => import('./ui/cart'),
  minimap: () => import('./ui/minimap'),
  floors: () => import('./ui/floors'),
  admin: () => import('./ui/admin'),
  view3d: () => import('./ui/view3d'),
};

interface UiChunk {
  mount(map: SeatMap, options: object): () => void;
}

const SELECTABLE: SeatStatus[] = ['available', 'heldByMe', 'selected'];
const LOD_SEATS = 2000;
const LOD_PX = 6;
const CULL_SEATS = 1500;
const CELL = 256;
// Rendered seat px: below the first a tap zooms in instead of picking, to the second.
// Fingers need far more than a mouse; a mouse never zooms first while seats are 12px or more.
const TAP_COARSE = [32, 44] as const;
const TAP_FINE = [12, 24] as const;
const KEY_PX = 32; // arrow keys zoom so the focused seat is at least this big
const MIN_NUMBER_PX = 18;
const TIP_MS = 1600;
const HINT_MS = 3000;
const TOAST_MS = 4000;

const media = (q: string) => typeof matchMedia === 'function' && matchMedia(q).matches;
let maps = 0; // per-instance SVG ids

export class SeatMap {
  /** The source chart passed to the constructor. */
  readonly chart: Chart;
  /** The chart as positioned seats and rows (`expandChart(options.chart)`). */
  readonly expanded: ExpandedChart;
  /** The map's outer element, inside the container passed to the constructor. */
  readonly root: HTMLElement;
  /** A layer over the map for UI chunks (controls, popover, ...). */
  readonly overlay: HTMLElement;
  readonly strings: SeatStrings;
  readonly mode: 'buyer' | 'admin';
  /** Resolves once the optional UI chunks have mounted (the map itself draws synchronously). */
  readonly ready: Promise<void>;
  /**
   * Set while the drawing is transformed (3D view): takes a point in px from the viewport's top-left
   * and returns where it falls on the untransformed drawing. All pointer maths goes through it.
   */
  unproject: ((p: Point) => Point) | null = null;

  #opts: SeatMapOptions;
  #status = new Map<string, SeatStatus>();
  #selected = new Set<string>();
  #areas = new Map<string, number>();
  #areaCap = new Map<string, number>();
  #ticketTypes = new Map<string, string>();
  #els = new Map<string, SVGGElement>();
  #slots: Map<string, string | number>;
  #labels = new Map<string, string>();
  #prices = new Map<number, string>();
  #handlers = new Map<keyof SeatMapEvents, Set<(e: never) => void>>();
  #cleanups: (() => void)[] = [];
  #highlight: string | null = null;
  #unselectableCats: Set<string> | null;
  #pendingTouch: string | null = null;
  #floor: string | null = null;
  #floorSeats: Seat[] = [];
  #floorSections: ExpandedSection[] = [];
  #floorRows: RowLine[] = [];
  #grid = new Map<number, Seat[]>();
  #lod = false;
  #cull = false;
  #useLod = false;
  #cullBox: Rect | null = null;
  #cullK = 0;
  #focusId: string | null = null;
  #stage: (Point & { label: string }) | undefined;
  #timers: { tip?: ReturnType<typeof setTimeout>; hint?: ReturnType<typeof setTimeout>; toast?: ReturnType<typeof setTimeout> } = {};
  #hinted = false;
  #checks = 0;
  #rules: Promise<typeof import('./rules')> | undefined;
  #destroyed = false;
  #canvas: HTMLElement;
  #svg: SVGSVGElement;
  #objectsGroup: SVGGElement;
  #rowsGroup: SVGGElement;
  #seatsGroup: SVGGElement;
  #overviewBtn: HTMLButtonElement;
  #viewport: HTMLElement;
  #pins: HTMLElement;
  #tip: HTMLElement;
  #hint: HTMLElement;
  #toast: HTMLElement;
  #live: HTMLElement;
  #ring: SVGGElement;
  #pz: PanZoom;
  #price: Intl.NumberFormat;

  constructor(el: HTMLElement, options: SeatMapOptions) {
    this.#opts = options;
    this.chart = options.chart;
    this.mode = options.mode ?? 'buyer';
    this.#unselectableCats = options.unselectableCategories?.length ? new Set(options.unselectableCategories) : null;
    const ex = (this.expanded = expandChart(options.chart));
    this.strings = { ...en, ...options.strings };
    this.#price = new Intl.NumberFormat(options.locale, {
      ...(options.currency ? { style: 'currency', currency: options.currency, currencyDisplay: 'narrowSymbol' } : { maximumFractionDigits: 2 }),
      ...({ trailingZeroDisplay: 'stripIfInteger' } as object), // 600, not 600.00 (newer than our TS lib)
      ...(options.numerals === 'deva' && { numberingSystem: 'deva' }),
    });
    this.#slots = categorySlots(options.chart, ex);
    options.chart.categories?.forEach((c) => this.#labels.set(c.key, c.label));
    const preselected = [...(options.selected ?? [])];
    for (const [id, status] of Object.entries(options.status ?? {})) {
      if (typeof status === 'number') this.#areaCap.set(id, Math.max(0, Math.floor(status)));
      else if (status === 'selected') preselected.push(id);
      else if (status !== 'available') this.#status.set(id, status);
    }
    for (const id of preselected) this.#add(id);
    this.#highlight = options.highlight ?? null;
    this.#floor = options.floor ?? (options.chart.floors?.length ? options.chart.floors[0]!.key : null);
    this.#buildFloor();
    const stage = options.chart.objects.find((o) => o.type === 'shape' && o.shape === 'stage');
    const focal = stage ? { x: num(stage.x), y: num(stage.y) } : options.chart.focalPoint;
    if (focal) this.#stage = { ...focal, label: (stage?.type === 'shape' && stage.label) || this.strings.stage };

    injectStyles(el.ownerDocument);
    const b = ex.bounds;
    const id = ++maps;
    this.root = el.ownerDocument.createElement('div');
    this.root.className = 'seatjs';
    if (options.colorScheme) this.root.dataset.colorScheme = options.colorScheme;
    if (this.mode === 'admin') this.root.dataset.mode = 'admin';
    this.root.style.setProperty('--seatjs-aspect', `${b.width} / ${b.height}`);
    this.root.style.setProperty('--seatjs-natural-width', `${b.width * 1.25}px`);
    this.root.style.setProperty('--seatjs-hatch', `url(#seatjs-hatch-${id})`);
    const svg = drawChart({ ...this.#drawCtx(), seats: this.#cull ? [] : this.#floorSeats });
    this.root.innerHTML =
      `<div class="seatjs-canvas"><div class="seatjs-viewport"><svg class="seatjs-svg" viewBox="${b.x} ${b.y} ${b.width} ${b.height}" preserveAspectRatio="xMinYMin meet" role="group" aria-label="${esc(this.strings.map)}">` +
      `<defs><pattern id="seatjs-hatch-${id}" class="seatjs-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6"/><path d="M0 0V6"/></pattern></defs>` +
      `${svg}<g class="seatjs-ring" hidden><rect class="seatjs-halo"/><rect/></g></svg></div>` +
      `<button type="button" class="seatjs-overview" hidden>← ${esc(this.strings.overview)}</button>` +
      '<div class="seatjs-pins" aria-hidden="true"></div>' +
      '<div class="seatjs-tip" role="tooltip" hidden></div>' +
      '<div class="seatjs-hint" aria-hidden="true" hidden></div>' +
      '<div class="seatjs-toast" role="status"></div>' +
      '<div class="seatjs-overlay"></div></div>' +
      '<div class="seatjs-sr" aria-live="polite"></div>';
    el.appendChild(this.root);
    const q = <T extends Element>(sel: string) => this.root.querySelector(sel) as T;
    this.#canvas = q('.seatjs-canvas');
    this.#viewport = q('.seatjs-viewport');
    this.#svg = q('svg');
    this.#objectsGroup = q('.seatjs-objects');
    this.#rowsGroup = q('.seatjs-rows');
    this.#seatsGroup = q('.seatjs-seats');
    this.#overviewBtn = q('.seatjs-overview');
    this.#pins = q('.seatjs-pins');
    this.#tip = q('.seatjs-tip');
    this.#hint = q('.seatjs-hint');
    this.#toast = q('.seatjs-toast');
    this.#live = q('.seatjs-sr');
    this.#ring = q('.seatjs-ring');
    this.overlay = q('.seatjs-overlay');
    if (!this.#cull) this.#svg.querySelectorAll<SVGGElement>('.seatjs-seat').forEach((g) => this.#els.set(g.dataset.id!, g));
    // Roving tabindex: one seat is the map's single tab stop.
    this.#focusId = this.#floorSeats.find((s) => this.status(s.id) !== 'hidden')?.id ?? null;
    const first = this.#focusId ? this.#els.get(this.#focusId) : undefined;
    if (first) first.tabIndex = 0;

    this.#overviewBtn.addEventListener('click', () => this.resetZoom());

    const coarse = media('(pointer: coarse)');
    const controls = options.controls ?? true;
    const phone = coarse && media('(max-width: 640px)');
    this.#pz = createPanZoom(this.#viewport, b, {
      maxScale: options.maxZoom ?? 8,
      minMaxK: (2 * TAP_COARSE[1]) / SEAT_SIZE,
      // Left: room for pinned row labels. Right / bottom: room to pan the last seats clear of the controls.
      pad: [0, controls && !phone ? (coarse ? 56 : 44) : 0, controls && phone ? 56 : 0, 28],
      onChange: (view, scale) => this.#onView(view, scale),
      ignoreDoubleTap: (target) => !!this.#seatAt(target),
      unproject: () => this.unproject,
      reducedMotion: () => media('(prefers-reduced-motion: reduce)'),
    });
    this.#svg.addEventListener('click', this.#onClick);
    this.#svg.addEventListener('pointerover', this.#onOver);
    this.#svg.addEventListener('pointerout', this.#onOut);
    this.#svg.addEventListener('keydown', this.#onKey);
    this.#svg.addEventListener('focusin', this.#onFocus);
    this.#svg.addEventListener('focusout', this.#onBlur);
    this.#viewport.addEventListener('pointerdown', this.#endHint);
    if (typeof ResizeObserver === 'function') {
      const ro = new ResizeObserver(() => this.#pz.resize());
      ro.observe(this.#viewport);
      this.#cleanups.push(() => ro.disconnect());
    }
    this.ready = this.#mountUi();
  }

  // -- events --------------------------------------------------------------------------------

  /** Subscribe; returns the unsubscribe function. */
  on<K extends keyof SeatMapEvents>(event: K, fn: (e: SeatMapEvents[K]) => void): () => void {
    const set = this.#handlers.get(event) ?? new Set();
    this.#handlers.set(event, set.add(fn as (e: never) => void));
    return () => set.delete(fn as (e: never) => void);
  }

  #emit<K extends keyof SeatMapEvents>(event: K, detail: SeatMapEvents[K]): void {
    this.#handlers.get(event)?.forEach((fn) => (fn as (e: SeatMapEvents[K]) => void)(detail));
  }

  // -- state ---------------------------------------------------------------------------------

  /** Selected seat IDs, in the order they were picked. */
  get selected(): string[] {
    return [...this.#selected];
  }

  /** Selected general-admission area quantities by area label. */
  get selectedAreas(): Record<string, number> {
    return Object.fromEntries(this.#areas);
  }

  /** Current pan/zoom view (`{ x, y, k }`). */
  get view(): View {
    return this.#pz.view;
  }

  /** Zoom relative to the fitted chart (1 = fitted). */
  get scale(): number {
    return this.#pz.scale;
  }

  /** Currently highlighted category key, or `null` when showing all. */
  get highlighted(): string | null {
    return this.#highlight;
  }

  /** Active floor key, or `null` when showing all floors. */
  get activeFloor(): string | null {
    return this.#floor;
  }

  /** Remaining capacity for a general-admission area. */
  areaRemaining(label: string): number {
    const area = this.expanded.areas.find((a) => a.label === label);
    if (!area) return 0;
    return this.#areaCap.get(label) ?? area.capacity;
  }

  /** Set the selected quantity for a general-admission area (clamped to `[0, remaining]` and `maxSelected`). */
  selectArea(label: string, quantity: number): void {
    const area = this.expanded.areas.find((a) => a.label === label);
    if (!area) return;
    let qty = Math.max(0, Math.min(Math.floor(quantity), this.areaRemaining(label)));
    const max = this.mode === 'admin' ? undefined : this.#opts.maxSelected;
    if (max !== undefined) {
      const cap = (lim: number | undefined, used: number, cat?: string) => {
        if (lim !== undefined && qty > Math.max(0, lim - used)) {
          qty = Math.max(0, lim - used);
          this.notify(this.strings.limit(lim, cat !== undefined ? this.#labels.get(cat) ?? cat : undefined));
        }
      };
      let other = 0;
      for (const [k, v] of this.#areas) if (k !== label) other += v;
      cap(typeof max === 'number' ? max : max.total, this.#selected.size + other);
      const cat = area.category;
      const catMax = typeof max === 'object' && cat !== undefined ? max.categories?.[cat] : undefined;
      if (catMax !== undefined) {
        let used = 0;
        for (const id of this.#selected) if (this.expanded.byId.get(id)?.category === cat) used++;
        for (const [k, v] of this.#areas) if (k !== label && this.expanded.areas.find((a) => a.label === k)?.category === cat) used += v;
        cap(catMax, used, cat);
      }
    }
    if (qty === (this.#areas.get(label) ?? 0)) return;
    if (qty) this.#areas.set(label, qty);
    else this.#areas.delete(label);
    this.#changed();
  }

  /** Switch the active floor, redrawing for that floor and resetting zoom to fit. */
  setFloor(key: string | null): void {
    if (key === this.#floor) return;
    this.#floor = key;
    this.#buildFloor();
    const tmp = this.root.ownerDocument.createElement('div');
    tmp.innerHTML = `<svg>${drawChart({ ...this.#drawCtx(), seats: this.#cull ? [] : this.#floorSeats })}</svg>`;
    const [o, r, s] = tmp.firstElementChild!.children;
    if (o) this.#objectsGroup.innerHTML = o.innerHTML;
    if (r) this.#rowsGroup.innerHTML = r.innerHTML;
    if (s) this.#seatsGroup.innerHTML = s.innerHTML;
    this.#focusId = this.#floorSeats.find((x) => this.status(x.id) !== 'hidden')?.id ?? null;
    this.#indexSeats(!this.#cull);
    this.#lod = false;
    this.#rowsGroup.removeAttribute('hidden');
    this.#pz.reset(false);
    if (this.#cull || this.#useLod) this.#syncSeats(this.#pz.view, this.#pz.scale, true);
    this.#emit('floor', { floor: key });
  }

  status(id: string): SeatStatus {
    return this.#selected.has(id) ? 'selected' : this.#status.get(id) ?? 'available';
  }

  /** The chosen ticket-type key for a selected seat, if priced with `ticketTypes`. */
  getTicketType(id: string): string | undefined {
    return this.#ticketTypes.get(id);
  }

  /** Update the ticket-type key for an already-selected seat and emit `change`. */
  setTicketType(id: string, key: string): void {
    if (!this.#selected.has(id) || this.#ticketTypes.get(id) === key) return;
    this.#ticketTypes.set(id, key);
    this.#changed();
  }

  /** Numeric price for a seat (using its chosen ticket type when priced with `ticketTypes`). */
  seatPrice(id: string): number {
    const p = this.priceOf(id);
    if (!p) return 0;
    if ('price' in p) return p.price;
    const key = this.#ticketTypes.get(id);
    return (p.ticketTypes.find((t) => t.key === key) ?? p.ticketTypes[0])?.price ?? 0;
  }

  /** Category display label for a key, if defined. */
  categoryLabel(key: string): string | undefined {
    return this.#labels.get(key);
  }

  /** Emit `submit` with the current selection, chosen ticket types, and total price. */
  emitSubmit(): void {
    const selected = this.selected.map((id) => this.expanded.byId.get(id)!);
    const ticketTypes: Record<string, string> = {};
    let total = 0;
    for (const s of selected) {
      const tt = this.#ticketTypes.get(s.id);
      if (tt) ticketTypes[s.id] = tt;
      total += this.seatPrice(s.id);
    }
    for (const [label, qty] of this.#areas) total += this.seatPrice(label) * qty;
    this.#emit('submit', {
      selected,
      ...(this.expanded.areas.length > 0 && { areas: this.selectedAreas }),
      ticketTypes,
      total,
    });
  }

  /** The seat's or area's price entry: a per-seat/area override, else its category's. */
  priceOf(id: string): Price | undefined {
    const p = this.#opts.pricing;
    if (!p) return undefined;
    if (p[id]) return p[id];
    const cat = this.expanded.byId.get(id)?.category ?? this.expanded.areas.find((a) => a.label === id)?.category;
    return cat !== undefined ? p[cat] : undefined;
  }

  /** An amount as the map shows it: `Intl` formatting, then `strings.price` unless a currency is set. */
  formatPrice(amount: number): string {
    let out = this.#prices.get(amount);
    if (out === undefined) {
      out = this.#price.format(amount);
      if (!this.#opts.currency) out = this.strings.price(out);
      this.#prices.set(amount, out);
    }
    return out;
  }

  /** A category's colour as a CSS value (a palette entry follows the colour scheme). */
  colorOf(category: string): string | undefined {
    const slot = this.#slots.get(category);
    return typeof slot === 'number' ? `var(--seatjs-palette-${slot},light-dark(${PALETTE[slot]},${PALETTE_DARK[slot]}))` : slot;
  }

  /** Select seats, applying the same status and `maxSelected` rules as a click. */
  select(ids: string | string[], ticketType?: string): void {
    let changed = false;
    for (const id of ([] as string[]).concat(ids)) changed = this.#add(id, ticketType) || changed;
    if (changed) this.#changed();
  }

  deselect(ids: string | string[]): void {
    let changed = false;
    for (const id of ([] as string[]).concat(ids)) if (this.#selected.delete(id)) (this.#ticketTypes.delete(id), this.#paint(id), (changed = true));
    if (changed) this.#changed();
  }

  clear(): void {
    const hadAreas = this.#areas.size > 0;
    const hadSeats = this.#selected.size > 0;
    for (const id of this.selected) (this.#selected.delete(id), this.#ticketTypes.delete(id), this.#paint(id));
    this.#areas.clear();
    if (hadSeats || hadAreas) this.#changed();
  }

  /** Batch select/deselect multiple seats with a single `change` emit. */
  selectMany(ids: string[], mode: 'add' | 'remove' | 'toggle' = 'add'): void {
    const list = mode === 'toggle' ? ids.filter((id) => this.#selectable(id)) : ids;
    const remove = mode === 'remove' || (mode === 'toggle' && list.length > 0 && list.every((id) => this.#selected.has(id)));
    let changed = false;
    for (const id of list) {
      if (remove) {
        if (this.#selected.delete(id)) (this.#ticketTypes.delete(id), this.#paint(id), (changed = true));
      } else changed = this.#add(id) || changed;
    }
    if (changed) this.#changed();
  }

  /** Toggle selection of all seats in a row (optionally scoped to `section`). */
  selectRow(rowLabel: string, section?: string): void {
    const ids = this.#floorRows
      .filter((r) => r.label === rowLabel && (section === undefined || r.section === section))
      .flatMap((r) => r.seats);
    this.selectMany(ids, 'toggle');
  }

  /** Toggle selection of all seats in a section. */
  selectSection(sectionLabel: string): void {
    const ids = this.#floorSeats.filter((s) => s.section === sectionLabel).map((s) => s.id);
    this.selectMany(ids, 'toggle');
  }

  /**
   * Apply live status changes. A selected seat that becomes unavailable (taken by someone else)
   * leaves the selection with a toast, and `change` fires with `removed`. Setting `selected`
   * selects without limit checks. Numbers update remaining capacity for a GA area label.
   */
  setStatus(diff: { [seatId: string]: SeatStatus | number }): void {
    let changed = false;
    const removed: Seat[] = [];
    for (const [id, status] of Object.entries(diff)) {
      if (typeof status === 'number') {
        const cap = Math.max(0, Math.floor(status));
        this.#areaCap.set(id, cap);
        const cur = this.#areas.get(id) ?? 0;
        if (cur > cap) {
          if (cap === 0) this.#areas.delete(id);
          else this.#areas.set(id, cap);
          changed = true;
        }
        continue;
      }
      const seat = this.expanded.byId.get(id);
      if (!seat) continue;
      if (status === 'selected') {
        if (!this.#selected.has(id)) (this.#selected.add(id), (changed = true));
      } else {
        if (status === 'available') this.#status.delete(id);
        else this.#status.set(id, status);
        if (this.#selected.has(id) && !this.#selectableStatus(status)) (this.#selected.delete(id), this.#ticketTypes.delete(id), removed.push(seat), (changed = true));
      }
      this.#paint(id);
    }
    if (this.#lod) this.#syncSeats(this.#pz.view, this.#pz.scale, true);
    if (removed.length) this.notify(this.strings.taken(removed.map((s) => this.seatName(s)).join(', ')));
    if (changed) this.#changed(removed.length ? { removed, reason: 'taken' } : {});
  }

  /** Dim every seat outside `category`; `null` shows all. */
  highlight(category: string | null): void {
    this.#highlight = category;
    for (const [id, el] of this.#els) {
      const s = this.expanded.byId.get(id);
      if (s) el.toggleAttribute('data-dim', this.#dim(s));
    }
    this.#emit('highlight', { category });
  }

  /**
   * Pick the best `n` places (see `@seatjs/core/rules`) and make them the selection. Loads the
   * rules chunk on first use. Resolves to what was picked, or `null` when nothing fits.
   */
  async bestAvailable(n: number, opts: Omit<BestAvailableOptions, 'number'> = {}): Promise<BestAvailable | null> {
    const { bestAvailable } = await this.#loadRules();
    // The current picks are being replaced, so they count as free.
    const result = this.#destroyed ? null : bestAvailable(this.#opts.chart, Object.fromEntries(this.#status), { ...opts, number: n });
    if (!result) return null;
    for (const id of this.selected) (this.#selected.delete(id), this.#ticketTypes.delete(id), this.#paint(id));
    for (const id of result.seats) this.#add(id);
    this.#changed();
    return result;
  }

  /** Show a short message in the map's toast (also read out by screen readers). */
  notify(message: string, ms = TOAST_MS): void {
    if (!this.#toast) return; // during construction
    clearTimeout(this.#timers.toast);
    this.#toast.textContent = message;
    this.#timers.toast = setTimeout(() => (this.#toast.textContent = ''), ms);
  }

  /** Zoom to a seat, or to everything in a section or at a table, by ID or label. */
  zoomTo(target: string, animate = true): boolean {
    const one = this.expanded.byId.get(target);
    if (!one) {
      const sec = this.#floorSections.find((s) => s.label === target);
      if (sec) {
        this.#pz.zoomToRect(sec.bounds, animate);
        return true;
      }
    }
    const seats = one ? [one] : this.#floorSeats.filter((s) => s.section === target || s.table === target);
    if (!seats.length) return false;
    const pad = one ? SEAT_SIZE * 4 : SEAT_SIZE;
    const xs = seats.map((s) => s.x);
    const ys = seats.map((s) => s.y);
    const x = Math.min(...xs) - pad;
    const y = Math.min(...ys) - pad;
    this.#pz.zoomToRect({ x, y, width: Math.max(...xs) + pad - x, height: Math.max(...ys) + pad - y }, animate);
    return true;
  }

  /** Center the viewport on a chart `point` at the current zoom. */
  panTo(point: Point, animate = false): void {
    const W = this.#viewport.clientWidth;
    const H = this.#viewport.clientHeight;
    if (!W || !H) return;
    const k = this.#pz.view.k;
    this.#pz.zoomToRect({ x: point.x - (W * 0.45) / k, y: point.y - (H * 0.45) / k, width: (W * 0.9) / k, height: (H * 0.9) / k }, animate);
  }

  /** Convert client/viewport screen coordinates into chart coordinates. */
  screenToChart(clientX: number, clientY: number): Point {
    const r = this.#viewport.getBoundingClientRect();
    const v = this.#pz.view;
    const flat = { x: clientX - r.left, y: clientY - r.top };
    const p = this.unproject?.(flat) ?? flat;
    return { x: v.x + p.x / v.k, y: v.y + p.y / v.k };
  }

  zoomIn(): void {
    this.#pz.zoomAt(this.#pz.scale * 1.5, undefined, true);
  }

  zoomOut(): void {
    this.#pz.zoomAt(this.#pz.scale / 1.5, undefined, true);
  }

  resetZoom(): void {
    this.#pz.reset(true);
  }

  destroy(): void {
    if (this.#destroyed) return;
    this.#destroyed = true;
    Object.values(this.#timers).forEach(clearTimeout);
    this.#pz.destroy();
    this.#cleanups.forEach((fn) => fn());
    this.#handlers.clear();
    this.root.remove();
  }

  // -- selection rules -------------------------------------------------------------------------

  #unselectable(seat: Seat): boolean {
    return this.mode !== 'admin' && seat.category !== undefined && !!this.#unselectableCats?.has(seat.category);
  }

  #selectableStatus(status: SeatStatus): boolean {
    return this.mode === 'admin' ? status !== 'hidden' : SELECTABLE.includes(status);
  }

  #selectable(id: string): boolean {
    const seat = this.expanded.byId.get(id);
    return !!seat && this.#selectableStatus(this.status(id)) && !this.#unselectable(seat);
  }

  /** Add one seat if the rules allow; emits `limit` (and a toast) when a maximum blocks it. */
  #add(id: string, ticketType?: string): boolean {
    const seat = this.expanded.byId.get(id);
    if (!seat || this.#selected.has(id) || !this.#selectable(id)) return false;
    if (this.mode !== 'admin') {
      const hit = limitHit(this.#opts.maxSelected, this.expanded, this.#selected, seat);
      if (hit) {
        this.#emit('limit', { ...hit, seat });
        this.notify(this.strings.limit(hit.max, hit.category !== undefined ? this.#labels.get(hit.category) ?? hit.category : undefined));
        return false;
      }
    }
    this.#selected.add(id);
    const p = this.priceOf(id);
    if (p && 'ticketTypes' in p && p.ticketTypes.length) this.#ticketTypes.set(id, ticketType ?? p.ticketTypes[0]!.key);
    this.#paint(id);
    return true;
  }

  /** Toggle from a user action; true when the seat was added. */
  #toggle(seat: Seat): boolean {
    if (seat.bookAsWhole && seat.table) {
      const group = this.expanded.seats.filter((s) => s.table === seat.table && s.section === seat.section && s.floor === seat.floor);
      const had = this.#selected.has(seat.id);
      if (had) {
        this.deselect(group.map((s) => s.id));
      } else {
        if (!group.every((s) => this.#selectable(s.id))) return false;
        if (this.mode !== 'admin' && this.#opts.maxSelected !== undefined) {
          const sim = new Set(this.#selected);
          for (const s of group) {
            if (sim.has(s.id)) continue;
            const hit = limitHit(this.#opts.maxSelected, this.expanded, sim, s);
            if (hit) {
              this.#emit('limit', { ...hit, seat: s });
              this.notify(this.strings.limit(hit.max, hit.category !== undefined ? this.#labels.get(hit.category) ?? hit.category : undefined));
              return false;
            }
            sim.add(s.id);
          }
        }
        for (const s of group) this.#add(s.id);
        this.#changed();
      }
      const max = this.#opts.maxSelected;
      this.#live.textContent = this.strings.announce(seat.table, !had, this.#selected.size, typeof max === 'number' ? max : max?.total);
      return !had;
    }
    const had = this.#selected.has(seat.id);
    if (had) this.deselect(seat.id);
    else if (this.#add(seat.id)) this.#changed();
    else return false;
    const max = this.#opts.maxSelected;
    this.#live.textContent = this.strings.announce(this.seatName(seat), !had, this.#selected.size, typeof max === 'number' ? max : max?.total);
    return !had;
  }

  #changed(extra: Partial<SeatMapEvents['change']> = {}): void {
    if (this.#lod) this.#syncSeats(this.#pz.view, this.#pz.scale, true);
    const payload: SeatMapEvents['change'] = {
      selected: this.selected.map((id) => this.expanded.byId.get(id)!),
      ...(this.expanded.areas.length > 0 && { areas: this.selectedAreas }),
      ...extra,
    };
    this.#emit('change', payload);
    void this.#check();
  }

  #loadRules() {
    return (this.#rules ??= import('./rules'));
  }

  /** Run `rules` over the selection and emit `issue`; only the latest run reports. */
  async #check(): Promise<void> {
    const r = this.#opts.rules;
    if (!r?.orphans && !r?.validate) return;
    const run = ++this.#checks;
    const { validateSelection } = await this.#loadRules();
    if (this.#destroyed || run !== this.#checks) return;
    const issues = validateSelection(this.#opts.chart, Object.fromEntries(this.#status), this.selected, { maxSelected: this.#opts.maxSelected, ...r });
    this.#emit('issue', { issues });
    const first = issues[0];
    if (first) {
      const key = first.message.replace(/^issues\./, '');
      this.notify(Object.hasOwn(this.strings.issues, key) ? this.strings.issues[key as keyof SeatStrings['issues']] : first.message);
    }
  }

  // -- drawing ---------------------------------------------------------------------------------

  /** Localised seat name (e.g. "A12", "North A12", "T3 2") with `numerals` applied. */
  seatName(seat: Seat): string {
    const d = (s?: string) => (s === undefined ? s : digits(s, this.#opts.numerals));
    return this.strings.seatName({ section: seat.section, table: seat.table, row: d(seat.row), label: digits(seat.label, this.#opts.numerals) });
  }

  /** "Gold · Rs 1,500" for the tooltip and the screen-reader label. */
  #info(seat: Seat): string[] {
    const out: string[] = [];
    const label = seat.category !== undefined ? this.#labels.get(seat.category) : undefined;
    if (label) out.push(label);
    const price = this.priceOf(seat.id);
    if (price) {
      out.push(
        'price' in price
          ? this.formatPrice(price.price)
          : price.ticketTypes.length
            ? this.strings.priceFrom(this.formatPrice(Math.min(...price.ticketTypes.map((t) => t.price))))
            : '',
      );
    }
    return out.filter(Boolean);
  }

  #aria(seat: Seat, status: SeatStatus): string {
    const details = [...this.#info(seat), this.strings.status[status]];
    for (const f of ['accessible', 'companion', 'restrictedView'] as const) if (seat[f]) details.push(this.strings[f]);
    return this.strings.seatAria(this.seatName(seat), details.filter(Boolean));
  }

  #dim(seat: Seat): boolean {
    return this.#highlight !== null && seat.category !== this.#highlight;
  }

  /** Bring one changed seat's element in line with its status (the first paint is in the markup). */
  #paint(id: string): void {
    const g = this.#els.get(id);
    const seat = this.expanded.byId.get(id);
    if (!g || !seat) return;
    const status = this.status(id);
    g.dataset.status = status;
    g.toggleAttribute('data-dim', this.#dim(seat));
    g.toggleAttribute('data-unselectable', this.#unselectable(seat));
    g.setAttribute('aria-label', this.#aria(seat, status));
    if (this.#selectable(id)) {
      g.setAttribute('aria-pressed', String(status === 'selected'));
      g.removeAttribute('aria-disabled');
    } else {
      g.removeAttribute('aria-pressed');
      g.setAttribute('aria-disabled', 'true');
    }
  }

  #drawCtx(): DrawContext {
    return {
      chart: this.#opts.chart,
      ex: this.expanded,
      slots: this.#slots,
      strings: this.strings,
      numerals: this.#opts.numerals,
      floor: this.#floor,
      seatShape: this.#opts.render?.seatShape,
      seatLabel: this.#opts.render?.seatLabel,
      attrs: (seat) => {
        const status = this.status(seat.id);
        const state = this.#selectable(seat.id) ? `aria-pressed="${status === 'selected'}"` : 'aria-disabled="true"';
        return ` data-status="${status}" aria-label="${esc(this.#aria(seat, status))}" ${state}${this.#dim(seat) ? ' data-dim=""' : ''}${this.#unselectable(seat) ? ' data-unselectable=""' : ''}`;
      },
    };
  }

  #indexSeats(mounted = true): void {
    this.#els.clear();
    if (!mounted) return;
    this.#seatsGroup.querySelectorAll<SVGGElement>('.seatjs-seat').forEach((g) => this.#els.set(g.dataset.id!, g));
    const focused = (this.#focusId && this.#els.get(this.#focusId)) || this.#els.values().next().value;
    if (focused) focused.tabIndex = 0;
  }

  #onFloor = (item: { floor?: string }) => this.#floor == null || item.floor === undefined || item.floor === this.#floor;

  #buildFloor(): void {
    this.#floorSeats = this.#floor == null ? this.expanded.seats : this.expanded.seats.filter(this.#onFloor);
    this.#floorSections = this.#floor == null ? this.expanded.sections : this.expanded.sections.filter(this.#onFloor);
    this.#floorRows = this.#floor == null ? this.expanded.rows : this.expanded.rows.filter(this.#onFloor);
    this.#cull = this.#floorSeats.length >= CULL_SEATS;
    this.#useLod = this.#floorSeats.length >= LOD_SEATS && this.#floorSections.length > 0;
    this.#cullBox = null;
    this.#grid.clear();
    if (this.#cull) {
      for (const s of this.#floorSeats) {
        const k = (Math.floor(s.x / CELL) + 32768) * 65536 + (Math.floor(s.y / CELL) + 32768);
        let bucket = this.#grid.get(k);
        if (!bucket) this.#grid.set(k, (bucket = []));
        bucket.push(s);
      }
    }
  }

  #syncSeats(view: View, scale: number, force = false): void {
    const W = this.#viewport.clientWidth;
    const H = this.#viewport.clientHeight;
    const wantLod = this.#useLod && (W ? view.k * SEAT_SIZE < LOD_PX : scale <= 1.01);
    if (this.#overviewBtn) this.#overviewBtn.hidden = !(this.#useLod && !wantLod);
    if (!this.#cull && !this.#useLod) return;

    if (wantLod) {
      if (this.#lod && !force) return;
      this.#lod = true;
      this.#cullBox = null;
      this.root.toggleAttribute('data-lod', true);
      this.#rowsGroup.setAttribute('hidden', '');
      const stats = new Map<string, SectionStat>();
      for (const sec of this.#floorSections) {
        let avail = 0;
        for (const id of sec.seatIds) if (this.#selectable(id)) avail++;
        stats.set(sec.label, { avail, total: sec.seatIds.length });
      }
      this.#seatsGroup.innerHTML = drawSectionOverview(this.#floorSections, stats, {
        slots: this.#slots,
        strings: this.strings,
        numerals: this.#opts.numerals,
      });
      this.#els.clear();
      return;
    }

    const wasLod = this.#lod;
    if (wasLod) {
      this.#lod = false;
      this.root.toggleAttribute('data-lod', false);
      this.#rowsGroup.removeAttribute('hidden');
    }
    if (!this.#cull) return;

    const vw = W ? W / view.k : this.expanded.bounds.width;
    const vh = H ? H / view.k : this.expanded.bounds.height;
    const vx = W ? view.x : this.expanded.bounds.x;
    const vy = H ? view.y : this.expanded.bounds.y;
    if (!force && !wasLod && this.#cullBox && Math.abs(view.k - this.#cullK) / (this.#cullK || 1) < 0.25) {
      const cb = this.#cullBox;
      const m = W ? 40 / view.k : 0;
      if (vx >= cb.x + m && vy >= cb.y + m && vx + vw <= cb.x + cb.width - m && vy + vh <= cb.y + cb.height - m) return;
    }
    const pad = W ? 200 / view.k : 0;
    const x0 = vx - pad;
    const y0 = vy - pad;
    const x1 = vx + vw + pad;
    const y1 = vy + vh + pad;
    this.#cullBox = { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
    this.#cullK = view.k;

    const visible: Seat[] = [];
    for (let cx = Math.floor(x0 / CELL), cx1 = Math.floor(x1 / CELL); cx <= cx1; cx++) {
      for (let cy = Math.floor(y0 / CELL), cy1 = Math.floor(y1 / CELL); cy <= cy1; cy++) {
        const bucket = this.#grid.get((cx + 32768) * 65536 + (cy + 32768));
        if (!bucket) continue;
        for (const s of bucket) if (s.x >= x0 && s.x <= x1 && s.y >= y0 && s.y <= y1) visible.push(s);
      }
    }
    this.#seatsGroup.innerHTML = drawSeats(this.#drawCtx(), visible);
    this.#indexSeats();
  }

  #tapPx(): readonly [number, number] {
    return media('(pointer: coarse)') ? TAP_COARSE : TAP_FINE;
  }

  #onView(view: View, scale: number): void {
    const W = this.#viewport.clientWidth;
    const H = this.#viewport.clientHeight;
    if (W && H) this.#svg.setAttribute('viewBox', `${view.x} ${view.y} ${W / view.k} ${H / view.k}`);
    this.#syncSeats(view, scale);
    const seatPx = view.k * SEAT_SIZE;
    const measured = W > 0;
    const tapZoom = measured && !this.#lod && seatPx < this.#tapPx()[0];
    this.root.dataset.numbers = !measured || seatPx >= MIN_NUMBER_PX ? 'on' : 'off';
    this.root.toggleAttribute('data-zoomed', scale > 1.01);
    this.root.toggleAttribute('data-tap-zoom', tapZoom);
    // The hint shows once, for a few seconds or until the first touch, then never again.
    if (!tapZoom) this.#endHint();
    else if (!this.#hinted && this.#hint.hidden) {
      this.#hint.textContent = this.strings.zoomHint(media('(pointer: coarse)'));
      this.#hint.hidden = false;
      this.#timers.hint = setTimeout(this.#endHint, HINT_MS);
    }
    this.#hideTip();
    this.#pin(view, scale, W, H);
    this.#emit('zoom', { scale });
  }

  #endHint = () => {
    if (this.#hint.hidden) return;
    clearTimeout(this.#timers.hint);
    this.#hint.hidden = true;
    this.#hinted = true;
  };

  /**
   * While zoomed, a row whose own label has scrolled off the left edge gets a copy pinned there,
   * at the height the row crosses that edge, and an off-screen stage gets a chip on the nearest
   * edge pointing at it. The map never flips, so this is physical `left`.
   */
  #pin(view: View, scale: number, W: number, H: number): void {
    let html = '';
    if (scale > 1.01 && W) {
      const edge = view.x + 16 / view.k;
      const offX = this.#viewport.offsetLeft;
      const offY = this.#viewport.offsetTop;
      if (!this.#lod) {
        for (const row of this.#floorRows) {
          if (row.labels === 'none') continue;
          const [a, b] = row.start.x <= row.end.x ? [row.start, row.end] : [row.end, row.start];
          if (a.x >= edge || b.x <= edge) continue;
          const y = (a.y + ((edge - a.x) / (b.x - a.x)) * (b.y - a.y) - view.y) * view.k;
          if (y > 12 && y < H - 12) html += `<span class="seatjs-pin" style="left:${offX + 4}px;top:${offY + y}px">${esc(digits(row.label, this.#opts.numerals))}</span>`;
        }
      }
      const st = this.#stage;
      if (st) {
        const sx = (st.x - view.x) * view.k;
        const sy = (st.y - view.y) * view.k;
        const h = sx < 0 ? 0 : sx > W ? 2 : 1;
        const v = sy < 0 ? 0 : sy > H ? 2 : 1;
        if (h !== 1 || v !== 1) {
          const x = offX + Math.min(Math.max(sx, 60), W - 60);
          const y = offY + Math.min(Math.max(sy, 16), H - 16);
          html += `<span class="seatjs-pin seatjs-pin-stage" style="left:${x}px;top:${y}px">${esc(st.label)} ${'↖↑↗←·→↙↓↘'[v * 3 + h]}</span>`;
        }
      }
    }
    this.#pins.innerHTML = html;
  }

  // -- input -----------------------------------------------------------------------------------

  #seatAt(target: EventTarget | null): Seat | undefined {
    const g = (target as Element | null)?.closest?.('.seatjs-seat') as SVGGElement | null;
    return g ? this.expanded.byId.get(g.dataset.id!) : undefined;
  }

  #onClick = (e: MouseEvent) => {
    if (this.#pz.dragged) return;
    const lodEl = (e.target as Element | null)?.closest?.('.seatjs-section-lod') as SVGGElement | null;
    if (lodEl?.dataset.section !== undefined) {
      this.zoomTo(lodEl.dataset.section);
      return;
    }
    const areaEl = (e.target as Element | null)?.closest?.('.seatjs-area') as SVGGElement | null;
    if (areaEl?.dataset.area && !this.#opts.popover) {
      this.#clickArea(areaEl.dataset.area);
      return;
    }
    const seatPx = this.#pz.view.k * SEAT_SIZE;
    const [min, target] = this.#tapPx();
    // Seats too small to hit reliably (a big hall on a phone): zoom to the tap first.
    if (this.#viewport.clientWidth && seatPx < min) {
      this.#hideTip();
      this.#pz.zoomAt((this.#pz.scale * target) / seatPx, { x: e.clientX, y: e.clientY }, true);
      return;
    }
    const seat = this.#seatAt(e.target);
    if (!seat) {
      this.#pendingTouch = null;
      return;
    }
    this.#emit('click', { seat, status: this.status(seat.id), event: e });
    if (this.#opts.popover) {
      this.#hideTip();
      return;
    }
    const type = (e as PointerEvent).pointerType;
    if (this.#opts.touchConfirm && type && type !== 'mouse' && !this.#selected.has(seat.id) && this.#selectable(seat.id)) {
      if (this.#pendingTouch !== seat.id) {
        this.#pendingTouch = seat.id;
        this.#showTip(seat);
        return;
      }
    }
    this.#pendingTouch = null;
    const added = this.#toggle(seat);
    // Touch has no hover: confirm what was picked.
    if (added && type && type !== 'mouse') this.#showTip(seat, TIP_MS);
  };

  #clickArea(label: string): void {
    const before = this.#areas.get(label) ?? 0;
    this.selectArea(label, before + 1);
    const after = this.#areas.get(label) ?? 0;
    if (after !== before) {
      const msg = this.strings.areaSelected(label, after);
      this.#live.textContent = msg;
      this.notify(msg);
    }
  }

  #onOver = (e: PointerEvent) => {
    const seat = this.#seatAt(e.target);
    if (!seat || seat === this.#seatAt(e.relatedTarget)) return;
    this.#emit('hover', { seat });
    if (e.pointerType === 'mouse' && this.#selectableStatus(this.status(seat.id)) && this.root.dataset.numbers === 'on') this.#showTip(seat);
  };

  #onOut = (e: PointerEvent) => {
    const seat = this.#seatAt(e.target);
    if (!seat || seat === this.#seatAt(e.relatedTarget)) return;
    this.#emit('hover', { seat: null });
    if (this.#tip.dataset.seat === seat.id && !this.#timers.tip) this.#hideTip();
  };

  #onFocus = (e: FocusEvent) => {
    const seat = this.#seatAt(e.target);
    if (!seat) return;
    if (seat.id !== this.#focusId) {
      const old = this.#focusId ? this.#els.get(this.#focusId) : undefined;
      if (old) old.tabIndex = -1;
      this.#focusId = seat.id;
      const g = this.#els.get(seat.id);
      if (g) g.tabIndex = 0;
    }
    // The ring is for keyboard users only; a tap or click focuses without one.
    let keyboard = false;
    try {
      keyboard = (e.target as Element).matches(':focus-visible');
    } catch {
      // engines without :focus-visible
    }
    if (!keyboard) return this.#onBlur();
    const w = num(seat.width ?? SEAT_SIZE - 2) + 10.5;
    const h = num(seat.height ?? SEAT_SIZE - 2) + 10.5;
    for (const r of this.#ring.children) Object.entries({ x: -w / 2, y: -h / 2, width: w, height: h, rx: 10 }).forEach(([k, v]) => r.setAttribute(k, String(v)));
    this.#ring.setAttribute('transform', `translate(${seat.x} ${seat.y}) rotate(${seat.rotation})`);
    this.#ring.removeAttribute('hidden');
  };

  #onBlur = () => {
    this.#ring.setAttribute('hidden', '');
  };

  #onKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      const lodEl = (e.target as Element | null)?.closest?.('.seatjs-section-lod') as SVGGElement | null;
      if (lodEl?.dataset.section !== undefined) {
        e.preventDefault();
        this.zoomTo(lodEl.dataset.section);
        return;
      }
      const areaEl = (e.target as Element | null)?.closest?.('.seatjs-area') as SVGGElement | null;
      if (areaEl?.dataset.area && !this.#opts.popover) {
        e.preventDefault();
        this.#clickArea(areaEl.dataset.area);
        return;
      }
    }
    const seat = this.#seatAt(e.target);
    if (!seat) return;
    if (e.key === 'Escape') return this.#hideTip();
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      this.#toggle(seat);
      return;
    }
    const visible = (s: Seat | undefined) => s && this.status(s.id) !== 'hidden';
    let next: Seat | undefined;
    if (e.key === 'Home' || e.key === 'End') {
      // ponytail: O(seats) scan per keypress, like #neighbour; index rows by seat if it shows.
      const row = this.expanded.rows.find((r) => r.seats.includes(seat.id));
      const ids = row?.seats.map((id) => this.expanded.byId.get(id)).filter(visible) ?? [];
      next = e.key === 'Home' ? ids[0] : ids[ids.length - 1];
    } else if (e.key === 'PageUp' || e.key === 'PageDown') {
      next = seat;
      for (let i = 0; i < 5; i++) next = this.#neighbour(next, 0, e.key === 'PageUp' ? -1 : 1) ?? next;
    } else {
      const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!dir) return;
      next = this.#neighbour(seat, dir[0]!, dir[1]!);
    }
    e.preventDefault();
    if (next && next !== seat) this.#focusSeat(next);
  };

  /** Focus a seat from the keyboard: zoom until it is big enough to see, then pan it into view. */
  #focusSeat(seat: Seat): void {
    this.#els.get(seat.id)?.focus({ preventScroll: true });
    const v = this.#pz.view;
    const px = v.k * SEAT_SIZE;
    if (this.#viewport.clientWidth && px < KEY_PX) {
      const r = this.#viewport.getBoundingClientRect();
      this.#pz.zoomAt((this.#pz.scale * KEY_PX) / px, { x: r.left + (seat.x - v.x) * v.k, y: r.top + (seat.y - v.y) * v.k });
    }
    const r = SEAT_SIZE;
    this.#pz.reveal({ x: seat.x - r, y: seat.y - r, width: 2 * r, height: 2 * r });
  }

  /**
   * Nearest visible seat in an arrow's direction, preferring ones straight ahead so Left/Right
   * stay in the row and Up/Down cross to the next one.
   * ponytail: linear scan per keypress; fine to ~100k seats, swap for a grid index if it shows.
   */
  #neighbour(from: Seat, dx: number, dy: number): Seat | undefined {
    let best: Seat | undefined;
    let bestScore = Infinity;
    for (const s of this.#floorSeats) {
      const vx = s.x - from.x;
      const vy = s.y - from.y;
      const ahead = vx * dx + vy * dy;
      if (ahead <= 1 || this.status(s.id) === 'hidden') continue;
      const score = ahead + 3 * Math.abs(vx * dy - vy * dx);
      if (score < bestScore) (best = s), (bestScore = score);
    }
    return best;
  }

  #showTip(seat: Seat, ms?: number): void {
    if (this.#opts.tooltip === false) return;
    const el = this.#els.get(seat.id);
    if (!el) return;
    const r = el.getBoundingClientRect();
    const v = this.#canvas.getBoundingClientRect();
    const below = r.top - v.top < 40;
    const tip = this.#tip;
    tip.replaceChildren();
    const name = tip.ownerDocument.createElement('b');
    name.textContent = this.seatName(seat);
    tip.append(name);
    const info = this.#info(seat).join(' · ');
    if (info) tip.append(Object.assign(tip.ownerDocument.createElement('span'), { textContent: ` · ${info}` }));
    tip.dataset.seat = seat.id;
    tip.toggleAttribute('data-below', below);
    tip.style.left = `${Math.min(Math.max(r.left - v.left + r.width / 2, 70), v.width - 70)}px`;
    tip.style.top = `${below ? r.bottom - v.top + 6 : r.top - v.top - 6}px`;
    tip.hidden = false;
    clearTimeout(this.#timers.tip);
    this.#timers.tip = ms ? setTimeout(() => this.#hideTip(), ms) : undefined;
  }

  #hideTip(): void {
    clearTimeout(this.#timers.tip);
    this.#timers.tip = undefined;
    if (this.#tip) this.#tip.hidden = true;
  }

  async #mountUi(): Promise<void> {
    const wanted: { [K in keyof typeof ui]: unknown } = {
      controls: this.#opts.controls ?? true,
      legend: this.#opts.legend,
      popover: this.#opts.popover,
      cart: this.#opts.cart,
      minimap: this.#opts.minimap,
      floors: this.#opts.floors ?? ((this.#opts.chart.floors?.length ?? 0) > 1),
      admin: this.mode === 'admin',
      view3d: this.#opts.view3d,
    };
    for (const name of Object.keys(ui) as (keyof typeof ui)[]) {
      const opt = wanted[name];
      if (opt === false || opt === undefined) continue;
      try {
        const chunk: UiChunk = await ui[name]();
        if (this.#destroyed) return;
        this.#cleanups.push(chunk.mount(this, typeof opt === 'object' && opt ? opt : {}));
      } catch {
        // Optional UI that fails to load costs the user that UI, not the map.
      }
    }
    if (!this.#destroyed) this.#emit('ready', undefined);
  }
}

// -- styles ----------------------------------------------------------------------------------

const TAKEN = ':is([data-status=held],[data-status=booked],[data-status=notForSale])';

/**
 * One stylesheet per document. Seat states need `:hover` and `:focus-visible`, which inline
 * styles cannot express. Every colour is a `--seatjs-*` custom property with a `light-dark()`
 * fallback, so the map follows the page's `color-scheme` and a host can retheme any token.
 * The map itself never flips for RTL; surrounding UI uses logical properties.
 */
const CSS = `
.seatjs{position:relative;font-family:var(--seatjs-font,system-ui,sans-serif)}
.seatjs-canvas{position:relative;min-inline-size:0}
.seatjs[data-color-scheme=light]{color-scheme:light}
.seatjs[data-color-scheme=dark]{color-scheme:dark}
.seatjs [hidden]{display:none!important}
.seatjs-viewport{direction:ltr;overflow:hidden;inline-size:100%;aspect-ratio:var(--seatjs-aspect);max-block-size:var(--seatjs-max-height,75vh);max-inline-size:min(100%,var(--seatjs-max-width,var(--seatjs-natural-width)));margin-inline:auto;border-radius:var(--seatjs-radius,8px);background:var(--seatjs-bg,light-dark(#f8fafc,#0b1220));touch-action:pan-y;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
@media (pointer:coarse){.seatjs-viewport{min-block-size:var(--seatjs-min-height,min(60vh,480px))}}
.seatjs-svg{display:block;inline-size:100%;block-size:100%;outline:none}
.seatjs-svg text{font-family:inherit;font-weight:600}
${PALETTE.map((c, i) => `.seatjs-seat[data-palette="${i}"],.seatjs-section-lod[data-palette="${i}"]{color:var(--seatjs-palette-${i},light-dark(${c},${PALETTE_DARK[i]}))}`).join('')}
.seatjs-seat{cursor:pointer;outline:none;transition:opacity .15s;--seatjs-ink:light-dark(#fff,#0f172a)}
.seatjs-seat[color]{--seatjs-ink:#fff}
.seatjs-seat[data-ink=dark]{--seatjs-ink:#0f172a}
.seatjs-seat path{fill:transparent}
.seatjs-seat rect{fill:var(--seatjs-seat,light-dark(#fff,#1e293b));stroke:currentColor;stroke-width:2;transition:fill .1s}
.seatjs-seat text{fill:currentColor;font-size:11px;pointer-events:none}
@media (hover:hover){.seatjs-seat:is([data-status=available],[data-status=heldByMe]):hover rect{fill:color-mix(in srgb,currentColor 14%,var(--seatjs-seat,light-dark(#fff,#1e293b)))}}
.seatjs-seat[data-status=selected] rect{fill:currentColor}
.seatjs-seat[data-status=selected] text{fill:var(--seatjs-on-selected,var(--seatjs-ink))}
.seatjs-seat[data-status=heldByMe] rect{stroke-dasharray:4 3}
.seatjs-seat${TAKEN}{cursor:not-allowed}
.seatjs[data-mode=admin] .seatjs-seat${TAKEN}{cursor:pointer}
.seatjs-seat${TAKEN} rect{fill:var(--seatjs-taken-fill,var(--seatjs-hatch));stroke:none}
.seatjs-seat${TAKEN} text{fill:var(--seatjs-taken-text,light-dark(#64748b,#94a3b8))}
.seatjs-section-lod,.seatjs-area{cursor:pointer;outline:none}
.seatjs-section-lod>:first-child{fill:currentColor;stroke:currentColor;stroke-width:2}
.seatjs-section-lod[data-sold-out]{color:var(--seatjs-taken,light-dark(#cbd5e1,#334155))}
.seatjs-section-lod:hover>:first-child{fill-opacity:.95}
.seatjs-section-lod text{fill:var(--seatjs-pin-text,light-dark(#0f172a,#f8fafc));pointer-events:none}
.seatjs-section-sub{font-weight:500;opacity:.85}
.seatjs-overview{position:absolute;z-index:2;inset-block-start:8px;inset-inline-start:8px;padding:6px 12px;border:0;border-radius:999px;background:var(--seatjs-pin-bg,light-dark(rgb(255 255 255/.95),rgb(15 23 42/.95)));color:var(--seatjs-pin-text,light-dark(#0f172a,#f8fafc));font:600 12px/1 inherit;cursor:pointer;box-shadow:0 1px 4px rgb(0 0 0/.2)}
.seatjs-hatch rect{fill:var(--seatjs-taken,light-dark(#cbd5e1,#334155))}
.seatjs-hatch path{stroke:var(--seatjs-taken-line,light-dark(#e2e8f0,#475569));stroke-width:2}
.seatjs-seat[data-status=hidden]{display:none}
.seatjs-seat[data-unselectable]{cursor:not-allowed;opacity:.5}
.seatjs-seat[data-dim]{opacity:var(--seatjs-dim,.18)}
.seatjs-ring{pointer-events:none}
.seatjs-ring rect{fill:none;stroke:var(--seatjs-focus,light-dark(#0f172a,#f8fafc));stroke-width:2.5}
.seatjs-ring .seatjs-halo{stroke:var(--seatjs-focus-halo,light-dark(#fff,#0f172a));stroke-width:6.5}
.seatjs[data-numbers=off] .seatjs-seat text{display:none}
.seatjs-row{fill:var(--seatjs-muted,light-dark(#64748b,#94a3b8));font-size:12px}
.seatjs-stage path,.seatjs-shape>*,.seatjs-area>*,.seatjs-table>circle,.seatjs-table>rect{fill:var(--seatjs-stage,light-dark(#e2e8f0,#334155))}
.seatjs-area>:first-child{fill-opacity:.5}
.seatjs-objects text{fill:var(--seatjs-stage-text,light-dark(#64748b,#cbd5e1));font-size:10px}
.seatjs-objects .seatjs-text{fill:var(--seatjs-stage-text,light-dark(#64748b,#cbd5e1))}
.seatjs-pins{position:absolute;inset:0;pointer-events:none;overflow:hidden}
.seatjs-pin{position:absolute;transform:translateY(-50%);box-sizing:border-box;min-inline-size:20px;block-size:20px;padding:0 6px;border-radius:10px;background:var(--seatjs-pin-bg,light-dark(rgb(255 255 255/.95),rgb(15 23 42/.95)));color:var(--seatjs-pin-text,light-dark(#334155,#e2e8f0));font-size:12px;font-weight:600;line-height:20px;text-align:center;white-space:nowrap;box-shadow:0 1px 2px rgb(0 0 0/.2)}
.seatjs-pin-stage{transform:translate(-50%,-50%);letter-spacing:.05em}
.seatjs-tip{position:absolute;z-index:3;pointer-events:none;white-space:nowrap;transform:translate(-50%,-100%);padding:4px 8px;border:1px solid var(--seatjs-tip-border,light-dark(#0f172a,#cbd5e1));border-radius:6px;background:var(--seatjs-tip-bg,light-dark(#0f172a,#f8fafc));color:var(--seatjs-tip-text,light-dark(#fff,#0f172a));font-size:12px;box-shadow:0 4px 12px rgb(0 0 0/.2)}
.seatjs-tip[data-below]{transform:translate(-50%,0)}
.seatjs-tip b{font-weight:600}.seatjs-tip span{opacity:.8}
.seatjs-hint,.seatjs-toast{position:absolute;z-index:2;inset-block-end:8px;left:50%;transform:translateX(-50%);pointer-events:none;max-inline-size:calc(100% - 32px);inline-size:max-content;box-sizing:border-box;padding:6px 12px;border-radius:999px;background:var(--seatjs-toast-bg,rgb(15 23 42/.9));color:var(--seatjs-toast-text,#fff);font-size:13px;text-align:center}
.seatjs-toast{z-index:4}
.seatjs-toast:empty{padding:0;background:none}
@media (pointer:coarse) and (max-width:640px){.seatjs-hint,.seatjs-toast{inset-block-end:60px}}
.seatjs-sr{position:absolute;inline-size:1px;block-size:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.seatjs-overlay{position:absolute;inset:0;pointer-events:none}
.seatjs-overlay>*{pointer-events:auto}
@media (prefers-reduced-motion:reduce){.seatjs *{transition:none!important}}
`;

function injectStyles(doc: Document): void {
  if (doc.getElementById('seatjs-style')) return;
  const style = doc.createElement('style');
  style.id = 'seatjs-style';
  style.textContent = CSS;
  doc.head.appendChild(style);
}
