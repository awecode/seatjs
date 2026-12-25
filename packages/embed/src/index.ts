import {
  SeatMap,
  type Chart,
  type MaxSelected,
  type Price,
  type Seat,
  type SeatMapEvents,
  type SeatMapOptions,
  type SeatStatus,
} from '@seatjs/core';

export interface SeatJsReadyDetail {
  map: SeatMap;
}

export type SeatJsChangeDetail = SeatMapEvents['change'] & {
  seatIds: string[];
};

export type SeatJsSubmitDetail = SeatMapEvents['submit'] & {
  seatIds: string[];
};

export interface SeatJsErrorDetail {
  error: Error;
  phase: 'chart' | 'status' | 'pricing' | 'mount' | 'checkout';
}

export interface SeatJsElementEventMap {
  'seatjs:ready': CustomEvent<SeatJsReadyDetail>;
  'seatjs:change': CustomEvent<SeatJsChangeDetail>;
  'seatjs:submit': CustomEvent<SeatJsSubmitDetail>;
  'seatjs:error': CustomEvent<SeatJsErrorDetail>;
}

const VALID_STATUS = new Set<string>(['available', 'selected', 'heldByMe', 'held', 'booked', 'notForSale', 'hidden']);

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

const toError = (err: unknown): Error => (err instanceof Error ? err : new Error(String(err)));

function normalizeOrigin(origin: string): string {
  const trimmed = origin.trim();
  if (!trimmed) throw new Error('Origin is required');
  if (trimmed === '*') return '*';
  const u = new URL(trimmed);
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error(`Unsupported origin protocol: ${u.protocol}`);
  return u.origin;
}

function resolveAllowedOrigins(targetOrigin: string, allowedOrigins?: string[]): Set<string> {
  if (allowedOrigins) return new Set(allowedOrigins.map(normalizeOrigin));
  // Never implicitly accept commands from `*` when targetOrigin is `*`; wildcard ingress requires explicit `allowedOrigins: ['*']`.
  return targetOrigin === '*' ? new Set() : new Set([targetOrigin]);
}

function boolAttr(el: Element, name: string): boolean | undefined {
  if (!el.hasAttribute(name)) return undefined;
  const v = el.getAttribute(name)?.trim().toLowerCase();
  return v !== 'false' && v !== '0';
}

function parseStatusMap(raw: unknown): Record<string, SeatStatus | number> | null {
  if (!isRecord(raw)) return null;
  const out: Record<string, SeatStatus | number> = {};
  for (const [id, val] of Object.entries(raw)) {
    if (typeof val === 'string' && VALID_STATUS.has(val)) out[id] = val as SeatStatus;
    else if (typeof val === 'number' && Number.isFinite(val) && val >= 0) out[id] = val;
  }
  return out;
}

function parseIdList(raw: unknown): string | string[] | null {
  if (typeof raw === 'string') return raw;
  if (Array.isArray(raw) && raw.every((x) => typeof x === 'string')) return raw;
  return null;
}

function injectEmbedStyle(doc: Document): void {
  if (doc.getElementById('seatjs-embed-style')) return;
  const s = doc.createElement('style');
  s.id = 'seatjs-embed-style';
  s.textContent = 'seatjs-map{display:block}';
  doc.head.appendChild(s);
}

const BaseElement = (typeof HTMLElement === 'function' ? HTMLElement : class {}) as typeof HTMLElement;

/**
 * `<seatjs-map>` drop-in Web Component for embedding interactive seat maps in static HTML,
 * WordPress, or CMS templates without writing setup code.
 */
export class SeatJsMapElement extends BaseElement {
  static readonly observedAttributes = [
    'chart-url',
    'status-url',
    'pricing',
    'locale',
    'numerals',
    'currency',
    'theme',
    'max-selected',
    'cart',
    'legend',
    'popover',
    'controls',
    'minimap',
    'checkout-url',
    'checkout-method',
    'poll-interval',
    'parent-origin',
  ];

  #map: SeatMap | null = null;
  #bridge: IframeBridge | null = null;
  #mountEl: HTMLDivElement | null = null;
  #chartProp: Chart | null = null;
  #abort: AbortController | null = null;
  #pollAbort: AbortController | null = null;
  #pollTimer: ReturnType<typeof setInterval> | undefined;
  #polling = false;
  #seq = 0;

  get map(): SeatMap | null {
    return this.#map;
  }

  get chart(): Chart | null {
    return this.#chartProp ?? this.#map?.chart ?? null;
  }

  set chart(value: Chart | null) {
    this.#chartProp = value;
    if (this.isConnected) void this.#load();
  }

  get selected(): string[] {
    return this.#map?.selected ?? [];
  }

  select(ids: string | string[], ticketType?: string): void {
    this.#map?.select(ids, ticketType);
  }

  deselect(ids: string | string[]): void {
    this.#map?.deselect(ids);
  }

  clear(): void {
    this.#map?.clear();
  }

  setStatus(diff: Record<string, SeatStatus | number>): void {
    this.#map?.setStatus(diff);
  }

  submit(): void {
    this.#map?.emitSubmit();
  }

  /** Performs GET checkout navigation; exposed as a method so hosts or tests can intercept if needed. */
  navigate(url: string): void {
    this.ownerDocument.defaultView?.location.assign(url);
  }

  connectedCallback(): void {
    injectEmbedStyle(this.ownerDocument);
    if (!this.#mountEl) {
      this.#mountEl = this.ownerDocument.createElement('div');
      this.#mountEl.className = 'seatjs-embed';
    }
    if (!this.#mountEl.isConnected) this.append(this.#mountEl);
    void this.#load();
  }

  disconnectedCallback(): void {
    this.#seq++;
    this.#teardown();
  }

  attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null): void {
    if (oldValue === newValue || !this.isConnected) return;
    if (name === 'checkout-url' || name === 'checkout-method') return;
    if (name === 'theme' && this.#map) {
      if (newValue === 'light' || newValue === 'dark') this.#map.root.dataset.colorScheme = newValue;
      else delete this.#map.root.dataset.colorScheme;
      return;
    }
    if (name === 'poll-interval') {
      this.#startPoll();
      return;
    }
    if (name === 'status-url' && this.#map) {
      this.#startPoll();
      if (newValue) void this.#refreshStatus(newValue);
      return;
    }
    void this.#load();
  }

  #teardown(): void {
    this.#abort?.abort();
    this.#abort = null;
    this.#stopPoll();
    this.#bridge?.destroy();
    this.#bridge = null;
    this.#map?.destroy();
    this.#map = null;
  }

  #stopPoll(): void {
    if (this.#pollTimer !== undefined) {
      clearInterval(this.#pollTimer);
      this.#pollTimer = undefined;
    }
    this.#pollAbort?.abort();
    this.#pollAbort = null;
    this.#polling = false;
  }

  #startPoll(): void {
    this.#stopPoll();
    const statusUrl = this.getAttribute('status-url')?.trim();
    const raw = this.getAttribute('poll-interval')?.trim();
    if (!statusUrl || !raw || !this.#map) return;
    const ms = Number(raw);
    if (!Number.isFinite(ms) || ms <= 0) return;
    this.#pollTimer = setInterval(() => {
      const url = this.getAttribute('status-url')?.trim();
      if (url && !this.#polling) void this.#refreshStatus(url);
    }, ms);
  }

  async #refreshStatus(url: string): Promise<void> {
    this.#polling = true;
    const ac = (this.#pollAbort = new AbortController());
    try {
      const res = await fetch(url, { signal: ac.signal });
      if (!res.ok) throw new Error(`Failed to fetch status (${res.status})`);
      const raw: unknown = await res.json();
      const diff = parseStatusMap(raw);
      if (!diff) throw new Error('Invalid status JSON');
      if (!ac.signal.aborted) this.#map?.setStatus(diff);
    } catch (err) {
      if (!ac.signal.aborted) this.#emitError(err, 'status');
    } finally {
      if (this.#pollAbort === ac) this.#pollAbort = null;
      this.#polling = false;
    }
  }

  #inlineChartScript(): HTMLScriptElement | null {
    return this.querySelector<HTMLScriptElement>('script[slot="chart"]');
  }

  async #load(): Promise<void> {
    const seq = ++this.#seq;
    this.#teardown();

    let script = this.#inlineChartScript();
    let chartUrl = this.getAttribute('chart-url')?.trim();
    if (!this.#chartProp && !script && !chartUrl) {
      // Streaming HTML parsers may connect `<seatjs-map>` a microtask before its `<script slot="chart">` child.
      await Promise.resolve();
      if (seq !== this.#seq || !this.isConnected) return;
      script = this.#inlineChartScript();
      chartUrl = this.getAttribute('chart-url')?.trim();
      if (!this.#chartProp && !script && !chartUrl) return;
    }

    const ac = (this.#abort = new AbortController());

    let pricing: Record<string, Price> | undefined;
    const pricingAttr = this.getAttribute('pricing')?.trim();
    if (pricingAttr) {
      try {
        const parsed: unknown = JSON.parse(pricingAttr);
        if (!isRecord(parsed)) throw new Error('pricing must be a JSON object');
        pricing = parsed as Record<string, Price>;
      } catch (err) {
        this.#emitError(err, 'pricing');
        return;
      }
    }

    let maxSelected: MaxSelected | undefined;
    const maxAttr = this.getAttribute('max-selected')?.trim();
    if (maxAttr) {
      try {
        if (maxAttr.startsWith('{')) {
          const parsed: unknown = JSON.parse(maxAttr);
          if (!isRecord(parsed)) throw new Error('max-selected must be a number or object');
          maxSelected = parsed as MaxSelected;
        } else {
          const n = Number(maxAttr);
          if (!Number.isFinite(n) || n < 0) throw new Error('max-selected must be a non-negative number');
          maxSelected = Math.floor(n);
        }
      } catch (err) {
        this.#emitError(err, 'mount');
        return;
      }
    }

    let cart: SeatMapOptions['cart'];
    const cartAttr = this.getAttribute('cart')?.trim();
    if (this.hasAttribute('cart')) {
      if (cartAttr?.startsWith('{')) {
        try {
          const parsed: unknown = JSON.parse(cartAttr);
          if (!isRecord(parsed)) throw new Error('cart options must be a JSON object');
          cart = parsed as SeatMapOptions['cart'];
        } catch (err) {
          this.#emitError(err, 'mount');
          return;
        }
      } else {
        cart = boolAttr(this, 'cart');
      }
    }

    const statusUrl = this.getAttribute('status-url')?.trim();
    const localeAttr = this.getAttribute('locale')?.trim();
    const isNe = localeAttr === 'ne' || (localeAttr?.startsWith('ne-') ?? false);

    const chartPromise: Promise<Chart | null> = (async () => {
      if (this.#chartProp) return this.#chartProp;
      if (script) {
        try {
          return JSON.parse(script.textContent || '') as Chart;
        } catch (err) {
          this.#emitError(err, 'chart');
          return null;
        }
      }
      try {
        const res = await fetch(chartUrl!, { signal: ac.signal });
        if (!res.ok) throw new Error(`Failed to fetch chart (${res.status})`);
        return (await res.json()) as Chart;
      } catch (err) {
        if (!ac.signal.aborted) this.#emitError(err, 'chart');
        return null;
      }
    })();

    const statusPromise: Promise<Record<string, SeatStatus | number> | undefined | null> = (async () => {
      if (!statusUrl) return undefined;
      try {
        const res = await fetch(statusUrl, { signal: ac.signal });
        if (!res.ok) throw new Error(`Failed to fetch status (${res.status})`);
        const parsed = parseStatusMap(await res.json());
        if (!parsed) throw new Error('Invalid status JSON');
        return parsed;
      } catch (err) {
        if (!ac.signal.aborted) this.#emitError(err, 'status');
        return null;
      }
    })();

    const stringsPromise = isNe ? import('@seatjs/core/locales/ne').then((m) => m.ne) : Promise.resolve(undefined);

    const [chart, status, strings] = await Promise.all([chartPromise, statusPromise, stringsPromise]);
    if (seq !== this.#seq || !this.isConnected || ac.signal.aborted) return;
    if (!chart || status === null) return;

    if (!isRecord(chart) || !Array.isArray((chart as { objects?: unknown }).objects)) {
      this.#emitError(new Error('Invalid chart JSON: expected objects array'), 'chart');
      return;
    }

    const theme = this.getAttribute('theme')?.trim();
    const colorScheme = theme === 'light' || theme === 'dark' ? theme : undefined;
    const numeralsAttr = this.getAttribute('numerals')?.trim();
    const numerals = numeralsAttr === 'deva' || numeralsAttr === 'latn' ? numeralsAttr : isNe ? 'deva' : undefined;
    const currency = this.getAttribute('currency')?.trim() || undefined;

    if (!this.#mountEl) {
      this.#mountEl = this.ownerDocument.createElement('div');
      this.#mountEl.className = 'seatjs-embed';
    }
    this.#mountEl.replaceChildren();
    if (!this.#mountEl.isConnected) this.append(this.#mountEl);

    let map: SeatMap;
    try {
      map = new SeatMap(this.#mountEl, {
        chart,
        status,
        pricing,
        maxSelected,
        locale: localeAttr ? (localeAttr === 'ne' ? 'ne-NP' : localeAttr) : undefined,
        numerals,
        currency,
        strings,
        colorScheme,
        cart,
        legend: boolAttr(this, 'legend'),
        popover: boolAttr(this, 'popover'),
        controls: boolAttr(this, 'controls'),
        minimap: boolAttr(this, 'minimap'),
      });
    } catch (err) {
      this.#emitError(err, 'mount');
      return;
    }

    this.#map = map;
    map.on('change', (e) => {
      this.#emit('seatjs:change', { ...e, seatIds: e.selected.map((s) => s.id) });
    });
    map.on('submit', (e) => this.#onSubmit(e));

    const parentOrigin = this.getAttribute('parent-origin')?.trim();
    if (parentOrigin) {
      try {
        this.#bridge = createIframeBridge(map, { targetOrigin: parentOrigin });
      } catch (err) {
        this.#emitError(err, 'mount');
      }
    }

    this.#startPoll();

    await map.ready;
    if (seq !== this.#seq || !this.isConnected) return;
    this.#emit('seatjs:ready', { map });
  }

  #onSubmit(e: SeatMapEvents['submit']): void {
    const seatIds = e.selected.map((s) => s.id);
    const ev = new CustomEvent<SeatJsSubmitDetail>('seatjs:submit', {
      bubbles: true,
      composed: true,
      cancelable: true,
      detail: { ...e, seatIds },
    });
    this.dispatchEvent(ev);
    if (ev.defaultPrevented) return;

    const rawUrl = this.getAttribute('checkout-url')?.trim();
    if (!rawUrl) return;

    let url: URL;
    try {
      url = new URL(rawUrl, this.ownerDocument.baseURI || 'http://localhost');
      if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        throw new Error(`Unsupported checkout-url protocol: ${url.protocol}`);
      }
    } catch (err) {
      this.#emitError(err, 'checkout');
      return;
    }

    const method = this.getAttribute('checkout-method')?.trim().toLowerCase();
    if (method === 'post') {
      const doc = this.ownerDocument;
      const form = doc.createElement('form');
      form.method = 'POST';
      form.action = url.toString();
      form.hidden = true;
      const fields: [string, string][] = [
        ['seats', seatIds.join(',')],
        ['total', String(e.total)],
      ];
      if (Object.keys(e.ticketTypes).length > 0) fields.push(['ticket_types', JSON.stringify(e.ticketTypes)]);
      if (e.areas && Object.keys(e.areas).length > 0) fields.push(['areas', JSON.stringify(e.areas)]);
      for (const [name, value] of fields) {
        const input = doc.createElement('input');
        input.type = 'hidden';
        input.name = name;
        input.value = value;
        form.append(input);
      }
      doc.body.append(form);
      form.submit();
      form.remove();
      return;
    }

    url.searchParams.set('seats', seatIds.join(','));
    if (Object.keys(e.ticketTypes).length > 0) url.searchParams.set('ticket_types', JSON.stringify(e.ticketTypes));
    if (e.areas && Object.keys(e.areas).length > 0) url.searchParams.set('areas', JSON.stringify(e.areas));
    const href = url.toString().replace(/([?&]seats=)([^&#]*)/, (_, prefix: string, val: string) => prefix + val.replace(/%2C/gi, ','));
    this.navigate(href);
  }

  #emit<K extends keyof SeatJsElementEventMap>(type: K, detail: SeatJsElementEventMap[K]['detail']): void {
    this.dispatchEvent(new CustomEvent(type, { bubbles: true, composed: true, detail }));
  }

  #emitError(err: unknown, phase: SeatJsErrorDetail['phase']): void {
    this.#emit('seatjs:error', { error: toError(err), phase });
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('seatjs-map')) {
  customElements.define('seatjs-map', SeatJsMapElement);
}

declare global {
  interface HTMLElementTagNameMap {
    'seatjs-map': SeatJsMapElement;
  }
}

// -- iframe postMessage bridge ----------------------------------------------------------------

export type SeatJsChildMessage =
  | { type: 'seatjs:ready'; payload: { selected: Seat[]; seatIds: string[]; areas?: Record<string, number>; height: number } }
  | { type: 'seatjs:change'; payload: SeatJsChangeDetail }
  | { type: 'seatjs:submit'; payload: SeatJsSubmitDetail }
  | { type: 'seatjs:resize'; payload: { width: number; height: number } };

export type SeatJsParentMessage =
  | { type: 'seatjs:setStatus'; payload: Record<string, SeatStatus | number> }
  | { type: 'seatjs:select'; payload: string | string[] | { ids: string | string[]; ticketType?: string } }
  | { type: 'seatjs:deselect'; payload: string | string[] | { ids: string | string[] } }
  | { type: 'seatjs:clear'; payload?: undefined | Record<string, never> }
  | { type: 'seatjs:highlight'; payload: string | null | { category: string | null } };

export interface PostMessageTarget {
  postMessage(message: unknown, targetOrigin: string): void;
}

export interface IframeBridgeOptions {
  /**
   * Origin of the parent page receiving events (e.g. `'https://shilpeetheatre.com'`).
   * Pass `'*'` only when outbound messages are non-sensitive public broadcasts.
   */
  targetOrigin: string;
  /**
   * Origins permitted to send commands (`setStatus`, `select`, `deselect`, `clear`, `highlight`)
   * into this iframe. Defaults to `[targetOrigin]` when `targetOrigin` is a concrete origin,
   * or `[]` when `targetOrigin` is `'*'` (explicitly include `'*'` here to allow any origin).
   */
  allowedOrigins?: string[];
  /** Report size changes via `ResizeObserver` so parent iframes avoid double scrollbars. @default true */
  autoResize?: boolean;
  /** Element measured for `seatjs:resize`. Defaults to `map.root`. */
  resizeElement?: HTMLElement;
  /** Override parent window target (defaults to `window.parent`). */
  parentWindow?: PostMessageTarget | null;
  /** Override window on which `message` events are listened (defaults to `map.root.ownerDocument.defaultView`). */
  listenWindow?: Window | null;
}

export interface IframeBridge {
  /** Manually measure and post `seatjs:resize` if dimensions changed. */
  resize(): void;
  /** Disconnect listeners and observers. */
  destroy(): void;
}

/**
 * Child-side bridge inside an embedded iframe. Forwards `ready`, `change`, `submit` and `resize`
 * to the parent window and executes validated parent commands on `map`.
 */
export function createIframeBridge(map: SeatMap, opts: IframeBridgeOptions): IframeBridge {
  const targetOrigin = normalizeOrigin(opts.targetOrigin);
  const allowed = resolveAllowedOrigins(targetOrigin, opts.allowedOrigins);
  const win = opts.listenWindow ?? map.root.ownerDocument.defaultView ?? (typeof window !== 'undefined' ? window : null);
  const parent = opts.parentWindow !== undefined ? opts.parentWindow : win?.parent ?? null;
  const el = opts.resizeElement ?? map.root;

  let destroyed = false;
  let lastW = -1;
  let lastH = -1;

  const post = <T extends SeatJsChildMessage['type']>(
    type: T,
    payload: Extract<SeatJsChildMessage, { type: T }>['payload'],
  ): void => {
    if (destroyed || !parent) return;
    parent.postMessage({ type, payload }, targetOrigin);
  };

  const measure = (entry?: ResizeObserverEntry): { width: number; height: number } => {
    const box = entry?.borderBoxSize?.[0];
    const cr = entry?.contentRect;
    const rect = el.getBoundingClientRect();
    const width = Math.ceil(box?.inlineSize || cr?.width || rect.width || el.scrollWidth || el.offsetWidth || 0);
    const height = Math.ceil(box?.blockSize || cr?.height || rect.height || el.scrollHeight || el.offsetHeight || 0);
    return { width, height };
  };

  const reportResize = (entry?: ResizeObserverEntry): void => {
    const { width, height } = measure(entry);
    if (width === lastW && height === lastH) return;
    lastW = width;
    lastH = height;
    post('seatjs:resize', { width, height });
  };

  const onMessage = (e: MessageEvent): void => {
    if (destroyed) return;
    if (!allowed.has('*') && !allowed.has(e.origin)) return;
    if (e.source && parent && e.source !== parent) return;
    if (!isRecord(e.data) || typeof e.data.type !== 'string') return;

    const { type, payload } = e.data;
    switch (type) {
      case 'seatjs:setStatus': {
        const diff = parseStatusMap(payload);
        if (diff) map.setStatus(diff);
        break;
      }
      case 'seatjs:select': {
        const direct = parseIdList(payload);
        if (direct !== null) {
          map.select(direct);
        } else if (isRecord(payload)) {
          const ids = parseIdList(payload.ids);
          if (ids !== null) map.select(ids, typeof payload.ticketType === 'string' ? payload.ticketType : undefined);
        }
        break;
      }
      case 'seatjs:deselect': {
        const direct = parseIdList(payload);
        if (direct !== null) {
          map.deselect(direct);
        } else if (isRecord(payload)) {
          const ids = parseIdList(payload.ids);
          if (ids !== null) map.deselect(ids);
        }
        break;
      }
      case 'seatjs:clear':
        map.clear();
        break;
      case 'seatjs:highlight':
        if (payload === null || typeof payload === 'string') map.highlight(payload);
        else if (isRecord(payload) && (payload.category === null || typeof payload.category === 'string')) map.highlight(payload.category);
        break;
    }
  };

  win?.addEventListener('message', onMessage);

  const offChange = map.on('change', (e) => {
    post('seatjs:change', { ...e, seatIds: e.selected.map((s) => s.id) });
  });
  const offSubmit = map.on('submit', (e) => {
    post('seatjs:submit', { ...e, seatIds: e.selected.map((s) => s.id) });
  });

  let ro: ResizeObserver | null = null;
  if (opts.autoResize !== false && typeof ResizeObserver === 'function') {
    ro = new ResizeObserver((entries) => reportResize(entries[0]));
    ro.observe(el);
  }

  void map.ready.then(() => {
    if (destroyed) return;
    const { height } = measure();
    const selectedIds = map.selected;
    const selected = selectedIds.map((id) => map.expanded.byId.get(id)!).filter(Boolean);
    const areas = map.expanded.areas.length > 0 ? map.selectedAreas : undefined;
    post('seatjs:ready', { selected, seatIds: selectedIds, ...(areas && { areas }), height });
    if (opts.autoResize !== false) reportResize();
  });

  return {
    resize: () => reportResize(),
    destroy() {
      if (destroyed) return;
      destroyed = true;
      win?.removeEventListener('message', onMessage);
      offChange();
      offSubmit();
      ro?.disconnect();
      ro = null;
    },
  };
}

export interface IframeClientEvents {
  ready: Extract<SeatJsChildMessage, { type: 'seatjs:ready' }>['payload'];
  change: SeatJsChangeDetail;
  submit: SeatJsSubmitDetail;
  resize: { width: number; height: number };
}

export interface IframeClientOptions {
  /**
   * Expected origin of the embedded iframe (e.g. `'https://tickets.thuprai.com'`).
   * Inferred from `iframe.src` if omitted.
   */
  targetOrigin?: string;
  /**
   * Origins allowed to deliver messages from the iframe. Defaults to `[targetOrigin]` when
   * `targetOrigin` is a specific origin, or `[]` when `targetOrigin` is `'*'`.
   */
  allowedOrigins?: string[];
  /** Resize `iframe.style.height` automatically on `seatjs:resize` and `seatjs:ready`. @default true */
  autoResize?: boolean;
  /** Override target `contentWindow` (useful in tests). */
  childWindow?: PostMessageTarget | null;
  /** Override window on which `message` events are listened. */
  listenWindow?: Window | null;
}

/**
 * Parent-page controller for an embedded seatjs `<iframe>`. Validates incoming message origins,
 * auto-resizes the iframe element, and sends commands (`setStatus`, `select`, `deselect`, `clear`, `highlight`).
 */
export class SeatJsIframeClient {
  readonly iframe: HTMLIFrameElement;
  readonly targetOrigin: string;

  #allowed: Set<string>;
  #autoResize: boolean;
  #win: Window | null;
  #childOverride: PostMessageTarget | null | undefined;
  #handlers = new Map<keyof IframeClientEvents, Set<(e: never) => void>>();
  #destroyed = false;

  constructor(iframe: HTMLIFrameElement, opts: IframeClientOptions = {}) {
    this.iframe = iframe;
    const rawOrigin = opts.targetOrigin ?? this.#inferIframeOrigin();
    if (!rawOrigin) throw new Error('targetOrigin is required when iframe has no http(s) src');
    this.targetOrigin = normalizeOrigin(rawOrigin);
    this.#allowed = resolveAllowedOrigins(this.targetOrigin, opts.allowedOrigins);
    this.#autoResize = opts.autoResize ?? true;
    this.#childOverride = opts.childWindow;
    this.#win = opts.listenWindow ?? iframe.ownerDocument.defaultView ?? (typeof window !== 'undefined' ? window : null);
    this.#win?.addEventListener('message', this.#onMessage);
  }

  on<K extends keyof IframeClientEvents>(event: K, fn: (e: IframeClientEvents[K]) => void): () => void {
    const set = this.#handlers.get(event) ?? new Set();
    this.#handlers.set(event, set.add(fn as (e: never) => void));
    return () => set.delete(fn as (e: never) => void);
  }

  setStatus(diff: Record<string, SeatStatus | number>): void {
    this.#post('seatjs:setStatus', diff);
  }

  select(ids: string | string[], ticketType?: string): void {
    this.#post('seatjs:select', ticketType !== undefined ? { ids, ticketType } : ids);
  }

  deselect(ids: string | string[]): void {
    this.#post('seatjs:deselect', ids);
  }

  clear(): void {
    this.#post('seatjs:clear', undefined);
  }

  highlight(category: string | null): void {
    this.#post('seatjs:highlight', category);
  }

  destroy(): void {
    if (this.#destroyed) return;
    this.#destroyed = true;
    this.#win?.removeEventListener('message', this.#onMessage);
    this.#handlers.clear();
  }

  #inferIframeOrigin(): string | null {
    const src = this.iframe.getAttribute('src')?.trim() || this.iframe.src?.trim();
    if (!src) return null;
    const u = new URL(src, this.iframe.ownerDocument.baseURI || 'http://localhost');
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.origin : null;
  }

  #childWindow(): PostMessageTarget | null {
    return this.#childOverride !== undefined ? this.#childOverride : this.iframe.contentWindow;
  }

  #post<T extends SeatJsParentMessage['type']>(
    type: T,
    payload: Extract<SeatJsParentMessage, { type: T }>['payload'],
  ): void {
    if (this.#destroyed) return;
    this.#childWindow()?.postMessage({ type, payload }, this.targetOrigin);
  }

  #applyHeight(height: unknown): void {
    if (!this.#autoResize) return;
    if (typeof height === 'number' && Number.isFinite(height) && height > 0) {
      this.iframe.style.height = `${Math.ceil(height)}px`;
    }
  }

  #emit<K extends keyof IframeClientEvents>(event: K, detail: IframeClientEvents[K]): void {
    this.#handlers.get(event)?.forEach((fn) => (fn as (e: IframeClientEvents[K]) => void)(detail));
  }

  #onMessage = (e: MessageEvent): void => {
    if (this.#destroyed) return;
    if (!this.#allowed.has('*') && !this.#allowed.has(e.origin)) return;
    const expectedSource = this.#childWindow();
    if (e.source && expectedSource && e.source !== expectedSource) return;
    if (!isRecord(e.data) || typeof e.data.type !== 'string') return;

    const { type, payload } = e.data;
    if (!isRecord(payload)) return;

    switch (type) {
      case 'seatjs:ready':
        this.#applyHeight(payload.height);
        this.#emit('ready', payload as IframeClientEvents['ready']);
        break;
      case 'seatjs:change':
        this.#emit('change', payload as unknown as SeatJsChangeDetail);
        break;
      case 'seatjs:submit':
        this.#emit('submit', payload as unknown as SeatJsSubmitDetail);
        break;
      case 'seatjs:resize':
        this.#applyHeight(payload.height);
        this.#emit('resize', payload as IframeClientEvents['resize']);
        break;
    }
  };
}
