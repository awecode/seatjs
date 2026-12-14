import { expandChart, limitHit, num, SEAT_SIZE, type Chart, type ExpandedChart, type MaxSelected, type Point, type Seat } from './chart';
import { categorySlots, digits, drawChart, esc, PALETTE, PALETTE_DARK } from './render';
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

export interface SeatMapOptions {
  chart: Chart;
  /** Host-owned statuses by seat ID. Unlisted seats are `available`; `selected` preselects. */
  status?: { [seatId: string]: SeatStatus };
  /** Seat IDs selected at start (within `maxSelected`). */
  selected?: string[];
  /** Prices keyed by category key, or by seat ID to override one seat. */
  pricing?: { [categoryOrSeatId: string]: Price };
  /** Most seats one booking may hold, overall and per category. Reaching it emits `limit`. */
  maxSelected?: MaxSelected;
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
  change: { selected: Seat[]; removed?: Seat[]; reason?: 'taken' };
  limit: { max: number; category?: string; seat: Seat };
  click: { seat: Seat; status: SeatStatus; event: MouseEvent };
  hover: { seat: Seat | null };
  zoom: { scale: number };
  highlight: { category: string | null };
  /** After each selection change while `rules` is set; an empty list clears earlier issues. */
  issue: { issues: Issue[] };
  /** Fired when the user clicks Continue in the cart UI. */
  submit: { selected: Seat[]; ticketTypes: Record<string, string>; total: number };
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
};

interface UiChunk {
  mount(map: SeatMap, options: object): () => void;
}

const SELECTABLE: SeatStatus[] = ['available', 'heldByMe', 'selected'];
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
  /** Resolves once the optional UI chunks have mounted (the map itself draws synchronously). */
  readonly ready: Promise<void>;

  #opts: SeatMapOptions;
  #status = new Map<string, SeatStatus>();
  #selected = new Set<string>();
  #ticketTypes = new Map<string, string>();
  #els = new Map<string, SVGGElement>();
  #slots: Map<string, string | number>;
  #labels = new Map<string, string>();
  #prices = new Map<number, string>();
  #handlers = new Map<keyof SeatMapEvents, Set<(e: never) => void>>();
  #cleanups: (() => void)[] = [];
  #highlight: string | null = null;
  #focusId: string | null = null;
  #stage: (Point & { label: string }) | undefined;
  #timers: { tip?: ReturnType<typeof setTimeout>; hint?: ReturnType<typeof setTimeout>; toast?: ReturnType<typeof setTimeout> } = {};
  #hinted = false;
  #checks = 0;
  #rules: Promise<typeof import('./rules')> | undefined;
  #destroyed = false;
  #canvas: HTMLElement;
  #svg: SVGSVGElement;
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
      if (status === 'selected') preselected.push(id);
      else if (status !== 'available') this.#status.set(id, status);
    }
    for (const id of preselected) this.#add(id);
    this.#highlight = options.highlight ?? null;
    const stage = options.chart.objects.find((o) => o.type === 'shape' && o.shape === 'stage');
    const focal = stage ? { x: num(stage.x), y: num(stage.y) } : options.chart.focalPoint;
    if (focal) this.#stage = { ...focal, label: (stage?.type === 'shape' && stage.label) || this.strings.stage };

    injectStyles(el.ownerDocument);
    const b = ex.bounds;
    const id = ++maps;
    this.root = el.ownerDocument.createElement('div');
    this.root.className = 'seatjs';
    if (options.colorScheme) this.root.dataset.colorScheme = options.colorScheme;
    this.root.style.setProperty('--seatjs-aspect', `${b.width} / ${b.height}`);
    this.root.style.setProperty('--seatjs-natural-width', `${b.width * 1.25}px`);
    this.root.style.setProperty('--seatjs-hatch', `url(#seatjs-hatch-${id})`);
    const svg = drawChart({
      chart: options.chart,
      ex,
      slots: this.#slots,
      strings: this.strings,
      numerals: options.numerals,
      attrs: (seat) => {
        const status = this.status(seat.id);
        const state = SELECTABLE.includes(status) ? `aria-pressed="${status === 'selected'}"` : 'aria-disabled="true"';
        return ` data-status="${status}" aria-label="${esc(this.#aria(seat, status))}" ${state}${this.#dim(seat) ? ' data-dim=""' : ''}`;
      },
    });
    this.root.innerHTML =
      `<div class="seatjs-canvas"><div class="seatjs-viewport"><svg class="seatjs-svg" viewBox="${b.x} ${b.y} ${b.width} ${b.height}" preserveAspectRatio="xMinYMin meet" role="group" aria-label="${esc(this.strings.map)}">` +
      `<defs><pattern id="seatjs-hatch-${id}" class="seatjs-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6"/><path d="M0 0V6"/></pattern></defs>` +
      `${svg}<g class="seatjs-ring" hidden><rect class="seatjs-halo"/><rect/></g></svg></div>` +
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
    this.#pins = q('.seatjs-pins');
    this.#tip = q('.seatjs-tip');
    this.#hint = q('.seatjs-hint');
    this.#toast = q('.seatjs-toast');
    this.#live = q('.seatjs-sr');
    this.#ring = q('.seatjs-ring');
    this.overlay = q('.seatjs-overlay');
    this.#svg.querySelectorAll<SVGGElement>('.seatjs-seat').forEach((g) => this.#els.set(g.dataset.id!, g));
    // Roving tabindex: one seat is the map's single tab stop.
    this.#focusId = ex.seats.find((s) => this.status(s.id) !== 'hidden')?.id ?? null;
    const first = this.#focusId ? this.#els.get(this.#focusId) : undefined;
    if (first) first.tabIndex = 0;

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

  /** Zoom relative to the fitted chart (1 = fitted). */
  get scale(): number {
    return this.#pz.scale;
  }

  /** Currently highlighted category key, or `null` when showing all. */
  get highlighted(): string | null {
    return this.#highlight;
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
    this.#emit('submit', { selected, ticketTypes, total });
  }

  /** The seat's price entry: a per-seat override, else its category's. */
  priceOf(id: string): Price | undefined {
    const p = this.#opts.pricing;
    const seat = this.expanded.byId.get(id);
    return p?.[id] ?? (seat?.category !== undefined ? p?.[seat.category] : undefined);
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
    this.deselect(this.selected);
  }

  /**
   * Apply live status changes. A selected seat that becomes unavailable (taken by someone else)
   * leaves the selection with a toast, and `change` fires with `removed`. Setting `selected`
   * selects without limit checks.
   */
  setStatus(diff: { [seatId: string]: SeatStatus }): void {
    let changed = false;
    const removed: Seat[] = [];
    for (const [id, status] of Object.entries(diff)) {
      const seat = this.expanded.byId.get(id);
      if (!seat) continue;
      if (status === 'selected') {
        if (!this.#selected.has(id)) (this.#selected.add(id), (changed = true));
      } else {
        if (status === 'available') this.#status.delete(id);
        else this.#status.set(id, status);
        if (this.#selected.has(id) && !SELECTABLE.includes(status)) (this.#selected.delete(id), this.#ticketTypes.delete(id), removed.push(seat), (changed = true));
      }
      this.#paint(id);
    }
    if (removed.length) this.notify(this.strings.taken(removed.map((s) => this.seatName(s)).join(', ')));
    if (changed) this.#changed(removed.length ? { removed, reason: 'taken' } : {});
  }

  /** Dim every seat outside `category`; `null` shows all. */
  highlight(category: string | null): void {
    this.#highlight = category;
    for (const s of this.expanded.seats) this.#els.get(s.id)?.toggleAttribute('data-dim', this.#dim(s));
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
    const seats = one ? [one] : this.expanded.seats.filter((s) => s.section === target || s.table === target);
    if (!seats.length) return false;
    const pad = one ? SEAT_SIZE * 4 : SEAT_SIZE;
    const xs = seats.map((s) => s.x);
    const ys = seats.map((s) => s.y);
    const x = Math.min(...xs) - pad;
    const y = Math.min(...ys) - pad;
    this.#pz.zoomToRect({ x, y, width: Math.max(...xs) + pad - x, height: Math.max(...ys) + pad - y }, animate);
    return true;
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

  #selectable(id: string): boolean {
    return this.expanded.byId.has(id) && SELECTABLE.includes(this.status(id));
  }

  /** Add one seat if the rules allow; emits `limit` (and a toast) when a maximum blocks it. */
  #add(id: string, ticketType?: string): boolean {
    const seat = this.expanded.byId.get(id);
    if (!seat || this.#selected.has(id) || !this.#selectable(id)) return false;
    const hit = limitHit(this.#opts.maxSelected, this.expanded, this.#selected, seat);
    if (hit) {
      this.#emit('limit', { ...hit, seat });
      this.notify(this.strings.limit(hit.max, hit.category !== undefined ? this.#labels.get(hit.category) ?? hit.category : undefined));
      return false;
    }
    this.#selected.add(id);
    const p = this.priceOf(id);
    if (p && 'ticketTypes' in p && p.ticketTypes.length) this.#ticketTypes.set(id, ticketType ?? p.ticketTypes[0]!.key);
    this.#paint(id);
    return true;
  }

  /** Toggle from a user action; true when the seat was added. */
  #toggle(seat: Seat): boolean {
    const had = this.#selected.has(seat.id);
    if (had) this.deselect(seat.id);
    else if (this.#add(seat.id)) this.#changed();
    else return false;
    const max = this.#opts.maxSelected;
    this.#live.textContent = this.strings.announce(this.seatName(seat), !had, this.#selected.size, typeof max === 'number' ? max : max?.total);
    return !had;
  }

  #changed(extra: Partial<SeatMapEvents['change']> = {}): void {
    this.#emit('change', { selected: this.selected.map((id) => this.expanded.byId.get(id)!), ...extra });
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
    g.setAttribute('aria-label', this.#aria(seat, status));
    if (SELECTABLE.includes(status)) {
      g.setAttribute('aria-pressed', String(status === 'selected'));
      g.removeAttribute('aria-disabled');
    } else {
      g.removeAttribute('aria-pressed');
      g.setAttribute('aria-disabled', 'true');
    }
  }

  #tapPx(): readonly [number, number] {
    return media('(pointer: coarse)') ? TAP_COARSE : TAP_FINE;
  }

  #onView(view: View, scale: number): void {
    const W = this.#viewport.clientWidth;
    const H = this.#viewport.clientHeight;
    if (W && H) this.#svg.setAttribute('viewBox', `${view.x} ${view.y} ${W / view.k} ${H / view.k}`);
    const seatPx = view.k * SEAT_SIZE;
    const measured = W > 0;
    const tapZoom = measured && seatPx < this.#tapPx()[0];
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
      for (const row of this.expanded.rows) {
        if (row.labels === 'none') continue;
        const [a, b] = row.start.x <= row.end.x ? [row.start, row.end] : [row.end, row.start];
        if (a.x >= edge || b.x <= edge) continue;
        const y = (a.y + ((edge - a.x) / (b.x - a.x)) * (b.y - a.y) - view.y) * view.k;
        if (y > 12 && y < H - 12) html += `<span class="seatjs-pin" style="left:${offX + 4}px;top:${offY + y}px">${esc(digits(row.label, this.#opts.numerals))}</span>`;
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
    const seatPx = this.#pz.view.k * SEAT_SIZE;
    const [min, target] = this.#tapPx();
    // Seats too small to hit reliably (a big hall on a phone): zoom to the tap first.
    if (this.#viewport.clientWidth && seatPx < min) {
      this.#hideTip();
      this.#pz.zoomAt((this.#pz.scale * target) / seatPx, { x: e.clientX, y: e.clientY }, true);
      return;
    }
    const seat = this.#seatAt(e.target);
    if (!seat) return;
    this.#emit('click', { seat, status: this.status(seat.id), event: e });
    if (this.#opts.popover) {
      this.#hideTip();
      return;
    }
    const added = this.#toggle(seat);
    // Touch has no hover: confirm what was picked.
    const type = (e as PointerEvent).pointerType;
    if (added && type && type !== 'mouse') this.#showTip(seat, TIP_MS);
  };

  #onOver = (e: PointerEvent) => {
    const seat = this.#seatAt(e.target);
    if (!seat || seat === this.#seatAt(e.relatedTarget)) return;
    this.#emit('hover', { seat });
    if (e.pointerType === 'mouse' && SELECTABLE.includes(this.status(seat.id)) && this.root.dataset.numbers === 'on') this.#showTip(seat);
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
    for (const s of this.expanded.seats) {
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
${PALETTE.map((c, i) => `.seatjs-seat[data-palette="${i}"]{color:var(--seatjs-palette-${i},light-dark(${c},${PALETTE_DARK[i]}))}`).join('')}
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
.seatjs-seat${TAKEN} rect{fill:var(--seatjs-taken-fill,var(--seatjs-hatch));stroke:none}
.seatjs-seat${TAKEN} text{fill:var(--seatjs-taken-text,light-dark(#64748b,#94a3b8))}
.seatjs-hatch rect{fill:var(--seatjs-taken,light-dark(#cbd5e1,#334155))}
.seatjs-hatch path{stroke:var(--seatjs-taken-line,light-dark(#e2e8f0,#475569));stroke-width:2}
.seatjs-seat[data-status=hidden]{display:none}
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
