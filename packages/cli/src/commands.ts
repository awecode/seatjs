import { readFileSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { sep } from 'node:path';
import * as core from '@seatjs/core';
import type { Chart, ChartError, GridPlan, SeatStatus } from '@seatjs/core';

import { validateChart } from '@seatjs/core';

export { validateChart as validate };

export function readJson(file: string | URL): unknown {
  const text = readFileSync(file, 'utf8');
  try {
    return JSON.parse(text);
  } catch {
    // Not the parser's message: it quotes the file's text, and the file may not be a chart at all.
    throw new Error(`${file}: invalid JSON`);
  }
}

/** For paths an agent (not the user) picks: a .json file inside the working directory, symlinks resolved. */
export function readJsonInCwd(file: string): unknown {
  const real = (() => {
    try {
      return realpathSync(file);
    } catch {
      throw new Error(`${file}: not found`);
    }
  })();
  if (!real.toLowerCase().endsWith('.json') || !real.startsWith(realpathSync(process.cwd()) + sep))
    throw new Error(`${file}: only .json files inside the working directory can be read`);
  return readJson(real);
}

/** Validates first: expandChart assumes a well-formed chart. */
export function stats(input: unknown) {
  const errors = validateChart(input);
  if (errors.length) throw new Error(`${formatIssues(errors)}\ninvalid chart: ${errors.length} error(s)`);
  const chart = input as Chart;
  const sections: Record<string, number> = {};
  const categories: Record<string, number> = {};
  const { seats } = core.expandChart(chart);
  for (const s of seats) {
    const where = s.section ?? s.table ?? (s.kind === 'booth' ? '(booths)' : '(none)');
    sections[where] = (sections[where] ?? 0) + 1;
    const cat = s.category ?? '(none)';
    categories[cat] = (categories[cat] ?? 0) + 1;
  }
  const generalAdmission: Record<string, number> = {};
  for (const o of chart.objects) if (o.type === 'area') generalAdmission[o.label] = o.capacity;
  const gaCapacity = Object.values(generalAdmission).reduce((a, b) => a + b, 0);
  return { seats: seats.length, sections, categories, generalAdmission, total: seats.length + gaCapacity };
}

export const STATUSES = ['available', 'selected', 'heldByMe', 'held', 'booked', 'notForSale', 'hidden'] as const;
export type Status = Record<string, SeatStatus>;

/** Throws on anything that isn't a seat ID -> known status map (it comes from a user file). */
export function checkStatus(status: unknown): Status {
  if (!status || typeof status !== 'object' || Array.isArray(status)) throw new Error('status must be a JSON object of seat ID -> status');
  for (const [id, st] of Object.entries(status))
    if (!(STATUSES as readonly unknown[]).includes(st)) throw new Error(`status["${id}"]: "${st}" is not one of ${STATUSES.join(', ')}`);
  return status as Status;
}

/** SVG string, or PNG bytes when `format` is png. */
export async function render(chart: Chart, opts: { status?: Status; width?: number; font?: string; format: 'svg' | 'png' }): Promise<string | Uint8Array> {
  const svg = core.renderSvg(chart, { status: opts.status });
  if (opts.format === 'svg') return svg;
  const { svgToPng } = await import('./png.js');
  return svgToPng(svg, opts.width, opts.font);
}

export function schema(kind: 'chart' | 'options'): unknown {
  return readJson(createRequire(import.meta.url).resolve(`@seatjs/core/${kind}.schema.json`));
}

export function fromGrid(plan: unknown): Chart {
  const p = plan as GridPlan;
  if (!p || typeof p.rows !== 'number' || typeof p.columns !== 'number' || !Array.isArray(p.seats))
    throw new Error('grid plan needs numeric "rows" and "columns" and a "seats" array of { index: { row, col }, label?, category? }');
  return core.fromGrid(p);
}

// Core's messages already start with the path.
export function formatIssues(issues: ChartError[]): string {
  return issues.map((i) => i.message).join('\n');
}
