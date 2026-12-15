import type { JSX } from 'preact';
import { SEAT_SIZE, stagePath, tableSize, type ChartObject, type Point, type Rect } from '@seatjs/core';
import { blockFromRect, expandObject, isHidden, place, rowFromDrag } from './edit';
import type { Tool } from './App';

const SEAT = SEAT_SIZE - 2;

// ---------------------------------------------------------------------------------------------
// Geometry helpers that need the screen, not the chart.

export const rectOf = (a: Point, b: Point): Rect => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y) });

/** Inverse of `place`: a chart point in the object's local frame. */
export function unplace(p: Point, o: ChartObject): Point {
  const a = (-(o.rotation ?? 0) * Math.PI) / 180;
  const dx = p.x - (o.x ?? 0);
  const dy = p.y - (o.y ?? 0);
  return { x: dx * Math.cos(a) - dy * Math.sin(a), y: dx * Math.sin(a) + dy * Math.cos(a) };
}

const transform = (o: ChartObject) => `translate(${o.x ?? 0} ${o.y ?? 0}) rotate(${o.rotation ?? 0})`;
const pointsAttr = (pts: Point[]) => pts.map((p) => `${p.x},${p.y}`).join(' ');

// ---------------------------------------------------------------------------------------------
// Canvas pieces

/** Outline of an area or shape in its local frame. */
function Geometry({ o, class: cls, fill, stroke }: { o: Extract<ChartObject, { type: 'area' | 'shape' }>; class?: string; fill?: string; stroke?: string }) {
  const w = o.width ?? 100;
  const h = o.height ?? 60;
  const props = { class: cls, fill, stroke };
  if (o.shape === 'polygon') return <polygon {...props} points={pointsAttr(o.points ?? [])} />;
  if (o.shape === 'ellipse') return <ellipse {...props} rx={w / 2} ry={h / 2} />;
  if (o.shape === 'stage') return <path {...props} d={stagePath(w, h)} />;
  return <rect {...props} x={-w / 2} y={-h / 2} width={w} height={h} rx={4} />;
}

// ponytail: every seat is a DOM node and the whole chart re-renders on each edit; fine for a few
// thousand seats. Upgrade: memo per object identity, then cull to the viewport like core.
export function ObjectView({ o, i, colors, error, stageText }: { o: ChartObject; i: number; colors: Map<string, string>; error: boolean; stageText: string }) {
  const e = expandObject(o);
  const seatFill = (c?: string) => (c && colors.get(c)) || 'var(--sjd-seat)';
  const cls = `sjd-obj${error ? ' sjd-err' : ''}`;
  let body: JSX.Element | null = null;
  if (o.type === 'section') {
    body = (
      <>
        {o.outline && <polygon class={cls} transform={transform(o)} points={pointsAttr(o.outline)} fill-opacity={0.6} />}
        {!o.outline && error && <rect class="sjd-err" fill="none" {...e.bounds} />}
        {/* Fat invisible strokes along each row make the gaps between seats grabbable. */}
        {e.rows.map((r) => (
          <polyline
            key={r.label}
            points={pointsAttr(r.seats.map((id) => e.byId.get(id)!))}
            fill="none"
            stroke="transparent"
            stroke-width={SEAT_SIZE}
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        ))}
        {e.rows.flatMap((r) =>
          (r.labels === 'both' ? [r.start, r.end] : r.labels === 'start' ? [r.start] : r.labels === 'end' ? [r.end] : []).map((p, k) => (
            <text key={`${r.label}${k}`} class="sjd-label" x={p.x} y={p.y}>
              {r.label}
            </text>
          )),
        )}
      </>
    );
  } else if (o.type === 'table') {
    const round = (o.shape ?? 'round') === 'round';
    const [w, h] = tableSize(o);
    body = (
      <g transform={transform(o)}>
        {round ? <circle class={cls} r={w / 2} /> : <rect class={cls} x={-w / 2} y={-h / 2} width={w} height={h} rx={4} />}
        <text class="sjd-label" transform={`rotate(${-(o.rotation ?? 0)})`}>
          {o.label}
        </text>
      </g>
    );
  } else if (o.type === 'booth') {
    const w = o.width ?? 60;
    const h = o.height ?? 60;
    body = (
      <g transform={transform(o)}>
        <rect class={cls} x={-w / 2} y={-h / 2} width={w} height={h} rx={4} fill={seatFill(o.category)} />
        <text class="sjd-seat-label">{o.label}</text>
      </g>
    );
  } else if (o.type === 'area' || o.type === 'shape') {
    const fill = o.type === 'area' ? seatFill(o.category) : o.fill;
    body = (
      <g transform={transform(o)}>
        <Geometry o={o} class={cls} fill={fill} stroke={o.type === 'shape' ? o.stroke : undefined} />
        {(o.label || o.shape === 'stage') && <text class="sjd-label">{o.label ?? stageText}</text>}
        {o.type === 'area' && (
          <text class="sjd-label" y={14}>
            {o.capacity}
          </text>
        )}
      </g>
    );
  } else if (o.type === 'text') {
    body = (
      <text transform={transform(o)} font-size={o.size ?? 14} fill={o.color ?? 'var(--sjd-text)'} text-anchor="middle" dominant-baseline="central" class={error ? 'sjd-err' : undefined}>
        {o.text}
      </text>
    );
  } else if (o.type === 'image') {
    body = <image transform={transform(o)} href={o.href} x={-o.width / 2} y={-o.height / 2} width={o.width} height={o.height} opacity={o.opacity ?? 1} />;
  }
  return (
    <g data-i={i}>
      {body}
      {o.type !== 'booth' &&
        e.seats.map((s, k) =>
          isHidden(o, s.ref.row, s.ref.position) ? (
            <rect key={k} data-s={k} class="sjd-seat-hidden" transform={`translate(${s.x} ${s.y}) rotate(${s.rotation})`} x={-SEAT / 2} y={-SEAT / 2} width={SEAT} height={SEAT} rx={7} />
          ) : (
            <g key={k} transform={`translate(${s.x} ${s.y}) rotate(${s.rotation})`}>
              <rect data-s={k} class="sjd-seat" x={-SEAT / 2} y={-SEAT / 2} width={SEAT} height={SEAT} rx={7} style={s.category ? `fill:${seatFill(s.category)}` : undefined} />
              <text class="sjd-seat-label" transform={`rotate(${-s.rotation})`}>
                {s.label}
              </text>
            </g>
          ),
        )}
    </g>
  );
}

export function FocalMark({ p, k, selected }: { p: Point; k: number; selected: boolean }) {
  const r = 10 / k;
  return (
    <g class="sjd-focal">
      {selected && <circle class="sjd-focal-sel" cx={p.x} cy={p.y} r={r * 1.5} />}
      <circle cx={p.x} cy={p.y} r={r} style="pointer-events:none" />
      <path d={`M${p.x - r * 1.6} ${p.y}H${p.x + r * 1.6}M${p.x} ${p.y - r * 1.6}V${p.y + r * 1.6}`} style="pointer-events:none" />
      <text x={p.x} y={p.y + r * 2.4} class="sjd-focal-label" font-size={9 / k}>
        FOCAL
      </text>
      <circle cx={p.x} cy={p.y} r={16 / k} fill="transparent" stroke="none" data-focal="1" style="cursor:grab" />
    </g>
  );
}

export function Handles({ o, box, k }: { o: ChartObject; box: Rect; k: number }) {
  const r = 5 / k;
  const top = { x: box.x + box.width / 2, y: box.y - 24 / k };
  const pts = o.type === 'section' ? o.outline : o.type === 'area' || o.type === 'shape' ? o.points : undefined;
  return (
    <g>
      <path class="sjd-selbox" d={`M${top.x} ${box.y}V${top.y}`} />
      <circle class="sjd-handle" data-h="rot" cx={top.x} cy={top.y} r={r} style="cursor:grab" />
      {pts?.map((p, n) => {
        const at = place(p, o);
        return <rect key={n} class="sjd-handle" data-h={n} x={at.x - r} y={at.y - r} width={r * 2} height={r * 2} />;
      })}
    </g>
  );
}

export function DrawPreview({ tool, from, to, colors }: { tool: Tool; from: Point; to: Point; colors: Map<string, string> }) {
  const r = rectOf(from, to);
  const ghost = tool === 'row' ? rowFromDrag(from, to) : tool === 'block' ? blockFromRect(r) : undefined;
  return (
    <g class="sjd-ghost">
      {ghost ? <ObjectView o={ghost} i={-1} colors={colors} error={false} stageText="" /> : <rect class="sjd-lasso" {...r} rx={tool === 'ellipse' ? Math.min(r.width, r.height) / 2 : 4} />}
    </g>
  );
}
