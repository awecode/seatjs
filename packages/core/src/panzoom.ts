import type { Rect } from './chart';

/** The chart point shown at the viewport's top-left corner, and CSS px per chart unit. */
export interface View {
  x: number;
  y: number;
  k: number;
}

export interface PanZoom {
  readonly view: View;
  /** Zoom relative to fitting the whole chart: 1 = fitted. */
  readonly scale: number;
  /** The last pointer gesture moved far enough to count as a drag; its click should be ignored. */
  readonly dragged: boolean;
  /** Zoom to `scale` (relative) keeping the chart point under `client` still. */
  zoomAt(scale: number, client?: { x: number; y: number }, animate?: boolean): void;
  zoomToRect(rect: Rect, animate?: boolean): void;
  /** Pan the least distance that brings `rect` fully into view. */
  reveal(rect: Rect): void;
  reset(animate?: boolean): void;
  /** Re-measure after the viewport changed size, keeping the zoom and centre. */
  resize(): void;
  destroy(): void;
}

interface Options {
  maxScale: number;
  /** Zoom always reaches at least this many CSS px per chart unit, however big the chart. */
  minMaxK: number;
  /** Screen px the content may be panned past each edge once it overflows: [top, right, bottom, left]. */
  pad: [number, number, number, number];
  onChange: (view: View, scale: number) => void;
  /** Double-tap / double-click zooms in unless it lands on something this accepts. */
  ignoreDoubleTap: (target: EventTarget | null) => boolean;
  /** Inverse of any CSS transform on the drawing, as viewport px to viewport px; null when flat. */
  unproject: () => ((p: { x: number; y: number }) => { x: number; y: number }) | null;
  reducedMotion: () => boolean;
}

const DRAG_PX = 6;
const DOUBLE_TAP_MS = 300;
const ANIMATE_MS = 220;
const DECAY = 0.95; // inertia: velocity kept per frame

/**
 * Pan and zoom over a fixed content box (`bounds`, chart units) inside `viewport`.
 *
 * Owns no DOM besides listeners and `touch-action`: it reports a view and the caller draws it
 * (the seat map writes it to the SVG viewBox, so text and strokes stay crisp at any zoom).
 * Unzoomed, one finger scrolls the page (`pan-y`) and plain wheel scrolls too; pinch and
 * ctrl/cmd+wheel zoom; once zoomed, one finger or the mouse pans.
 */
export function createPanZoom(viewport: HTMLElement, bounds: Rect, opts: Options): PanZoom {
  let W = 0;
  let H = 0;
  let fitK = 1;
  let view: View = { x: bounds.x, y: bounds.y, k: 1 };
  let frame = 0;
  let dragged = false;
  let pointerType = 'mouse';
  let downAt: { x: number; y: number } | null = null;
  let lastTap: { t: number; x: number; y: number } | null = null;
  const pointers = new Map<number, { x: number; y: number }>();
  let gesture: { view: View; mid: { x: number; y: number }; dist: number; scrolled: number } | null = null;
  // Pan velocity in screen px per ms, and the last sample it came from.
  let vel = { x: 0, y: 0 };
  let last = { x: 0, y: 0, t: 0 };

  const scaleOf = (v: View) => v.k / fitK;
  // A huge chart on a phone can fit so small that `maxScale` alone never makes seats tappable.
  const clampK = (k: number) => Math.min(Math.max(k, fitK), Math.max(fitK * opts.maxScale, opts.minMaxK));

  // Content smaller than the viewport on an axis is centred; larger may be panned up to `pad`
  // past its edges (room for pinned labels and the zoom controls), no further.
  function clamp(v: View): View {
    const k = clampK(v.k);
    const [top, right, bottom, left] = opts.pad;
    const axis = (pos: number, start: number, size: number, screen: number, before: number, after: number) => {
      const visible = screen / k;
      return visible >= size ? start + (size - visible) / 2 : Math.min(Math.max(pos, start - before / k), start + size - visible + after / k);
    };
    return { k, x: axis(v.x, bounds.x, bounds.width, W, left, right), y: axis(v.y, bounds.y, bounds.height, H, top, bottom) };
  }

  function set(v: View): void {
    view = clamp(v);
    viewport.style.touchAction = scaleOf(view) > 1.01 ? 'none' : 'pan-y';
    opts.onChange(view, scaleOf(view));
  }

  function go(v: View, animate = false): void {
    cancelAnimationFrame(frame);
    const to = clamp(v);
    if (!animate || opts.reducedMotion() || typeof requestAnimationFrame !== 'function') return set(to);
    const from = view;
    const t0 = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / ANIMATE_MS);
      const e = 1 - (1 - t) ** 3;
      // Interpolate the zoom geometrically so the motion feels even across scales.
      const k = from.k * (to.k / from.k) ** e;
      // Keep the screen centre moving in a straight line between the two views.
      const cx = from.x + W / 2 / from.k + (to.x + W / 2 / to.k - from.x - W / 2 / from.k) * e;
      const cy = from.y + H / 2 / from.k + (to.y + H / 2 / to.k - from.y - H / 2 / from.k) * e;
      set({ k, x: cx - W / 2 / k, y: cy - H / 2 / k });
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  }

  const local = (client: { x: number; y: number }) => {
    const r = viewport.getBoundingClientRect();
    const p = { x: client.x - r.left, y: client.y - r.top };
    return opts.unproject()?.(p) ?? p;
  };

  function zoomAt(scale: number, client?: { x: number; y: number }, animate = false): void {
    const at = client ? local(client) : { x: W / 2, y: H / 2 };
    const k = clampK(scale * fitK);
    const px = view.x + at.x / view.k;
    const py = view.y + at.y / view.k;
    go({ k, x: px - at.x / k, y: py - at.y / k }, animate);
  }

  function zoomToRect(rect: Rect, animate = false): void {
    const k = clampK(Math.min(W / rect.width, H / rect.height) * 0.9);
    go({ k, x: rect.x + rect.width / 2 - W / 2 / k, y: rect.y + rect.height / 2 - H / 2 / k }, animate);
  }

  function reveal(rect: Rect): void {
    const vw = W / view.k;
    const vh = H / view.k;
    const x = Math.min(Math.max(view.x, rect.x + rect.width - vw), rect.x);
    const y = Math.min(Math.max(view.y, rect.y + rect.height - vh), rect.y);
    if (x !== view.x || y !== view.y) go({ ...view, x, y });
  }

  function resize(): void {
    const scale = scaleOf(view);
    const cx = view.x + W / 2 / view.k;
    const cy = view.y + H / 2 / view.k;
    W = viewport.clientWidth;
    H = viewport.clientHeight;
    fitK = W && H ? Math.min(W / bounds.width, H / bounds.height) : 1;
    const k = scale * fitK;
    set({ k, x: cx - W / 2 / k, y: cy - H / 2 / k });
  }

  function onDown(e: PointerEvent): void {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    cancelAnimationFrame(frame);
    pointerType = e.pointerType;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      downAt = { x: e.clientX, y: e.clientY };
      dragged = false;
      addEventListener('pointermove', onMove);
      addEventListener('pointerup', onUp);
      addEventListener('pointercancel', onUp);
    }
    startGesture();
  }

  function startGesture(): void {
    const [a, b] = [...pointers.values()];
    if (!a) return void (gesture = null);
    gesture = {
      view,
      mid: b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : a,
      dist: b ? Math.hypot(a.x - b.x, a.y - b.y) : 0,
      scrolled: 0,
    };
    vel = { x: 0, y: 0 };
    last = { ...local(a), t: performance.now() };
  }

  function onMove(e: PointerEvent): void {
    if (!pointers.has(e.pointerId) || !gesture) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (downAt && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > DRAG_PX) dragged = true;
    const [a, b] = [...pointers.values()];
    const g = gesture;
    if (b && a) {
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const k = clampK(g.view.k * (Math.hypot(a.x - b.x, a.y - b.y) / (g.dist || 1)));
      const m0 = local(g.mid);
      const m1 = local(mid);
      // The chart point under the starting midpoint follows the fingers' current midpoint.
      set({ k, x: g.view.x + m0.x / g.view.k - m1.x / k, y: g.view.y + m0.y / g.view.k - m1.y / k });
    } else if (a && scaleOf(view) > 1.01 && dragged) {
      const p = local(a);
      const m0 = local(g.mid);
      const want = { k: g.view.k, x: g.view.x - (p.x - m0.x) / g.view.k, y: g.view.y - (p.y - m0.y) / g.view.k };
      set(want);
      // Scroll chaining: a finger that drags the map past its top or bottom edge scrolls the page
      // by the overshoot, so a zoomed map never traps the page (touch-action is none while zoomed).
      // Not while tilted or turned: chart-down is no longer page-down.
      if (pointerType !== 'mouse' && !opts.unproject()) {
        const over = Math.round((want.y - view.y) * view.k);
        if (over !== g.scrolled) scrollBy(0, over - g.scrolled);
        g.scrolled = over;
      }
      const now = performance.now();
      const dt = Math.max(1, now - last.t);
      vel = { x: 0.8 * ((p.x - last.x) / dt) + 0.2 * vel.x, y: 0.8 * ((p.y - last.y) / dt) + 0.2 * vel.y };
      last = { ...p, t: now };
    }
  }

  /** Keep a flicked pan moving, slowing by `DECAY` each frame. */
  function glide(): void {
    if (performance.now() - last.t > 60 || opts.reducedMotion() || typeof requestAnimationFrame !== 'function') return;
    let vx = vel.x * 16;
    let vy = vel.y * 16; // px per frame at 60 Hz
    const step = () => {
      vx *= DECAY;
      vy *= DECAY;
      if (Math.abs(vx) + Math.abs(vy) < 0.5) return;
      const before = view;
      set({ k: view.k, x: view.x - vx / view.k, y: view.y - vy / view.k });
      if (view.x !== before.x || view.y !== before.y) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  }

  function onUp(e: PointerEvent): void {
    if (!pointers.delete(e.pointerId)) return;
    startGesture(); // a lifted finger turns a pinch back into a pan from where it is now
    if (pointers.size) return;
    removeEventListener('pointermove', onMove);
    removeEventListener('pointerup', onUp);
    removeEventListener('pointercancel', onUp);
    if (dragged && e.type === 'pointerup' && scaleOf(view) > 1.01) glide();
    // Mouse double-clicks arrive as `dblclick`; touch has no reliable one, so detect taps here.
    if (e.type !== 'pointerup' || e.pointerType === 'mouse' || dragged) return;
    const now = performance.now();
    if (lastTap && now - lastTap.t < DOUBLE_TAP_MS && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 30) {
      lastTap = null;
      if (!opts.ignoreDoubleTap(e.target)) zoomAt(scaleOf(view) * 2, { x: e.clientX, y: e.clientY }, true);
    } else lastTap = { t: now, x: e.clientX, y: e.clientY };
  }

  function onDblClick(e: MouseEvent): void {
    // Touch double-taps are handled in onUp; some browsers also synthesise a dblclick for them.
    if (pointerType !== 'mouse') return;
    if (!opts.ignoreDoubleTap(e.target)) zoomAt(scaleOf(view) * 2, { x: e.clientX, y: e.clientY }, true);
  }

  // Plain wheel scrolls the page; ctrl/cmd+wheel and trackpad pinch (which sets ctrlKey) zoom.
  function onWheel(e: WheelEvent): void {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const delta = e.deltaY * (e.deltaMode === 1 ? 16 : 1);
    zoomAt(scaleOf(view) * Math.min(2, Math.max(0.5, Math.exp(-delta * 0.01))), { x: e.clientX, y: e.clientY });
  }

  viewport.addEventListener('pointerdown', onDown);
  viewport.addEventListener('dblclick', onDblClick);
  viewport.addEventListener('wheel', onWheel, { passive: false });
  resize();

  return {
    get view() {
      return view;
    },
    get scale() {
      return scaleOf(view);
    },
    get dragged() {
      return dragged;
    },
    zoomAt,
    zoomToRect,
    reveal,
    reset: (animate = false) => go({ k: fitK, x: bounds.x, y: bounds.y }, animate),
    resize,
    destroy() {
      cancelAnimationFrame(frame);
      viewport.removeEventListener('pointerdown', onDown);
      viewport.removeEventListener('dblclick', onDblClick);
      viewport.removeEventListener('wheel', onWheel);
      removeEventListener('pointermove', onMove);
      removeEventListener('pointerup', onUp);
      removeEventListener('pointercancel', onUp);
    },
  };
}
