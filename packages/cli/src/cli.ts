#!/usr/bin/env node
import { realpathSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import type { Chart } from '@seatjs/core';
import { checkStatus, formatIssues, fromGrid, readJson, render, schema, stats, validate } from './commands.js';

const HELP = `seatjs - validate, render and inspect seatjs seat map charts (https://seatjs.com)

Usage: seatjs <command> [args] [options]

Commands:
  validate <chart.json> [--json]
      Check a chart against the format. Prints one problem per line, each
      starting with its JSON path (e.g. "objects[2].rows[0].count must be >= 1"),
      and exits 1 if there are any. --json prints {"valid": bool, "errors": [{path, message}]}.

  render <chart.json> -o <out.svg|out.png> [--status <status.json>] [--width <px>] [--font <file>]
      Draw the chart. The output format follows the -o extension. Validates first
      and exits 1 with the problems instead of drawing an invalid chart.
      --status  JSON object of seat ID -> status, e.g. {"A-1": "booked", "A-2": "held"}.
                Statuses: available, selected, heldByMe, held, booked, notForSale, hidden.
      --width   PNG width in pixels (height keeps the aspect ratio). Default: chart size.
      --font    TTF/OTF file for PNG labels. Without it, the first system font
                found among Arial, DejaVu Sans and Liberation Sans is used; with
                none of those, the PNG has no text.

  stats <chart.json> [--json]
      Seat counts per section (or table), per category, general-admission
      capacity, and the total. Hidden seats are not counted. Validates first and
      exits 1 with the problems if the chart is invalid.

  from-grid <plan.json>
      Convert a Thuprai/seatchart grid plan ({rows, columns, row_spacers,
      column_spacers, seats: [{index: {row, col}, label, category}]}) to a chart
      and print it as JSON. Redirect to save: seatjs from-grid plan.json > chart.json

  schema [chart|options]
      Print the JSON Schema for the chart format (default) or the renderer
      options. Use it to write a chart from scratch.

  mcp
      Start an MCP server on stdio with the same tools: validate_chart,
      render_chart (returns a PNG image), chart_stats, chart_schema, from_grid.

Options:
  -h, --help     Show this help.
  -v, --version  Print the version.

Exit codes: 0 ok, 1 invalid chart or failed command, 2 bad usage.

Typical agent loop: seatjs schema > schema.json; write chart.json;
seatjs validate chart.json; seatjs render chart.json -o chart.png; look; fix; repeat.
`;

class UsageError extends Error {}

type Out = { write(s: string): unknown };

export async function main(argv: string[], out: Out = process.stdout, err: Out = process.stderr): Promise<number> {
  let args;
  try {
    args = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        json: { type: 'boolean' },
        output: { type: 'string', short: 'o' },
        status: { type: 'string' },
        width: { type: 'string' },
        font: { type: 'string' },
        help: { type: 'boolean', short: 'h' },
        version: { type: 'boolean', short: 'v' },
      },
    });
  } catch (e) {
    err.write(`${(e as Error).message}\nRun "seatjs --help" for usage.\n`);
    return 2;
  }
  const { values: opt, positionals: [cmd, file] } = args;
  const version = () => (readJson(new URL('../package.json', import.meta.url)) as { version: string }).version;
  if (opt.version) {
    out.write(`${version()}\n`);
    return 0;
  }
  if (opt.help || !cmd) {
    out.write(HELP);
    return opt.help ? 0 : 2;
  }
  const json = (v: unknown) => out.write(`${JSON.stringify(v, null, 2)}\n`);
  const need = () => {
    if (!file) throw new UsageError(`seatjs ${cmd}: missing file argument`);
    return readJson(file);
  };

  try {
    switch (cmd) {
      case 'validate': {
        const errors = validate(need());
        if (opt.json) json({ valid: !errors.length, errors });
        else out.write(errors.length ? `${formatIssues(errors)}\n${errors.length} error(s)\n` : 'valid\n');
        return errors.length ? 1 : 0;
      }
      case 'render': {
        if (!opt.output) throw new UsageError('seatjs render: -o <out.svg|out.png> is required');
        const format = opt.output.toLowerCase().endsWith('.png') ? 'png' : opt.output.toLowerCase().endsWith('.svg') ? 'svg' : undefined;
        if (!format) throw new UsageError('seatjs render: -o must end in .svg or .png');
        const width = opt.width === undefined ? undefined : Number(opt.width);
        if (width !== undefined && !(width > 0)) throw new UsageError('seatjs render: --width must be a positive number');
        const chart = need();
        const errors = validate(chart);
        if (errors.length) {
          err.write(`${formatIssues(errors)}\nnot rendered: ${errors.length} error(s)\n`);
          return 1;
        }
        const status = opt.status ? checkStatus(readJson(opt.status)) : undefined;
        writeFileSync(opt.output, await render(chart as Chart, { status, width, font: opt.font, format }));
        out.write(`wrote ${opt.output}\n`);
        return 0;
      }
      case 'stats': {
        const s = stats(need());
        if (opt.json) json(s);
        else {
          const block = (title: string, rec: Record<string, number>) =>
            Object.keys(rec).length ? `${title}:\n${Object.entries(rec).map(([k, n]) => `  ${k}: ${n}`).join('\n')}\n` : '';
          out.write(block('Sections', s.sections) + block('Categories', s.categories) + block('General admission', s.generalAdmission));
          out.write(`Seats: ${s.seats}\nTotal (seats + GA): ${s.total}\n`);
        }
        return 0;
      }
      case 'from-grid':
        json(fromGrid(need()));
        return 0;
      case 'schema': {
        const kind = file ?? 'chart';
        if (kind !== 'chart' && kind !== 'options') throw new UsageError('seatjs schema: expected "chart" or "options"');
        json(schema(kind));
        return 0;
      }
      case 'mcp':
        await (await import('./mcp.js')).serve(version());
        return 0;
      default:
        throw new UsageError(`unknown command "${cmd}"`);
    }
  } catch (e) {
    err.write(`${(e as Error).message}\n${e instanceof UsageError ? 'Run "seatjs --help" for usage.\n' : ''}`);
    return e instanceof UsageError ? 2 : 1;
  }
}

// Run only as the entry point (bin symlinks resolve to this file), not when tests import main().
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // exitCode, not exit(): `mcp` keeps serving until stdin closes.
  main(process.argv.slice(2)).then((code) => (process.exitCode = code));
}
