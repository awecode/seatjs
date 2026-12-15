import { h, render } from 'preact';
import { expandChart, type Chart } from '@seatjs/core';
import { App } from './App';
import { createHistory, type History } from './history';
import { strings as en, type Strings } from './strings';

export type { Strings } from './strings';

/** A ready-made chart offered as a tile in the start-from picker. */
export interface Sample {
  label: string;
  hint?: string;
  chart: Chart;
}

export interface DesignerOptions {
  /** Chart to edit. Defaults to an empty chart, which opens the start-from picker. */
  chart?: Chart;
  /** Extra charts offered as tiles in the start-from picker (e.g. a finished example to explore). */
  samples?: Sample[];
  /** Called with the new chart after every finished edit, undo and redo. */
  onChange?: (chart: Chart, meta: { removedIds: string[] }) => void;
  /** Any subset of the UI text. */
  strings?: Partial<Strings>;
  /** @default "auto" (follows the OS) */
  colorScheme?: 'light' | 'dark' | 'auto';
}

const clone = (c: Chart): Chart => structuredClone(c);
const seatIds = (c: Chart) => new Set(expandChart(c).byId.keys());

/** Embeddable venue designer. Reads and writes the `@seatjs/core` chart JSON. */
export class Designer {
  #el: HTMLElement;
  #opts: DesignerOptions;
  #hist: History<Chart>;
  #baseIds: Set<string>;
  #version = 0;

  constructor(el: HTMLElement, opts: DesignerOptions = {}) {
    this.#el = el;
    this.#opts = opts;
    const initial = clone(opts.chart ?? { version: 1, objects: [] });
    this.#hist = createHistory(initial);
    this.#baseIds = seatIds(initial);
    this.#render();
  }

  /** A copy of the current chart. */
  getChart(): Chart {
    return clone(this.#hist.present);
  }

  /** Replace the chart and clear undo history. */
  setChart(chart: Chart): void {
    const next = clone(chart);
    this.#hist.reset(next);
    this.#baseIds = seatIds(next);
    this.#version++;
    this.#render();
  }

  /** Switch the colour scheme; the chart, selection and undo history are kept. */
  setColorScheme(scheme: 'light' | 'dark' | 'auto'): void {
    this.#opts = { ...this.#opts, colorScheme: scheme };
    this.#render();
  }

  destroy(): void {
    render(null, this.#el);
  }

  #render(): void {
    render(
      h(App, {
        hist: this.#hist,
        version: this.#version,
        samples: this.#opts.samples ?? [],
        colorScheme: this.#opts.colorScheme ?? 'auto',
        strings: { ...en, ...this.#opts.strings },
        onChange: (chart: Chart) => {
          if (!this.#opts.onChange) return;
          const now = expandChart(chart).byId;
          this.#opts.onChange(clone(chart), { removedIds: [...this.#baseIds].filter((id) => !now.has(id)) });
        },
      }),
      this.#el,
    );
  }
}
