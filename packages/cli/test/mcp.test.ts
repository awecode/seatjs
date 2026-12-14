import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { tools } from '../src/mcp';

const fx = (name: string) => join(import.meta.dirname, 'fixtures', name);
const chart = JSON.parse(readFileSync(fx('chart.json'), 'utf8'));
const textOf = (r: { content: { type: string; text?: string }[] }) => r.content.find((c) => c.type === 'text')!.text!;

describe('mcp tools', () => {
  it('every tool has a description an agent can act on', () => {
    expect(Object.keys(tools).sort()).toEqual(['chart_schema', 'chart_stats', 'from_grid', 'render_chart', 'validate_chart']);
    for (const t of Object.values(tools)) expect(t.description.length).toBeGreaterThan(80);
  });

  it('validate_chart takes a chart or a path', async () => {
    expect(JSON.parse(textOf(await tools.validate_chart.handler({ chart })))).toEqual({ valid: true, errors: [] });
    const bad = JSON.parse(textOf(await tools.validate_chart.handler({ path: fx('invalid.json') })));
    expect(bad.valid).toBe(false);
    expect(bad.errors[0].path).toBe('objects[0].rows[0].count');
    await expect(tools.validate_chart.handler({})).rejects.toThrow(/path/);
  });

  it('path must be a .json file inside the working directory', async () => {
    await expect(tools.validate_chart.handler({ path: '/etc/hosts' })).rejects.toThrow(/only .json files inside the working directory/);
    await expect(tools.chart_stats.handler({ path: fx('../cli.test.ts') })).rejects.toThrow(/only .json/);
    await expect(tools.validate_chart.handler({ path: '../../package.json' })).rejects.toThrow(/inside the working directory/);
    await expect(tools.chart_stats.handler({ path: fx('grid.json') })).rejects.toThrow(/invalid chart/);
  });

  it('render_chart returns a PNG image', async () => {
    const r = await tools.render_chart.handler({ chart, status: { 'North-A-1': 'booked' }, width: 200 });
    const img = r.content.find((c) => c.type === 'image') as { data: string; mimeType: string };
    expect(img.mimeType).toBe('image/png');
    const png = Buffer.from(img.data, 'base64');
    expect(png.subarray(1, 4).toString()).toBe('PNG');
    expect(png.readUInt32BE(16)).toBe(200);
    expect(textOf(r)).toContain('11 seats');
  });

  it('render_chart returns errors for an invalid chart', async () => {
    const r = await tools.render_chart.handler({ path: fx('invalid.json') });
    expect(r).toMatchObject({ isError: true });
    expect(textOf(r)).toContain('objects[0].rows[0].count');
  });

  it('chart_stats, chart_schema, from_grid', async () => {
    expect(JSON.parse(textOf(await tools.chart_stats.handler({ chart }))).total).toBe(61);
    expect(JSON.parse(textOf(await tools.chart_schema.handler({})))).toHaveProperty('$schema');
    const converted = JSON.parse(textOf(await tools.from_grid.handler({ path: fx('grid.json') })));
    expect(JSON.parse(textOf(await tools.validate_chart.handler({ chart: converted }))).valid).toBe(true);
  });
});
