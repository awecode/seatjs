import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import type { Chart } from '@seatjs/core';
import { z } from 'zod';
import { formatIssues, fromGrid, readJsonInCwd, render, schema, stats, STATUSES, validate, type Status } from './commands.js';

const source = {
  chart: z.record(z.string(), z.unknown()).optional().describe('The chart JSON object. Give this or `path`.'),
  path: z.string().optional().describe('Path to a chart .json file on the local disk. Give this or `chart`.'),
};

function load(value: unknown, path: string | undefined, what = 'chart'): unknown {
  if (value !== undefined) return value;
  if (path) return readJsonInCwd(path);
  throw new Error(`pass \`${what}\` (the JSON object) or \`path\` (a .json file)`);
}

const text = (t: string) => ({ content: [{ type: 'text' as const, text: t }] });
const json = (v: unknown) => text(JSON.stringify(v, null, 2));

/** Tool name -> definition. Exported so tests can call the handlers directly. */
export const tools = {
  validate_chart: {
    description:
      'Check a seatjs chart (venue seat map JSON) against the chart format. Returns {"valid": bool, "errors": [{path, message}]} where path pinpoints the field, e.g. "objects[2].rows[0].count". Run this after every edit; fix every error before render_chart. Call chart_schema first if you are writing a chart from scratch.',
    inputSchema: source,
    handler: async (args: { chart?: unknown; path?: string }) => {
      const errors = validate(load(args.chart, args.path));
      return json({ valid: !errors.length, errors });
    },
  },
  render_chart: {
    description:
      'Draw a seatjs chart and return it as a PNG image so you can look at it: check seat layout, curves, gaps, row/seat labels, section placement and category colours against what was intended (e.g. a floor-plan photo), then fix the chart and render again. Invalid charts are not drawn; the validation errors come back instead. Optional `status` colours seats as the booking UI would.',
    inputSchema: {
      ...source,
      status: z
        .record(z.string(), z.enum(STATUSES))
        .optional()
        .describe('Seat ID -> status, e.g. {"A-1": "booked"}. Unlisted seats are available.'),
      width: z.number().int().min(64).max(4096).optional().describe('PNG width in pixels. Default 1200.'),
    },
    handler: async (args: { chart?: unknown; path?: string; status?: Status; width?: number }) => {
      const chart = load(args.chart, args.path);
      const errors = validate(chart);
      if (errors.length) return { ...text(`Not rendered, the chart is invalid:\n${formatIssues(errors)}`), isError: true };
      const png = (await render(chart as Chart, { status: args.status, width: args.width ?? 1200, format: 'png' })) as Uint8Array;
      const s = stats(chart);
      return {
        content: [
          { type: 'image' as const, data: Buffer.from(png).toString('base64'), mimeType: 'image/png' },
          { type: 'text' as const, text: `${s.seats} seats, ${s.total} total capacity. Sections: ${JSON.stringify(s.sections)}` },
        ],
      };
    },
  },
  chart_stats: {
    description:
      'Count a seatjs chart\'s seats: per section (or table), per category, general-admission capacity per area, and the total. Hidden seats are excluded. Use it to confirm a chart matches the venue\'s known capacity.',
    inputSchema: source,
    handler: async (args: { chart?: unknown; path?: string }) => json(stats(load(args.chart, args.path))),
  },
  chart_schema: {
    description:
      'Return the JSON Schema of the seatjs chart format ("chart", default) or of the renderer options ("options"). Read it before writing a chart: it documents every object type (section, row, table, booth, area, shape, text, image), label schemes, gaps, curves and per-seat overrides.',
    inputSchema: { kind: z.enum(['chart', 'options']).optional().describe('Which schema. Default "chart".') },
    handler: async (args: { kind?: 'chart' | 'options' }) => json(schema(args.kind ?? 'chart')),
  },
  from_grid: {
    description:
      'Convert a Thuprai/seatchart grid seat plan ({rows, columns, row_spacers, column_spacers, seats: [{index: {row, col}, label, category}]}) into a seatjs chart, returned as JSON. Spacer i puts a gap before row/column i. Seat IDs become "row-col" from the grid index.',
    inputSchema: {
      plan: z.record(z.string(), z.unknown()).optional().describe('The grid plan JSON object. Give this or `path`.'),
      path: z.string().optional().describe('Path to a grid plan .json file. Give this or `plan`.'),
    },
    handler: async (args: { plan?: unknown; path?: string }) => json(fromGrid(load(args.plan, args.path, 'plan'))),
  },
};

export async function serve(version: string): Promise<void> {
  const server = new McpServer({ name: 'seatjs', version });
  for (const [name, t] of Object.entries(tools))
    server.registerTool(name, { description: t.description, inputSchema: t.inputSchema }, t.handler as never);
  await server.connect(new StdioServerTransport());
}
