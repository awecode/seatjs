import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { main } from '../src/cli';

const fx = (name: string) => join(import.meta.dirname, 'fixtures', name);
const tmp = mkdtempSync(join(tmpdir(), 'seatjs-cli-'));

async function run(...argv: string[]) {
  let out = '';
  let err = '';
  const code = await main(argv, { write: (s: string) => (out += s) }, { write: (s: string) => (err += s) });
  return { code, out, err };
}

describe('seatjs cli', () => {
  it('help and usage errors', async () => {
    const help = await run('--help');
    expect(help.code).toBe(0);
    for (const cmd of ['validate', 'render', 'stats', 'from-grid', 'schema', 'mcp']) expect(help.out).toContain(cmd);
    expect((await run()).code).toBe(2);
    expect((await run('nope')).code).toBe(2);
    expect((await run('validate')).code).toBe(2);
    expect((await run('render', fx('chart.json'), '-o', 'x.gif')).code).toBe(2);
    expect((await run('--bogus')).code).toBe(2);
  });

  it('validate', async () => {
    expect(await run('validate', fx('chart.json'))).toMatchObject({ code: 0, out: 'valid\n' });
    const bad = await run('validate', fx('invalid.json'));
    expect(bad.code).toBe(1);
    expect(bad.out).toContain('objects[0].rows[0].count');
    const json = await run('validate', fx('invalid.json'), '--json');
    expect(json.code).toBe(1);
    const parsed = JSON.parse(json.out);
    expect(parsed.valid).toBe(false);
    expect(parsed.errors[0].path).toBe('objects[0].rows[0].count');
  });

  it('reports unreadable JSON as a failure, not a crash', async () => {
    const r = await run('validate', fx('../cli.test.ts'));
    expect(r.code).toBe(1);
    expect(r.err).toContain('invalid JSON');
    expect(r.err).not.toContain('import'); // never echoes the file's text
  });

  it('stats validates first instead of crashing', async () => {
    const r = await run('stats', fx('grid.json'));
    expect(r.code).toBe(1);
    expect(r.err).toContain('invalid chart');
  });

  it('render --font', async () => {
    expect((await run('render', fx('chart.json'), '-o', join(tmp, 'f.png'), '--font', fx('missing.ttf'))).code).toBe(1);
  });

  it('stats', async () => {
    const r = await run('stats', fx('chart.json'), '--json');
    expect(r.code).toBe(0);
    expect(JSON.parse(r.out)).toEqual({
      seats: 11,
      sections: { North: 8, South: 3 },
      categories: { vip: 4, std: 7 },
      generalAdmission: { Standing: 50 },
      total: 61,
    });
    const text = await run('stats', fx('chart.json'));
    expect(text.out).toContain('North: 8');
    expect(text.out).toContain('Total (seats + GA): 61');
  });

  it('render svg and png', async () => {
    const svgPath = join(tmp, 'out.svg');
    const r = await run('render', fx('chart.json'), '-o', svgPath, '--status', fx('status.json'));
    expect(r.code).toBe(0);
    const svg = readFileSync(svgPath, 'utf8');
    expect(svg).toMatch(/^<svg[^>]+xmlns="http:\/\/www.w3.org\/2000\/svg"/);
    expect(svg).toContain('STAGE');
    expect(svg).toContain('"South-A-2"');
    expect(svg).not.toContain('"South-A-3"'); // hidden by status.json

    const pngPath = join(tmp, 'out.png');
    expect((await run('render', fx('chart.json'), '-o', pngPath, '--width', '300')).code).toBe(0);
    const png = readFileSync(pngPath);
    expect(png.subarray(1, 4).toString()).toBe('PNG');
    expect(png.readUInt32BE(16)).toBe(300); // IHDR width
  });

  it('render rejects unknown statuses', async () => {
    const r = await run('render', fx('chart.json'), '-o', join(tmp, 'x.svg'), '--status', fx('chart.json'));
    expect(r.code).toBe(1);
    expect(r.err).toContain('is not one of');
  });

  it('render refuses an invalid chart', async () => {
    const r = await run('render', fx('invalid.json'), '-o', join(tmp, 'bad.svg'));
    expect(r.code).toBe(1);
    expect(r.err).toContain('objects[0].rows[0].count');
  });

  it('from-grid', async () => {
    const r = await run('from-grid', fx('grid.json'));
    expect(r.code).toBe(0);
    const chart = JSON.parse(r.out);
    expect((await run('validate', fx('grid.json'))).code).toBe(1); // a plan is not a chart
    const statsOut = (await import('../src/commands')).stats(chart);
    expect(statsOut.seats).toBe(5);
    expect(statsOut.categories).toEqual({ '7': 3, '8': 2 });
    expect((await run('from-grid', fx('chart.json'))).code).toBe(1);
  });

  it('schema', async () => {
    const chart = await run('schema');
    expect(chart.code).toBe(0);
    expect(JSON.parse(chart.out)).toHaveProperty('$schema');
    expect((await run('schema', 'options')).code).toBe(0);
    expect((await run('schema', 'nope')).code).toBe(2);
  });
});
