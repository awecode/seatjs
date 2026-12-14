import { SeatMap } from '@seatjs/core';
import { makeStadiumChart } from './stadium';

export interface SeatjsBench {
  renderMs: number;
  seatCount: number;
  domSeats: number;
}

declare global {
  interface Window {
    __seatjsBench?: SeatjsBench;
    stadiumMap?: SeatMap;
  }
}

const container = document.getElementById('stadium-map') as HTMLElement;
const statsEl = document.getElementById('bench-stats') as HTMLElement;

const chart = makeStadiumChart();
const t0 = performance.now();
const stadiumMap = new SeatMap(container, {
  chart,
  minimap: true,
  pricing: {
    vip: { price: 5000 },
    club: { price: 3200 },
    lower: { price: 1800 },
    upper: { price: 900 },
  },
  currency: 'NPR',
  locale: 'en-IN',
});
const renderMs = Math.round((performance.now() - t0) * 10) / 10;
const seatCount = stadiumMap.expanded.seats.length;

const bench: SeatjsBench = {
  renderMs,
  seatCount,
  get domSeats() {
    return container.querySelectorAll('.seatjs-seat').length;
  },
};

window.__seatjsBench = bench;
window.stadiumMap = stadiumMap;

const updateStats = () => {
  statsEl.textContent = `${seatCount.toLocaleString()} seats · first render ${renderMs} ms · ${bench.domSeats} DOM seats · ${stadiumMap.selected.length} picked`;
};
updateStats();
stadiumMap.on('zoom', updateStats);
stadiumMap.on('change', updateStats);
