import { esc, expandChart, num, SEAT_SIZE, tableSize, type Chart, type ChartObject, type ExpandedChart, type ExpandedSection, type Seat } from './chart';
import type { SeatStatus } from './seatmap';
import { en, type SeatStrings } from './strings';

/**
 * Chart → SVG markup, as a string, with no DOM. The browser renderer and `renderSvg` (files, the
 * CLI's PNGs) share this one drawing path so they cannot drift. In the browser the markup carries
 * classes and `data-*` hooks that the stylesheet colours; standalone it carries literal colours,
 * because a file has no stylesheet and resvg resolves no `var()`.
 *
 * Everything from the chart is untrusted: strings go through `esc`, numbers through `num`.
 */

/**
 * Okabe–Ito hues plus Tol's wine, distinguishable with common colour blindness, darkened until each
 * reaches 4.5:1 on a white seat (WCAG AA for the seat numbers drawn in it).
 */
export const PALETTE = ['#0072B2', '#B54A00', '#007A5A', '#A3427F', '#8A5A00', '#1F6FA8', '#882255'];
/** The same hues lightened to 4.5:1 on the dark seat fill (`#1e293b`). */
export const PALETTE_DARK = ['#56B4E9', '#FF8C42', '#3DD6A3', '#E59AC6', '#F0B429', '#8FD3FF', '#E06AA0'];

// The stylesheet's light-dark() fallbacks, as literals for standalone output.
const SCHEMES = {
  light: { bg: '#f8fafc', seat: '#fff', taken: '#cbd5e1', takenText: '#64748b', muted: '#64748b', stage: '#e2e8f0', stageText: '#64748b', palette: PALETTE },
  dark: { bg: '#0b1220', seat: '#1e293b', taken: '#334155', takenText: '#94a3b8', muted: '#94a3b8', stage: '#334155', stageText: '#cbd5e1', palette: PALETTE_DARK },
};

export { esc };

export const digits = (s: string, numerals?: 'latn' | 'deva') =>
  numerals === 'deva' ? s.replace(/[0-9]/g, (d) => String.fromCharCode(0x0966 + Number(d))) : s;

/** WCAG relative luminance of a `#rgb` / `#rrggbb` colour; NaN for anything else. */
export function luminance(c: string): number {
  let h = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(c)?.[1];
  if (!h) return NaN;
  if (h.length === 3) h = h.replace(/./g, '$&$&');
  const [r, g, b] = [0, 2, 4].map((i) => {
    const v = parseInt(h!.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

/** Dark text reads better than white on this fill (past the point where the contrasts cross). */
const darkInk = (c: string) => luminance(c) > 0.179;

/**
 * Category key → its own colour, or a palette slot (index) in category order, then first use.
 * The browser keeps slots as slots so CSS can swap the palette per colour scheme.
 */
export function categorySlots(chart: Chart, ex: ExpandedChart): Map<string, string | number> {
  const out = new Map<string, string | number>();
  chart.categories?.forEach((c, i) => out.set(c.key, c.color ?? i % PALETTE.length));
  for (const s of ex.seats) if (s.category !== undefined && !out.has(s.category)) out.set(s.category, out.size % PALETTE.length);
  for (const a of ex.areas) if (a.category !== undefined && !out.has(a.category)) out.set(a.category, out.size % PALETTE.length);
  return out;
}

/** Category key → literal colour for a scheme: the chart's own, else the palette. */
export function categoryColors(chart: Chart, ex: ExpandedChart, scheme: 'light' | 'dark' = 'light'): Map<string, string> {
  const p = SCHEMES[scheme].palette;
  return new Map([...categorySlots(chart, ex)].map(([k, v]) => [k, typeof v === 'number' ? p[v]! : v]));
}

export interface DrawContext {
  chart: Chart;
  ex: ExpandedChart;
  /** From `categorySlots`. */
  slots: Map<string, string | number>;
  strings: SeatStrings;
  numerals?: 'latn' | 'deva';
  /** Literal colours per status (standalone); omitted in the browser, where CSS colours seats. */
  scheme?: (typeof SCHEMES)['light'];
  status?: (id: string) => SeatStatus;
  /** Browser: per-seat status and ARIA attributes, written into the markup so the first paint needs no DOM pass. */
  attrs?: (seat: Seat) => string;
  /** Active floor key; when set, only objects/rows/seats on this floor (or without a floor) are drawn. */
  floor?: string | null;
  /** Explicit seat subset to draw (for viewport culling or LOD). */
  seats?: Seat[];
  /** Host-trusted custom SVG shape markup replacing the default `<rect>` for a seat. */
  seatShape?: (seat: Seat, box: { width: number; height: number; attrs: string }) => string | void;
  /** Custom seat label text (escaped before insertion). */
  seatLabel?: (seat: Seat) => string;
}

const TAKEN: SeatStatus[] = ['held', 'booked', 'notForSale'];
const onFloor = (item: { floor?: string }, floor?: string | null) => floor == null || item.floor === undefined || item.floor === floor;

/** The `<svg>` contents: decoration, row labels, then seats. */
export function drawChart(ctx: DrawContext): string {
  let objects = '';
  for (const o of ctx.chart.objects) if (onFloor(o, ctx.floor)) objects += drawObject(o, ctx);
  let rows = '';
  const fill = ctx.scheme ? ` fill="${ctx.scheme.muted}" font-size="12"` : '';
  for (const row of ctx.ex.rows) {
    if (!onFloor(row, ctx.floor)) continue;
    const meta = ctx.scheme ? '' : ` data-row="${esc(row.label)}"${row.section !== undefined ? ` data-section="${esc(row.section)}"` : ''}`;
    const at = [row.labels !== 'end' && row.labels !== 'none' && row.start, row.labels !== 'start' && row.labels !== 'none' && row.end];
    for (const p of at) if (p) rows += `<text class="seatjs-row"${meta} x="${num(p.x)}" y="${num(p.y)}" text-anchor="middle" dominant-baseline="central"${fill}>${esc(digits(row.label, ctx.numerals))}</text>`;
  }
  const list = ctx.seats ?? (ctx.floor != null ? ctx.ex.seats.filter((s) => onFloor(s, ctx.floor)) : ctx.ex.seats);
  return `<g class="seatjs-objects">${objects}</g><g class="seatjs-rows" aria-hidden="true">${rows}</g><g class="seatjs-seats">${drawSeats(ctx, list)}</g>`;
}

/**
 * Seat markup, in chart order, each section row wrapped in a labelled group. Accepts a subset
 * for viewport culling on large charts.
 */
export function drawSeats(ctx: DrawContext, list: readonly Seat[] = ctx.seats ?? ctx.ex.seats): string {
  let out = '';
  let open: Seat | undefined; // first seat of the open row group
  const s = SEAT_SIZE - 2;
  const k = ctx.scheme;
  for (const seat of list) {
    if (open && (seat.row === undefined || seat.ref.object !== open.ref.object || seat.ref.row !== open.ref.row)) (out += '</g>'), (open = undefined);
    if (!open && seat.row !== undefined) {
      open = seat;
      out += `<g role="group" aria-label="${esc(ctx.strings.row(digits(seat.row, ctx.numerals), seat.section))}">`;
    }
    const w = num(seat.width ?? s);
    const h = num(seat.height ?? s);
    const slot = seat.category !== undefined ? ctx.slots.get(seat.category) : undefined;
    let attrs = '';
    let rect = '';
    let text = '';
    let hit = '';
    if (k) {
      const status = ctx.status?.(seat.id) ?? 'available';
      if (status === 'hidden') continue;
      const c = typeof slot === 'number' ? k.palette[slot]! : slot ?? k.stageText;
      const taken = TAKEN.includes(status);
      const selected = status === 'selected';
      rect = ` fill="${taken ? k.taken : selected ? esc(c) : k.seat}" stroke="${taken ? 'none' : esc(c)}" stroke-width="2"${status === 'heldByMe' ? ' stroke-dasharray="4 3"' : ''}`;
      text = ` fill="${taken ? k.takenText : selected ? (darkInk(c) ? '#0f172a' : '#fff') : esc(c)}" font-size="11"`;
    } else {
      const flags = (['accessible', 'companion', 'restrictedView'] as const).map((f) => (seat[f] ? ` data-${f.toLowerCase()}=""` : '')).join('');
      // A presentation attribute, not `style`: it takes only a colour, so a chart cannot inject CSS.
      const paint = typeof slot === 'number' ? ` data-palette="${slot}"` : slot !== undefined ? ` color="${esc(slot)}"${darkInk(slot) ? ' data-ink="dark"' : ''}` : '';
      attrs = `${seat.category !== undefined ? ` data-category="${esc(seat.category)}"` : ''}${paint}${flags} role="button" tabindex="-1"${ctx.attrs?.(seat) ?? ''}`;
      // The hit target is the seat's whole pitch cell, so a near miss between seats still lands.
      hit = `<path d="M${-w / 2 - 4} ${-h / 2 - 4}h${w + 8}v${h + 8}h${-w - 8}z"/>`;
    }
    const r = num(seat.rotation);
    const shape = ctx.seatShape?.(seat, { width: w, height: h, attrs: rect }) || `<rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="7"${rect}/>`;
    const label = ctx.seatLabel ? ctx.seatLabel(seat) : digits(seat.label, ctx.numerals);
    out +=
      `<g class="seatjs-seat" data-id="${esc(seat.id)}" data-kind="${seat.kind === 'booth' ? 'booth' : 'seat'}"${attrs} transform="translate(${num(seat.x)} ${num(seat.y)}) rotate(${r})">${hit}` +
      `${shape}` +
      `<text transform="rotate(${-r})" text-anchor="middle" dominant-baseline="central"${text}>${esc(label)}</text></g>`;
  }
  return open ? out + '</g>' : out;
}

export interface SectionStat {
  avail: number;
  total: number;
}

/** Zoomed-out stadium overview: one clickable shape per section, coloured by category and availability. */
export function drawSectionOverview(
  sections: readonly ExpandedSection[],
  stats: Map<string, SectionStat>,
  ctx: Pick<DrawContext, 'slots' | 'strings' | 'numerals' | 'scheme'>,
): string {
  let out = '';
  const k = ctx.scheme;
  for (const sec of sections) {
    const st = stats.get(sec.label) ?? { avail: 0, total: sec.seatIds.length };
    const soldOut = st.avail <= 0;
    const op = soldOut ? 0.25 : +(0.25 + 0.65 * (st.total ? st.avail / st.total : 0)).toFixed(2);
    const slot = sec.category !== undefined ? ctx.slots.get(sec.category) : undefined;
    const paint = k ? '' : typeof slot === 'number' ? ` data-palette="${slot}"` : slot !== undefined ? ` color="${esc(slot)}"` : '';
    const fill = k ? ` fill="${soldOut ? k.taken : esc(typeof slot === 'number' ? k.palette[slot]! : slot ?? k.stageText)}"` : '';
    const b = sec.bounds;
    const shape = sec.outline?.length
      ? `<polygon points="${sec.outline.map((p) => `${num(p.x)},${num(p.y)}`).join(' ')}"${fill} fill-opacity="${op}"/>`
      : `<rect x="${num(b.x)}" y="${num(b.y)}" width="${num(b.width)}" height="${num(b.height)}" rx="12"${fill} fill-opacity="${op}"/>`;
    const cx = num(b.x + b.width / 2);
    const cy = b.y + b.height / 2;
    const fs = num(Math.max(14, Math.min(b.width * 0.14, b.height * 0.22, 64)));
    const sfs = num(Math.max(11, fs * 0.62));
    const sub = soldOut ? ctx.strings.soldOut : digits(ctx.strings.availableCount(st.avail), ctx.numerals);
    const title = sec.label || ctx.strings.map;
    out += `<g class="seatjs-section-lod" data-section="${esc(sec.label)}"${paint}${soldOut ? ' data-sold-out=""' : ''} tabindex="0" role="button" aria-label="${esc(`${title}, ${sub}`)}">${shape}<text x="${cx}" y="${num(cy - sfs * 0.45)}" font-size="${fs}" text-anchor="middle" dominant-baseline="central">${esc(title)}</text><text class="seatjs-section-sub" x="${cx}" y="${num(cy + fs * 0.65)}" font-size="${sfs}" text-anchor="middle" dominant-baseline="central">${esc(sub)}</text></g>`;
  }
  return out;
}

/** A stage outline centred on the origin: a flat back and a front edge that bows towards the seats. */
export const stagePath = (w: number, h: number) => `M${-w / 2} ${-h / 2}H${w / 2}V${h / 2 - 10}Q0 ${h / 2 + 6} ${-w / 2} ${h / 2 - 10}Z`;

/** One non-seat object's markup (sections and booths draw nothing here; their seats do). */
export function drawObject(o: ChartObject, ctx: Pick<DrawContext, 'strings' | 'scheme'>): string {
  if (o.type === 'section' || o.type === 'booth') return '';
  const k = ctx.scheme;
  const rot = num(o.rotation);
  const t = `transform="translate(${num(o.x)} ${num(o.y)}) rotate(${rot})"`;
  const ink = k ? ` fill="${k.stageText}" font-size="10"` : '';
  const ground = k ? ` fill="${k.stage}"` : '';
  if (o.type === 'text') {
    const fill = o.color ?? k?.stageText;
    return `<text class="seatjs-text" ${t} text-anchor="middle" dominant-baseline="central" font-size="${num(o.size ?? 14)}"${fill ? ` fill="${esc(fill)}"` : ''}>${esc(o.text)}</text>`;
  }
  if (o.type === 'image') {
    const [w, h] = [num(o.width), num(o.height)];
    return `<image ${t} href="${esc(o.href)}" x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}"${o.opacity !== undefined ? ` opacity="${num(o.opacity)}"` : ''}/>`;
  }
  if (o.type === 'table') {
    const [w, h] = tableSize(o).map(num) as [number, number];
    const shape = (o.shape ?? 'round') === 'round' ? `<circle r="${w / 2}"${ground}/>` : `<rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="6"${ground}/>`;
    return `<g class="seatjs-table" ${t}>${shape}<text text-anchor="middle" dominant-baseline="central" transform="rotate(${-rot})"${ink}>${esc(o.label)}</text></g>`;
  }
  // Shapes and GA areas share geometry; an area is a labelled shape (GA counts come later).
  const w = num(o.width);
  const h = num(o.height);
  const kind = o.shape ?? 'rect';
  const own = o.type === 'shape' ? o : undefined;
  const fill = own?.fill ? ` fill="${esc(own.fill)}"` : ground + (k && o.type === 'area' ? ' fill-opacity=".5"' : '');
  const stroke = own?.stroke ? ` stroke="${esc(own.stroke)}"` : '';
  const body =
    kind === 'ellipse'
      ? `<ellipse rx="${w / 2}" ry="${h / 2}"${fill}${stroke}/>`
      : kind === 'polygon'
        ? `<polygon points="${(o.points ?? []).map((p) => `${num(p.x)},${num(p.y)}`).join(' ')}"${fill}${stroke}/>`
        : kind === 'stage'
          ? `<path d="${stagePath(w, h)}"${fill}${stroke}/>`
          : `<rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="4"${fill}${stroke}/>`;
  const text = o.label ?? (kind === 'stage' ? ctx.strings.stage : '');
  // Tracking suits Latin caps but splits Devanagari conjuncts (म ञ्च), so only ASCII labels get it.
  const spacing = kind === 'stage' && /^[\x20-\x7e]*$/.test(text) ? ' letter-spacing="4"' : '';
  const label = text ? `<text text-anchor="middle" dominant-baseline="central" y="${kind === 'stage' ? h / 2 - 10 : 0}"${ink}${spacing}>${esc(text)}</text>` : '';
  const areaAttrs = o.type === 'area' ? ` data-area="${esc(o.label)}" role="button" tabindex="0"` : '';
  return `<g class="seatjs-${kind === 'stage' ? 'stage' : o.type === 'area' ? 'area' : 'shape'}"${areaAttrs} ${t}>${body}${label}</g>`;
}

export interface RenderSvgOptions {
  /** Seat ID → status, as `setStatus` takes. Unlisted seats are available; hidden ones are left out. */
  status?: { [seatId: string]: SeatStatus };
  strings?: Partial<SeatStrings>;
  numerals?: 'latn' | 'deva';
  /** @default "light" */
  colorScheme?: 'light' | 'dark';
  /** Custom seat shape and label hooks (same as `SeatMapOptions.render`). */
  render?: {
    seatShape?: DrawContext['seatShape'];
    seatLabel?: DrawContext['seatLabel'];
  };
}

/**
 * A standalone SVG document of the chart with literal colours: for files, thumbnails, emails and
 * headless PNG rendering. Pure string building; runs in Node.
 */
export function renderSvg(chart: Chart, opts: RenderSvgOptions = {}): string {
  const ex = expandChart(chart);
  const b = ex.bounds;
  const scheme = SCHEMES[opts.colorScheme === 'dark' ? 'dark' : 'light'];
  const body = drawChart({
    chart,
    ex,
    slots: categorySlots(chart, ex),
    strings: { ...en, ...opts.strings },
    numerals: opts.numerals,
    scheme,
    status: (id) => opts.status?.[id] ?? 'available',
    seatShape: opts.render?.seatShape,
    seatLabel: opts.render?.seatLabel,
  });
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${b.x} ${b.y} ${b.width} ${b.height}" width="${b.width}" height="${b.height}" font-family="system-ui, sans-serif" font-weight="600">` +
    `<rect x="${b.x}" y="${b.y}" width="${b.width}" height="${b.height}" fill="${scheme.bg}"/>${body}</svg>`
  );
}
