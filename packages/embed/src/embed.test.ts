// @vitest-environment happy-dom
import { SeatMap, type Chart } from '@seatjs/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createIframeBridge,
  SeatJsIframeClient,
  SeatJsMapElement,
  type SeatJsChangeDetail,
  type SeatJsErrorDetail,
  type SeatJsReadyDetail,
  type SeatJsSubmitDetail,
} from './index';

const hallChart: Chart = {
  categories: [
    { key: 'vip', label: 'VIP' },
    { key: 'regular', label: 'Regular' },
  ],
  objects: [
    { type: 'shape', shape: 'stage', label: 'Gothale Stage', y: -60, width: 220, height: 32 },
    {
      type: 'section',
      rows: [
        { count: 3, category: 'vip' },
        { count: 3, category: 'regular' },
      ],
    },
  ],
};

function mountInline(attrs: Record<string, string> = {}, json = JSON.stringify(hallChart)): SeatJsMapElement {
  const wrap = document.createElement('div');
  const attrHtml = Object.entries(attrs)
    .map(([k, v]) => (v === '' ? k : `${k}='${v}'`))
    .join(' ');
  wrap.innerHTML = `<seatjs-map ${attrHtml}><script type="application/json" slot="chart">${json}</script></seatjs-map>`;
  const el = wrap.querySelector('seatjs-map')!;
  document.body.append(el);
  return el;
}

function waitForEvent<T>(target: EventTarget, name: string): Promise<CustomEvent<T>> {
  return new Promise((resolve) => {
    target.addEventListener(name, (e) => resolve(e as CustomEvent<T>), { once: true });
  });
}

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('<seatjs-map> Web Component', () => {
  it('auto-registers seatjs-map and mounts an inline <script slot="chart">', async () => {
    expect(customElements.get('seatjs-map')).toBe(SeatJsMapElement);

    const el = document.createElement('seatjs-map');
    el.setAttribute('controls', 'false');
    el.setAttribute('theme', 'dark');
    el.setAttribute('max-selected', '2');
    el.setAttribute('pricing', JSON.stringify({ vip: { price: 500 }, regular: { price: 300 } }));
    const script = document.createElement('script');
    script.type = 'application/json';
    script.slot = 'chart';
    script.textContent = JSON.stringify(hallChart);
    el.append(script);

    const readyPromise = waitForEvent<SeatJsReadyDetail>(el, 'seatjs:ready');
    document.body.append(el);
    const ready = await readyPromise;

    expect(ready.detail.map).toBe(el.map);
    expect(el.querySelectorAll('.seatjs-seat')).toHaveLength(6);
    expect(el.map!.root.dataset.colorScheme).toBe('dark');

    // Dynamic theme update keeps selection intact without remounting
    const changes: SeatJsChangeDetail[] = [];
    el.addEventListener('seatjs:change', (e) => changes.push((e as CustomEvent<SeatJsChangeDetail>).detail));

    el.select(['A-1', 'A-2', 'A-3']);
    expect(el.selected).toEqual(['A-1', 'A-2']);
    expect(changes).toHaveLength(1);
    expect(changes[0]!.seatIds).toEqual(['A-1', 'A-2']);

    el.setAttribute('theme', 'light');
    expect(el.map!.root.dataset.colorScheme).toBe('light');
    expect(el.selected).toEqual(['A-1', 'A-2']);
  });

  it('loads Nepali locale and Devanagari numerals when locale="ne"', async () => {
    const el = document.createElement('seatjs-map');
    el.setAttribute('controls', 'false');
    el.setAttribute('locale', 'ne');
    el.setAttribute('pricing', JSON.stringify({ vip: { price: 500 } }));
    const script = document.createElement('script');
    script.type = 'application/json';
    script.slot = 'chart';
    script.textContent = JSON.stringify(hallChart);
    el.append(script);

    const readyPromise = waitForEvent<SeatJsReadyDetail>(el, 'seatjs:ready');
    document.body.append(el);
    await readyPromise;

    const seatA1 = el.querySelector<SVGGElement>('[data-id="A-1"]')!;
    expect(seatA1.getAttribute('aria-label')).toContain('सिट A१');
    expect(seatA1.getAttribute('aria-label')).toContain('रु ५००');
  });

  it('redirects to checkout-url on submit unless seatjs:submit is defaultPrevented, and supports POST form checkout', async () => {
    const el = mountInline({
      controls: 'false',
      pricing: JSON.stringify({ vip: { price: 500 } }),
      'checkout-url': 'https://thuprai.com/checkout?event=shilpee-42',
    });
    await waitForEvent<SeatJsReadyDetail>(el, 'seatjs:ready');

    const nav = vi.spyOn(el, 'navigate').mockImplementation(() => {});
    const submits: SeatJsSubmitDetail[] = [];
    el.addEventListener('seatjs:submit', (e) => submits.push((e as CustomEvent<SeatJsSubmitDetail>).detail));

    el.select(['A-1', 'A-2']);
    el.submit();

    expect(submits).toHaveLength(1);
    expect(submits[0]!.seatIds).toEqual(['A-1', 'A-2']);
    expect(submits[0]!.total).toBe(1000);
    expect(nav).toHaveBeenCalledWith('https://thuprai.com/checkout?event=shilpee-42&seats=A-1,A-2');

    // Calling preventDefault() cancels built-in checkout navigation
    nav.mockClear();
    const cancelOnce = (e: Event) => e.preventDefault();
    el.addEventListener('seatjs:submit', cancelOnce, { once: true });
    el.submit();
    expect(nav).not.toHaveBeenCalled();

    // POST checkout submits a hidden form
    el.setAttribute('checkout-method', 'post');
    const formSubmit = vi.spyOn(HTMLFormElement.prototype, 'submit').mockImplementation(() => {});
    let capturedSeats = '';
    let capturedTotal = '';
    formSubmit.mockImplementation(function (this: HTMLFormElement) {
      capturedSeats = (this.elements.namedItem('seats') as HTMLInputElement).value;
      capturedTotal = (this.elements.namedItem('total') as HTMLInputElement).value;
    });
    el.submit();
    expect(formSubmit).toHaveBeenCalledTimes(1);
    expect(capturedSeats).toBe('A-1,A-2');
    expect(capturedTotal).toBe('1000');

    // Rejects unsafe javascript: checkout-url
    el.setAttribute('checkout-url', 'javascript:alert(1)');
    const errPromise = waitForEvent<SeatJsErrorDetail>(el, 'seatjs:error');
    el.submit();
    const errEv = await errPromise;
    expect(errEv.detail.phase).toBe('checkout');
  });

  it('fetches chart-url and status-url, and polls live status updates', async () => {
    vi.useFakeTimers();
    let pollCount = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/chart.json')) {
        return new Response(JSON.stringify(hallChart), { status: 200 });
      }
      if (url.endsWith('/status.json')) {
        pollCount++;
        const payload = pollCount === 1 ? { 'A-3': 'booked' } : { 'A-1': 'booked', 'A-3': 'booked' };
        return new Response(JSON.stringify(payload), { status: 200 });
      }
      return new Response('not found', { status: 404 });
    });

    const el = document.createElement('seatjs-map');
    el.setAttribute('controls', 'false');
    el.setAttribute('chart-url', 'https://sarwanam.org.np/chart.json');
    el.setAttribute('status-url', 'https://sarwanam.org.np/status.json');
    el.setAttribute('poll-interval', '5000');

    const readyPromise = waitForEvent<SeatJsReadyDetail>(el, 'seatjs:ready');
    document.body.append(el);
    await readyPromise;

    expect(el.map!.status('A-3')).toBe('booked');
    el.select('A-1');
    expect(el.selected).toEqual(['A-1']);

    const changePromise = waitForEvent<SeatJsChangeDetail>(el, 'seatjs:change');
    await vi.advanceTimersByTimeAsync(5000);
    const change = await changePromise;

    expect(change.detail.reason).toBe('taken');
    expect(change.detail.seatIds).toEqual([]);
    expect(el.map!.status('A-1')).toBe('booked');
  });

  it('emits seatjs:error when inline chart JSON is invalid', async () => {
    const el = document.createElement('seatjs-map');
    const script = document.createElement('script');
    script.type = 'application/json';
    script.slot = 'chart';
    script.textContent = '{broken json';
    el.append(script);

    const errPromise = waitForEvent<SeatJsErrorDetail>(el, 'seatjs:error');
    document.body.append(el);
    const err = await errPromise;
    expect(err.detail.phase).toBe('chart');
  });
});

describe('iframe postMessage bridge', () => {
  it('syncs events, commands and ResizeObserver height between parent and child while rejecting untrusted origins', async () => {
    const childBus = new EventTarget();
    const parentBus = new EventTarget();

    let roCallback: ResizeObserverCallback | null = null;
    const OriginalRO = globalThis.ResizeObserver;
    globalThis.ResizeObserver = class MockRO {
      constructor(cb: ResizeObserverCallback) {
        roCallback = cb;
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;

    try {
      const container = document.createElement('div');
      document.body.append(container);
      const map = new SeatMap(container, {
        chart: hallChart,
        controls: false,
        pricing: { vip: { price: 600 }, regular: { price: 350 } },
      });

      const iframe = document.createElement('iframe');
      iframe.setAttribute('src', 'https://tickets.thuprai.com/embed/shilpee');

      const parentWinProxy = {
        postMessage: (data: unknown, targetOrigin: string) => {
          expect(targetOrigin).toBe('https://shilpeetheatre.com');
          parentBus.dispatchEvent(
            new MessageEvent('message', {
              data,
              origin: 'https://tickets.thuprai.com',
              source: childWinProxy as unknown as Window,
            }),
          );
        },
      };

      const childWinProxy = {
        postMessage: (data: unknown, targetOrigin: string) => {
          expect(targetOrigin).toBe('https://tickets.thuprai.com');
          childBus.dispatchEvent(
            new MessageEvent('message', {
              data,
              origin: 'https://shilpeetheatre.com',
              source: parentWinProxy as unknown as Window,
            }),
          );
        },
      };

      const client = new SeatJsIframeClient(iframe, {
        listenWindow: parentBus as unknown as Window,
        childWindow: childWinProxy,
      });

      const readyEvents: unknown[] = [];
      const changeEvents: SeatJsChangeDetail[] = [];
      const submitEvents: SeatJsSubmitDetail[] = [];
      const resizeEvents: { width: number; height: number }[] = [];

      client.on('ready', (e) => readyEvents.push(e));
      client.on('change', (e) => changeEvents.push(e));
      client.on('submit', (e) => submitEvents.push(e));
      client.on('resize', (e) => resizeEvents.push(e));

      const bridge = createIframeBridge(map, {
        targetOrigin: 'https://shilpeetheatre.com/',
        listenWindow: childBus as unknown as Window,
        parentWindow: parentWinProxy,
      });

      await map.ready;
      expect(readyEvents).toHaveLength(1);

      // Untrusted origin command sent to child iframe MUST be rejected
      childBus.dispatchEvent(
        new MessageEvent('message', {
          origin: 'https://evil.example',
          data: { type: 'seatjs:select', payload: ['A-1', 'A-2'] },
        }),
      );
      expect(map.selected).toEqual([]);

      // Untrusted origin event sent to parent page MUST be rejected
      parentBus.dispatchEvent(
        new MessageEvent('message', {
          origin: 'https://evil.example',
          data: { type: 'seatjs:resize', payload: { width: 500, height: 9999 } },
        }),
      );
      expect(iframe.style.height).toBe('');

      // Trusted parent -> child commands
      client.select(['A-1', 'B-1']);
      expect(map.selected).toEqual(['A-1', 'B-1']);
      expect(changeEvents).toHaveLength(1);
      expect(changeEvents[0]!.seatIds).toEqual(['A-1', 'B-1']);

      client.deselect('B-1');
      expect(map.selected).toEqual(['A-1']);

      client.highlight('vip');
      expect(map.highlighted).toBe('vip');

      client.setStatus({ 'A-2': 'booked' });
      expect(map.status('A-2')).toBe('booked');

      // Child -> parent submit
      map.emitSubmit();
      expect(submitEvents).toHaveLength(1);
      expect(submitEvents[0]!.seatIds).toEqual(['A-1']);
      expect(submitEvents[0]!.total).toBe(600);

      // ResizeObserver reports new height and auto-resizes parent iframe
      expect(roCallback).not.toBeNull();
      roCallback!(
        [{ contentRect: { width: 720, height: 540 } } as unknown as ResizeObserverEntry],
        {} as ResizeObserver,
      );
      expect(iframe.style.height).toBe('540px');
      expect(resizeEvents[resizeEvents.length - 1]).toEqual({ width: 720, height: 540 });

      client.clear();
      expect(map.selected).toEqual([]);

      bridge.destroy();
      client.destroy();
      map.destroy();
    } finally {
      globalThis.ResizeObserver = OriginalRO;
    }
  });

  it('never accepts commands when targetOrigin is "*" unless allowedOrigins explicitly opts into "*"', () => {
    const childBus = new EventTarget();
    const container = document.createElement('div');
    document.body.append(container);
    const map = new SeatMap(container, { chart: hallChart, controls: false });

    const strictBridge = createIframeBridge(map, {
      targetOrigin: '*',
      listenWindow: childBus as unknown as Window,
      parentWindow: { postMessage: () => {} },
    });

    childBus.dispatchEvent(
      new MessageEvent('message', {
        origin: 'https://anywhere.example',
        data: { type: 'seatjs:select', payload: 'A-1' },
      }),
    );
    expect(map.selected).toEqual([]);
    strictBridge.destroy();

    const explicitWildcardBridge = createIframeBridge(map, {
      targetOrigin: '*',
      allowedOrigins: ['*'],
      listenWindow: childBus as unknown as Window,
      parentWindow: { postMessage: () => {} },
    });

    childBus.dispatchEvent(
      new MessageEvent('message', {
        origin: 'https://anywhere.example',
        data: { type: 'seatjs:select', payload: 'A-1' },
      }),
    );
    expect(map.selected).toEqual(['A-1']);

    explicitWildcardBridge.destroy();
    map.destroy();
  });
});
