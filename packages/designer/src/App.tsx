import type { JSX } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { categoryColors, expandChart, validateChart, type Chart, type ChartObject, type Point, type Rect, type Section } from '@seatjs/core';
import {
  addObject,
  alignObjects,
  alignSnap,
  blockFromRect,
  distributeObjects,
  duplicateObjects,
  expandObject,
  explainErrors,
  hideSeats,
  inPolygon,
  moveObjects,
  objectBounds,
  paintSeats,
  relabel,
  removeFloor,
  removeObjects,
  rowFromDrag,
  sectionFromPolygon,
  isHidden,
  snapTo,
  template,
  unionRect,
  updateObject,
  type Align,
  uniqueLabel,
  type SeatRef,
  type Template,
} from './edit';
import type { History } from './history';
import type { Sample } from './index';
import { fmt, type Strings } from './strings';
import { Btn, NumberField, SelectField } from './fields';
import { DrawPreview, FocalMark, Handles, ObjectView, rectOf, unplace } from './canvas';
import { CategoriesPanel, ChartProperties, HIDE, Properties, round1 } from './panels';
import css from './styles.css?inline';

export type Tool =
  | 'select'
  | 'pan'
  | 'row'
  | 'block'
  | 'section'
  | 'roundTable'
  | 'rectTable'
  | 'booth'
  | 'area'
  | 'stage'
  | 'text'
  | 'image'
  | 'rect'
  | 'ellipse'
  | 'focal'
  | 'paint';

const GRID = 12;
const ZOOM_MIN = 0.05;
const ZOOM_MAX = 8;

interface View {
  x: number;
  y: number;
  k: number;
}

type Drag =
  | { kind: 'pan'; client: Point; view: View }
  | { kind: 'move'; from: Point; base: Chart; idx: number[]; moved: boolean; box: Rect; others: Rect[]; gx?: number; gy?: number }
  | { kind: 'rotate'; i: number; base: Chart; start: number; moved: boolean }
  | { kind: 'vertex'; i: number; k: number; base: Chart; moved: boolean }
  | { kind: 'focal'; from: Point; base: Chart; origin: Point; moved: boolean }
  | { kind: 'marquee'; from: Point; to: Point; keep: number[] }
  | { kind: 'draw'; from: Point; to: Point; gx?: number; gy?: number }
  | { kind: 'lasso'; pts: Point[]; seat?: SeatRef };

export interface AppProps {
  hist: History<Chart>;
  colorScheme: 'light' | 'dark' | 'auto';
  /** Bumped by `Designer.setChart` so the app redraws and drops a stale selection. */
  version: number;
  /** Ready-made charts shown as extra tiles in the start-from picker. */
  samples: Sample[];
  strings: Strings;
  onChange: (chart: Chart) => void;
}

export function App({ hist, colorScheme, version, samples, strings: t, onChange }: AppProps) {
  const [, rerender] = useState(0);
  const [tool, setTool] = useState<Tool>('select');
  const [sel, setSel] = useState<number[]>([]);
  const [focalSelected, setFocalSelected] = useState(false);
  const [view, setView] = useState<View>({ x: -400, y: -300, k: 1 });
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [drag, setDrag] = useState<Drag | null>(null);
  const [poly, setPoly] = useState<Point[]>([]);
  const [hover, setHover] = useState<(Point & { gx?: number; gy?: number }) | null>(null);
  const [paintCat, setPaintCat] = useState<string | undefined>(undefined);
  const [snap, setSnap] = useState(true);
  const [space, setSpace] = useState(false);
  const [bg, setBg] = useState<{ href: string; name: string; opacity: number; x: number; y: number; width: number; height: number } | null>(null);
  const [floor, setFloor] = useState<string | undefined>(undefined);
  const [blank, setBlank] = useState(false);
  /** Force the start-from picker open even when the chart has objects (the Templates button). */
  const [pickerOpen, setPickerOpen] = useState(false);
  const [tip, setTip] = useState<{ title: string; key?: string; desc: string; x: number; y: number } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const bgInput = useRef<HTMLInputElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const imageAt = useRef<Point>({ x: 0, y: 0 });

  const chart = hist.present;
  const objects = chart.objects;
  const selected = sel.filter((i) => i < objects.length);
  // Not while dragging: a drag replaces the chart on every pointer move.
  const errors = useMemo(() => validateChart(chart), [drag ? null : chart]);
  const problems = useMemo(() => explainErrors(errors, chart, t), [errors]);
  const errorObjects = new Set(errors.map((e) => Number(/^objects\[(\d+)\]/.exec(e.path)?.[1] ?? -1)));
  const dark = colorScheme === 'dark' || (colorScheme === 'auto' && !!globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches);
  // Core's colours, so the canvas matches the booking map (palette per scheme, first-use order).
  const colors = useMemo(() => categoryColors(chart, expandChart(chart), dark ? 'dark' : 'light'), [drag ? null : chart, dark]);
  const floors = chart.floors ?? [];
  const activeFloor = floors.some((f) => f.key === floor) ? floor : undefined;
  /** Objects on another floor are not drawn and cannot be picked. */
  const shown = (i: number) => !activeFloor || objects[i]!.floor === activeFloor;

  useEffect(() => (setSel([]), setFocalSelected(false)), [version]);
  // Revoke the floor-plan object URL when it changes or the designer unmounts. removeBg and the
  // replace path revoke too, but a host that loads a tracing image then calls destroy() would leak
  // it. Only blob: URLs need revoking; the href is always one, but guard so a double-revoke is a no-op.
  useEffect(() => () => {
    if (bg?.href.startsWith('blob:')) URL.revokeObjectURL(bg.href);
  }, [bg?.href]);

  // --- history ---------------------------------------------------------------------------------
  const commit = (next: Chart) => {
    // A no-op edit (a zero-distance nudge, re-selecting the same category) must not fire the host
    // callback. `hist.set` already ignores it; skip the rerender and onChange too.
    if (next === hist.present) return;
    hist.set(next);
    rerender((n) => n + 1);
    onChange(hist.present);
  };
  const live = (next: Chart, first: boolean) => {
    if (first) hist.set(next);
    else hist.replace(next);
    rerender((n) => n + 1);
  };
  const undo = () => {
    hist.undo();
    rerender((n) => n + 1);
    onChange(hist.present);
  };
  const redo = () => {
    hist.redo();
    rerender((n) => n + 1);
    onChange(hist.present);
  };

  // --- view ------------------------------------------------------------------------------------
  useEffect(() => {
    const svg = svgRef.current!;
    const ro = new ResizeObserver(() => setSize({ w: svg.clientWidth, h: svg.clientHeight }));
    ro.observe(svg);
    // Wheel must be non-passive to stop the page scrolling or zooming.
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = svg.getBoundingClientRect();
      const sx = e.clientX - r.left;
      const sy = e.clientY - r.top;
      const unit = e.deltaMode === 1 ? 16 : 1;
      setView((v) => {
        // Trackpad pinch and ctrl/cmd+wheel zoom at the pointer; a plain wheel or two-finger swipe pans.
        if (!e.ctrlKey && !e.metaKey) return { ...v, x: v.x + (e.deltaX * unit) / v.k, y: v.y + (e.deltaY * unit) / v.k };
        // One event moves at most one zoom-button step: mouse wheels send large deltas per notch.
        const f = Math.min(1.25, Math.max(0.8, Math.exp(-e.deltaY * unit * 0.01)));
        const k = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, v.k * f));
        return { k, x: v.x + sx / v.k - sx / k, y: v.y + sy / v.k - sy / k };
      });
    };
    svg.addEventListener('wheel', wheel, { passive: false });
    return () => {
      ro.disconnect();
      svg.removeEventListener('wheel', wheel);
    };
  }, []);

  const fit = (c: Chart = chart) => {
    const b = unionRect(c.objects.map(objectBounds)) ?? { x: -300, y: -200, width: 600, height: 400 };
    const k = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.min(size.w / (b.width + 80), size.h / (b.height + 80))));
    setView({ k, x: b.x + b.width / 2 - size.w / 2 / k, y: b.y + b.height / 2 - size.h / 2 / k });
  };
  useEffect(() => {
    if (size.w) fit();
  }, [size.w > 0, version]);

  const zoomBy = (f: number) =>
    setView((v) => {
      const k = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, v.k * f));
      return { k, x: v.x + size.w / 2 / v.k - size.w / 2 / k, y: v.y + size.h / 2 / v.k - size.h / 2 / k };
    });

  const toChart = (e: { clientX: number; clientY: number }): Point => {
    const r = svgRef.current!.getBoundingClientRect();
    return { x: view.x + (e.clientX - r.left) / view.k, y: view.y + (e.clientY - r.top) / view.k };
  };
  const snapPt = (p: Point): Point => (snap ? { x: snapTo(p.x, GRID), y: snapTo(p.y, GRID) } : p);
  /** While drawing: the grid, then other objects' edges and centres win where one is close. */
  const drawPt = (p: Point): Point & { gx?: number; gy?: number } => {
    const g = snapPt(p);
    if (!snap) return g;
    const s = alignSnap({ ...p, width: 0, height: 0 }, objects.flatMap((o, i) => (shown(i) ? [objectBounds(o)] : [])), 6 / view.k);
    return { x: s.gx ?? g.x, y: s.gy ?? g.y, gx: s.gx, gy: s.gy };
  };
  const centre = (): Point => ({ x: view.x + size.w / 2 / view.k, y: view.y + size.h / 2 / view.k });

  // --- pointer ---------------------------------------------------------------------------------
  const finishPolygon = (raw: Point[]) => {
    setPoly([]);
    // A double-click lands two clicks on the same spot; drop the repeats.
    const pts = raw.filter((p, k) => !k || Math.hypot(p.x - raw[k - 1]!.x, p.y - raw[k - 1]!.y) > 2);
    if (pts.length < 3) return;
    create(sectionFromPolygon(pts, uniqueLabel(chart, `${t.section} 1`)));
  };

  const create = (o: ChartObject, c: Chart = chart) => {
    commit(addObject(c, relabel(c, activeFloor ? { ...o, floor: activeFloor } : o)));
    setSel([c.objects.length]);
    setFocalSelected(false);
    setTool('select');
  };

  /**
   * Make the active tool's object from a drag (`from` to `to`), or at its default size centred on
   * `from` when `to` is missing or the drag was too small (a click, or Enter).
   */
  const drop = (from: Point, to: Point = from) => {
    const r = rectOf(from, to);
    const big = r.width > 8 || r.height > 8;
    const sized = (w: number, h: number) => (big ? r : { x: from.x - w / 2, y: from.y - h / 2, width: w, height: h });
    const box = (w: number, h: number) => {
      const b = sized(w, h);
      return { x: b.x + b.width / 2, y: b.y + b.height / 2, width: Math.round(b.width), height: Math.round(b.height) };
    };
    switch (tool) {
      case 'row':
        return create(rowFromDrag(big ? from : { x: from.x - 162, y: from.y }, big ? to : { x: from.x + 162, y: from.y }));
      case 'block':
        return create(blockFromRect(sized(324, 108)));
      case 'section': {
        const b = sized(360, 216);
        return finishPolygon([b, { x: b.x + b.width, y: b.y }, { x: b.x + b.width, y: b.y + b.height }, { x: b.x, y: b.y + b.height }]);
      }
      case 'roundTable':
        return create({ type: 'table', label: 'T1', seats: 8, x: from.x, y: from.y });
      case 'rectTable':
        return create({ type: 'table', label: 'T1', shape: 'rect', seats: 6, x: from.x, y: from.y });
      case 'booth':
        return create({ type: 'booth', label: 'B1', ...box(60, 60) });
      case 'area':
        return create({ type: 'area', label: 'GA 1', capacity: 100, ...box(160, 100) });
      case 'stage': {
        const b = box(300, 60);
        // The first stage's front edge is where the audience looks, unless a focal point is already set.
        return create({ type: 'shape', shape: 'stage', ...b }, chart.focalPoint ? chart : { ...chart, focalPoint: { x: b.x, y: b.y + b.height / 2 } });
      }
      case 'rect':
      case 'ellipse':
        return create({ type: 'shape', shape: tool, ...box(160, 100) });
      case 'text':
        return create({ type: 'text', text: t.text, x: from.x, y: from.y });
      case 'image':
        imageAt.current = from;
        return imageInput.current!.click();
      case 'focal':
        commit({ ...chart, focalPoint: from });
        setSel([]);
        setFocalSelected(true);
        return setTool('select');
    }
  };

  const addImage = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const href = String(reader.result);
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, 400 / img.naturalWidth);
        const { x, y } = imageAt.current;
        // ponytail: the image is stored inline as a data URL, which can make the chart JSON large.
        // Upgrade: an `uploadImage(file) => Promise<url>` option so the host stores the file.
        create({ type: 'image', href, x, y, width: Math.round(img.naturalWidth * k), height: Math.round(img.naturalHeight * k) });
      };
      img.src = href;
    };
    reader.readAsDataURL(file);
  };

  const onPointerDown = (e: JSX.TargetedPointerEvent<SVGSVGElement>) => {
    if (e.button === 2) return;
    svgRef.current!.focus({ preventScroll: true });
    const p = toChart(e);
    const target = e.target as Element;
    if (e.button === 1 || tool === 'pan' || space) {
      e.currentTarget.setPointerCapture(e.pointerId);
      return setDrag({ kind: 'pan', client: { x: e.clientX, y: e.clientY }, view });
    }
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const sp = drawPt(p);
    const hit = target.closest('[data-i]');
    const i = hit ? Number(hit.getAttribute('data-i')) : -1;

    switch (tool) {
      case 'select': {
        const handle = target.getAttribute('data-h');
        if (handle === 'rot') return setDrag({ kind: 'rotate', i: selected[0]!, base: chart, start: angleTo(objects[selected[0]!]!, p), moved: false });
        if (handle) return setDrag({ kind: 'vertex', i: selected[0]!, k: Number(handle), base: chart, moved: false });
        if (target.closest('[data-focal]') && chart.focalPoint) {
          setSel([]);
          setFocalSelected(true);
          return setDrag({ kind: 'focal', from: p, base: chart, origin: chart.focalPoint, moved: false });
        }
        setFocalSelected(false);
        if (i < 0) {
          if (!e.shiftKey) setSel([]);
          return setDrag({ kind: 'marquee', from: p, to: p, keep: e.shiftKey ? selected : [] });
        }
        if (e.shiftKey) return setSel(selected.includes(i) ? selected.filter((j) => j !== i) : [...selected, i]);
        const idx = selected.includes(i) ? selected : [i];
        setSel(idx);
        const box = unionRect(idx.map((j) => objectBounds(objects[j]!)))!;
        const others = objects.flatMap((o, j) => (idx.includes(j) || !shown(j) ? [] : [objectBounds(o)]));
        return setDrag({ kind: 'move', from: p, base: chart, idx, moved: false, box, others });
      }
      case 'paint': {
        const s = (target as Element).getAttribute('data-s');
        return setDrag({ kind: 'lasso', pts: [p], seat: s !== null && i >= 0 ? seatRef(i, Number(s)) : undefined });
      }
      case 'section':
        if (poly.length > 2 && Math.hypot(poly[0]!.x - p.x, poly[0]!.y - p.y) < 10 / view.k) return finishPolygon(poly);
        return setPoly([...poly, { x: sp.x, y: sp.y }]);
      case 'roundTable':
      case 'rectTable':
      case 'text':
      case 'image':
      case 'focal':
        return drop({ x: sp.x, y: sp.y });
      default:
        return setDrag({ kind: 'draw', from: { x: sp.x, y: sp.y }, to: { x: sp.x, y: sp.y } });
    }
  };

  const onPointerMove = (e: JSX.TargetedPointerEvent<SVGSVGElement>) => {
    const p = toChart(e);
    if (tool === 'section') setHover(drawPt(p));
    if (!drag) return;
    switch (drag.kind) {
      case 'pan':
        return setView({ ...drag.view, x: drag.view.x - (e.clientX - drag.client.x) / view.k, y: drag.view.y - (e.clientY - drag.client.y) / view.k });
      case 'move': {
        const lead = drag.base.objects[drag.idx[0]!]!;
        let dx = p.x - drag.from.x;
        let dy = p.y - drag.from.y;
        if (snap) {
          // Snap the lead object's origin to the grid and move the rest by the same amount.
          dx = snapTo((lead.x ?? 0) + dx, GRID) - (lead.x ?? 0);
          dy = snapTo((lead.y ?? 0) + dy, GRID) - (lead.y ?? 0);
        }
        // Smart guides win over the grid on an axis where an edge or centre lines up with another object.
        const raw = { x: p.x - drag.from.x, y: p.y - drag.from.y };
        const g = snap ? alignSnap({ ...drag.box, x: drag.box.x + raw.x, y: drag.box.y + raw.y }, drag.others, 6 / view.k) : { dx: 0, dy: 0 };
        if (g.gx !== undefined) dx = raw.x + g.dx;
        if (g.gy !== undefined) dy = raw.y + g.dy;
        if (!drag.moved && !dx && !dy) return;
        live(moveObjects(drag.base, drag.idx, dx, dy), !drag.moved);
        return setDrag({ ...drag, moved: true, gx: g.gx, gy: g.gy });
      }
      case 'rotate': {
        const o = drag.base.objects[drag.i]!;
        let r = (o.rotation ?? 0) + angleTo(o, p) - drag.start;
        r = e.shiftKey || snap ? Math.round(r / 15) * 15 : Math.round(r);
        r = ((r % 360) + 360) % 360;
        live(updateObject(drag.base, drag.i, { rotation: r }), !drag.moved);
        return setDrag({ ...drag, moved: true });
      }
      case 'vertex': {
        const o = drag.base.objects[drag.i]! as Section | Extract<ChartObject, { points?: Point[] }>;
        const local = unplace(snapPt(p), o);
        const key = o.type === 'section' ? 'outline' : 'points';
        const pts = [...((o.type === 'section' ? o.outline : (o as { points?: Point[] }).points) ?? [])];
        pts[drag.k] = { x: Math.round(local.x), y: Math.round(local.y) };
        live(updateObject(drag.base, drag.i, { [key]: pts }), !drag.moved);
        return setDrag({ ...drag, moved: true });
      }
      case 'focal': {
        const next = snapPt({ x: drag.origin.x + p.x - drag.from.x, y: drag.origin.y + p.y - drag.from.y });
        if (!drag.moved && next.x === drag.origin.x && next.y === drag.origin.y) return;
        live({ ...drag.base, focalPoint: { x: round1(next.x), y: round1(next.y) } }, !drag.moved);
        return setDrag({ ...drag, moved: true });
      }
      case 'marquee':
        return setDrag({ ...drag, to: p });
      case 'draw': {
        const { gx, gy, ...to } = drawPt(p);
        return setDrag({ ...drag, to, gx, gy });
      }
      case 'lasso':
        return setDrag({ ...drag, pts: [...drag.pts, p] });
    }
  };

  const onPointerUp = () => {
    const d = drag;
    setDrag(null);
    if (!d) return;
    if ((d.kind === 'move' || d.kind === 'rotate' || d.kind === 'vertex' || d.kind === 'focal') && d.moved) onChange(hist.present);
    if (d.kind === 'marquee') {
      const r = rectOf(d.from, d.to);
      const hits = objects.map((o, i) => (shown(i) && overlaps(objectBounds(o), r) ? i : -1)).filter((i) => i >= 0 && !d.keep.includes(i));
      if (r.width || r.height) setSel([...d.keep, ...hits]);
    }
    if (d.kind === 'lasso') {
      // A click toggles one seat (and is the only way to reach a hidden one); a lasso takes shown seats.
      const click = d.pts.length < 4;
      const refs: SeatRef[] = click ? (d.seat ? [d.seat] : []) : seatsIn(d.pts);
      if (!refs.length) return;
      if (paintCat !== HIDE) commit(paintSeats(chart, refs, paintCat));
      else commit(hideSeats(chart, refs, !(click && hiddenRef(refs[0]!))));
    }
    if (d.kind === 'draw') drop(d.from, d.to);
  };

  const seatRef = (i: number, s: number): SeatRef => {
    const o = objects[i]!;
    if (o.type !== 'section') return [i];
    const { ref } = expandObject(o).seats[s]!;
    return [i, ref.row, ref.position];
  };
  const hiddenRef = ([i, r, p]: SeatRef) => r !== undefined && isHidden(objects[i], r, p!);

  const seatsIn = (pts: Point[]): SeatRef[] => {
    const out: SeatRef[] = [];
    objects.forEach((o, i) => {
      if (!shown(i)) return;
      expandObject(o).seats.forEach((seat, s) => {
        const ref = seatRef(i, s);
        if (inPolygon(seat, pts) && !hiddenRef(ref)) out.push(ref);
      });
      if (o.type === 'area' && inPolygon({ x: o.x ?? 0, y: o.y ?? 0 }, pts)) out.push([i]);
    });
    return out;
  };

  // --- commands --------------------------------------------------------------------------------
  const removeFocal = () => {
    commit({ ...chart, focalPoint: undefined });
    setFocalSelected(false);
  };
  const del = () => {
    if (focalSelected && chart.focalPoint) return removeFocal();
    if (!selected.length) return;
    commit(removeObjects(chart, selected));
    setSel([]);
  };
  const dup = () => {
    if (!selected.length) return;
    const [next, idx] = duplicateObjects(chart, selected);
    commit(next);
    setSel(idx);
  };
  const nudge = (dx: number, dy: number) => selected.length && commit(moveObjects(chart, selected, dx, dy));
  const align = (how: Align) => commit(alignObjects(chart, selected, how));
  const patch = (i: number, p: Partial<ChartObject>) => commit(updateObject(chart, i, p));
  // A tile that replaces the whole chart; confirm first when there is work to lose.
  const replaceWith = (next: Chart) => {
    if (objects.length && !globalThis.confirm?.(t.confirmReplace)) return;
    commit(next);
    fit(next);
    closePicker();
  };
  const closePicker = () => {
    setBlank(true);
    setPickerOpen(false);
  };
  const start = (kind: Template | null) => (kind ? replaceWith(template(kind, t)) : closePicker());
  const startUpload = () => {
    closePicker();
    bgInput.current?.click();
  };

  // A small circle at (x, y): chairs in the table icons; a square for row/block seats.
  const dot = (x: number, y: number) => `M${x - 1.5} ${y}a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0`;
  const sq = (x: number, y: number, s: number) => `M${x} ${y}h${s}v${s}h-${s}z`;
  const groups: [string, [Tool, string, string, string, string][]][] = [
    [
      '',
      [
        ['select', t.select, 'V', t.tipSelect, 'M5 3l12 8-5 1.5L9 18z'],
        ['pan', t.pan, 'H', t.tipPan, 'M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3'],
        ['paint', t.paint, 'P', t.tipPaint, 'M4 20c2 0 4-1 4-3s-2-2-2-2l9-9 3 3-9 9M14 7l3 3'],
      ],
    ],
    [
      t.groupSeats,
      [
        ['row', t.row, 'R', t.tipRow, [3, 10, 17].map((x) => sq(x, 10, 4)).join('')],
        ['block', t.block, 'B', t.tipBlock, [3.5, 10.25, 17].flatMap((y) => [3.5, 10.25, 17].map((x) => sq(x, y, 3.5))).join('')],
        ['section', t.section, 'S', t.tipSection, 'M4 8l8-5 8 5-2 12H6z'],
      ],
    ],
    [
      t.groupTables,
      [
        ['roundTable', t.roundTable, 'T', t.tipRoundTable, `M12 12m-4 0a4 4 0 1 0 8 0a4 4 0 1 0-8 0${[0, 60, 120, 180, 240, 300].map((a) => dot(12 + 8.5 * Math.cos(rad(a)), 12 + 8.5 * Math.sin(rad(a)))).join('')}`],
        ['rectTable', t.rectTable, '', t.tipRectTable, `M5 9h14v6H5z${[7, 12, 17].map((x) => dot(x, 5.5) + dot(x, 18.5)).join('')}`],
        ['booth', t.booth, '', t.tipBooth, 'M4 9l8-5 8 5M6 8v12h12V8M10 20v-6h4v6'],
      ],
    ],
    [t.groupAreas, [['area', t.area, 'A', t.tipArea, 'M3 3h18v18H3zM12 8.5m-2 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0M8 17c0-2.2 1.8-4 4-4s4 1.8 4 4']]],
    [
      t.groupDecor,
      [
        ['stage', t.stage, 'G', t.tipStage, 'M3 6h18v8q-9 6-18 0z'],
        ['rect', t.rect, '', t.tipShape, 'M4 6h16v12H4z'],
        ['ellipse', t.ellipse, '', t.tipShape, 'M12 12m-8 0a8 6 0 1 0 16 0a8 6 0 1 0-16 0'],
        ['text', t.text, 'X', t.tipText, 'M5 5h14M12 5v14'],
        ['image', t.image, '', t.tipImage, 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M16 9m-1.5 0a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0'],
        ['focal', t.focal, '', t.tipFocal, 'M12 12m-6 0a6 6 0 1 0 12 0a6 6 0 1 0-12 0M12 2v4M12 18v4M2 12h4M18 12h4'],
      ],
    ],
  ];
  const tools = groups.flatMap(([, list]) => list);
  const showTip = (el: HTMLElement, title: string, desc: string, key?: string) => {
    const root = rootRef.current?.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const w = root?.width || 800;
    setTip({ title, key, desc, x: Math.max(8, Math.min(w - 228, r.left - (root?.left ?? 0) + r.width / 2 - 110)), y: r.bottom - (root?.top ?? 0) + 6 });
  };
  const tipProps = (title: string, desc: string, key?: string): JSX.HTMLAttributes<HTMLButtonElement> => ({
    onMouseEnter: (e) => showTip(e.currentTarget, title, desc, key),
    onMouseLeave: () => setTip(null),
    onFocus: (e) => showTip(e.currentTarget, title, desc, key),
    onBlur: () => setTip(null),
  });

  // --- keyboard --------------------------------------------------------------------------------
  const onKeyDown = (e: JSX.TargetedKeyboardEvent<HTMLDivElement>) => {
    const el = e.target as HTMLElement;
    if (el.closest('input, select, textarea')) return;
    const mod = e.metaKey || e.ctrlKey;
    const key = e.key.toLowerCase();
    const run = (fn: () => unknown) => {
      e.preventDefault();
      fn();
    };
    if (mod && key === 'z') return run(e.shiftKey ? redo : undo);
    if (mod && key === 'y') return run(redo);
    if (mod && key === 'd') return run(dup);
    if (mod && key === 'a') return run(() => setSel(objects.flatMap((_, i) => (shown(i) ? [i] : []))));
    if (mod) return;
    if (key === ' ' && !el.closest('button')) return run(() => setSpace(true));
    if (key === 'delete' || key === 'backspace') return run(del);
    if (key === 'escape') return run(() => (pickerOpen && objects.length ? setPickerOpen(false) : poly.length ? setPoly([]) : focalSelected ? setFocalSelected(false) : selected.length ? setSel([]) : setTool('select')));
    if (key === 'enter' && poly.length) return run(() => finishPolygon(poly));
    // Keyboard users place the active tool in the middle of the view.
    if (key === 'enter' && !el.closest('button') && !['select', 'pan', 'paint'].includes(tool)) return run(() => drop(snapPt(centre())));
    const step = e.shiftKey ? 10 : 1;
    const arrows: Record<string, [number, number]> = { arrowleft: [-step, 0], arrowright: [step, 0], arrowup: [0, -step], arrowdown: [0, step] };
    if (arrows[key] && selected.length) return run(() => nudge(...arrows[key]!));
    if (key === '=' || key === '+') return run(() => zoomBy(1.25));
    if (key === '-') return run(() => zoomBy(0.8));
    if (key === '0' || (e.shiftKey && key === '!')) return run(fit);
    const tl = tools.find(([, , k]) => k.toLowerCase() === key);
    if (tl && !e.altKey) return run(() => setTool(tl[0]));
  };
  const onKeyUp = (e: JSX.TargetedKeyboardEvent<HTMLDivElement>) => e.key === ' ' && setSpace(false);

  // --- render ----------------------------------------------------------------------------------
  const one = selected.length === 1 ? objects[selected[0]!] : undefined;
  const selBox = unionRect(selected.map((i) => objectBounds(objects[i]!)));
  const focalActive = focalSelected && !!chart.focalPoint;
  const hint =
    tool === 'section'
      ? t.hintSection
      : tool === 'paint'
        ? t.hintPaint
        : tool === 'focal' && chart.focalPoint
          ? t.hintFocalMove
          : ['row', 'block', 'booth', 'area', 'stage', 'rect', 'ellipse'].includes(tool)
            ? t.hintDrag
            : tool === 'select'
              ? focalActive
                ? t.hintFocalSelected
                : t.hintSelect
              : tool === 'pan'
                ? t.hintPan
                : t.hintClick;
  const guide = drag?.kind === 'move' || drag?.kind === 'draw' ? drag : tool === 'section' ? hover : null;
  const templates = useMemo(() => (['theatre', 'grid', 'banquet'] as const).map((k) => [k, template(k, t)] as const), [t]);

  const addFloor = () => {
    let n = floors.length + 1;
    while (floors.some((f) => f.key === `f${n}`)) n++;
    const key = `f${n}`;
    // The first floor takes every object so far; later floors start empty.
    const objs = floors.length ? objects : objects.map((o) => (o.floor ? o : { ...o, floor: key }));
    commit({ ...chart, floors: [...floors, { key, label: `${t.floor} ${n}` }], objects: objs });
    setFloor(key);
    setSel([]);
  };
  const setZone = (i: number, label: string) => {
    const zones = chart.zones ?? [];
    const z = label.trim();
    const hit = zones.find((x) => x.label === z || x.key === z);
    const next = updateObject(chart, i, { zone: z ? (hit?.key ?? z) : undefined });
    commit(z && !hit ? { ...next, zones: [...zones, { key: z, label: z }] } : next);
  };
  const pick = (i: number) => {
    if (!shown(i)) setFloor(undefined);
    setFocalSelected(false);
    setSel([i]);
  };
  // Coach quick action: reveal and focus the Categories panel in the left sidebar.
  const focusCategories = () => {
    const el = rootRef.current?.querySelector('#sjd-cats') as HTMLElement | null;
    el?.scrollIntoView({ block: 'nearest' });
    (el?.querySelector('input, button') as HTMLElement | null)?.focus();
  };
  const removeBg = () => {
    if (!bg) return;
    URL.revokeObjectURL(bg.href);
    setBg(null);
    if (bgInput.current) bgInput.current.value = '';
  };

  return (
    <div ref={rootRef} class="sjd" data-scheme={colorScheme} onKeyDown={onKeyDown} onKeyUp={onKeyUp}>
      <style>{css}</style>
      <div class="sjd-mobile" role="note">
        {t.mobile}
      </div>
      <div class="sjd-toolbar" role="toolbar" aria-label={t.tools}>
        {groups.map(([name, list]) => (
          <div key={name} class="sjd-group" role="group" aria-label={name || t.tools}>
            {name && <span class="sjd-group-label">{name}</span>}
            <div class="sjd-group-btns">
              {list.map(([id, label, key, desc, d]) => (
                <Btn key={id} label={key ? `${label} (${key})` : label} pressed={tool === id} onClick={() => (setTool(id), setPoly([]))} d={d} tip={tipProps(label, desc, key || undefined)} />
              ))}
            </div>
          </div>
        ))}
        <span class="sjd-sep" />
        <Btn label={t.templates} onClick={() => (setPickerOpen(true), setTool('select'), setPoly([]))} d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z" tip={tipProps(t.templates, t.startFrom)} />
        <span class="sjd-sep" />
        <Btn label={`${t.undo} (⌘Z)`} disabled={!hist.canUndo} onClick={undo} d="M9 14L4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3" tip={tipProps(t.undo, t.tipUndo, '⌘Z')} />
        <Btn label={`${t.redo} (⇧⌘Z)`} disabled={!hist.canRedo} onClick={redo} d="M15 14l5-5-5-5M20 9H9a5 5 0 0 0 0 10h3" tip={tipProps(t.redo, t.tipRedo, '⇧⌘Z')} />
        <Btn label={`${t.duplicate} (⌘D)`} disabled={!selected.length} onClick={dup} d="M8 8h12v12H8zM4 16V4h12" tip={tipProps(t.duplicate, t.tipDuplicate, '⌘D')} />
        <Btn label={`${t.delete} (Del)`} disabled={!selected.length && !focalActive} onClick={del} d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" tip={tipProps(t.delete, t.tipDelete, 'Del')} />
        <span class="sjd-spacer" />
        <button type="button" class="sjd-toggle" role="switch" aria-checked={snap} aria-label={t.snap} onClick={() => setSnap(!snap)} {...tipProps(t.snap, t.tipSnap)}>
          <span class="sjd-switch" aria-hidden="true" />
          {t.snapShort}
        </button>
        <span class="sjd-sep" />
        <Btn label={`${t.zoomOut} (-)`} onClick={() => zoomBy(0.8)} d="M5 12h14" tip={tipProps(t.zoomOut, t.tipZoomOut, '-')} />
        <span class="sjd-zoom" aria-live="polite">
          {Math.round(view.k * 100)}%
        </span>
        <Btn label={`${t.zoomIn} (+)`} onClick={() => zoomBy(1.25)} d="M5 12h14M12 5v14" tip={tipProps(t.zoomIn, t.tipZoomIn, '+')} />
        <Btn label={`${t.zoomFit} (0)`} onClick={() => fit()} d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" tip={tipProps(t.zoomFit, t.tipZoomFit, '0')} />
      </div>
      {tip && (
        <div class="sjd-tip" role="tooltip" style={{ left: `${tip.x}px`, top: `${tip.y}px` }}>
          <div class="sjd-tip-head">
            <strong>{tip.title}</strong>
            {tip.key && <kbd>{tip.key}</kbd>}
          </div>
          <p>{tip.desc}</p>
        </div>
      )}

      <aside class="sjd-panel sjd-panel-left">
        <CategoriesPanel chart={chart} colors={colors} t={t} active={tool === 'paint' ? paintCat : null} commit={commit} onPick={(k) => (setPaintCat(k), setTool('paint'))} />
        <section>
          <h2>{t.floors}</h2>
          {floors.length > 0 && (
            <div class="sjd-chips" role="group" aria-label={t.floors}>
              {[{ key: undefined, label: t.allFloors }, ...floors].map((f) => (
                <button key={f.key ?? ''} type="button" class="sjd-chip" aria-pressed={activeFloor === f.key} onClick={() => (setFloor(f.key), setSel([]))}>
                  {f.label}
                </button>
              ))}
            </div>
          )}
          {activeFloor && (
            <div class="sjd-row">
              <input
                type="text"
                aria-label={`${t.floor} ${t.label}`}
                value={floors.find((f) => f.key === activeFloor)!.label}
                onChange={(e) => commit({ ...chart, floors: floors.map((f) => (f.key === activeFloor ? { ...f, label: e.currentTarget.value || f.label } : f)) })}
              />
              <Btn label={t.removeFloor} onClick={() => (commit(removeFloor(chart, activeFloor)), setFloor(undefined))} d="M6 6l12 12M18 6L6 18" />
            </div>
          )}
          <button type="button" class="sjd-btn sjd-btn-outline sjd-btn-block" onClick={addFloor}>
            + {t.addFloor}
          </button>
        </section>
        <section>
          <h2>{t.background}</h2>
          <input
            ref={bgInput}
            type="file"
            accept="image/*"
            aria-label={t.background}
            hidden
            onChange={(e) => {
              const file = e.currentTarget.files?.[0];
              if (!file) return;
              const href = URL.createObjectURL(file);
              const img = new Image();
              img.onload = () =>
                setBg((prev) => {
                  if (prev) URL.revokeObjectURL(prev.href);
                  return { href, name: file.name, opacity: 0.5, x: 0, y: 0, width: img.naturalWidth || 800, height: img.naturalHeight || 600 };
                });
              img.src = href;
            }}
          />
          <button type="button" class="sjd-btn sjd-btn-outline sjd-btn-block" onClick={() => bgInput.current?.click()}>
            {t.backgroundUpload}
          </button>
          {bg && (
            <>
              <p class="sjd-bg-name" title={bg.name}>
                {bg.name}
              </p>
              <label class="sjd-field">
                <span>{t.backgroundOpacity}</span>
                <input type="range" min="0.05" max="1" step="0.05" value={bg.opacity} onInput={(e) => setBg({ ...bg, opacity: Number(e.currentTarget.value) })} />
              </label>
              <label class="sjd-field">
                <span>{t.width}</span>
                <input
                  type="number"
                  min={1}
                  value={Math.round(bg.width)}
                  onChange={(e) => {
                    const w = Math.max(1, Number(e.currentTarget.value) || bg.width);
                    setBg({ ...bg, width: w, height: Math.round((bg.height * w) / bg.width) });
                  }}
                />
              </label>
              <div class="sjd-pair">
                <NumberField label={t.x} value={bg.x} set={(v) => setBg({ ...bg, x: v ?? 0 })} />
                <NumberField label={t.y} value={bg.y} set={(v) => setBg({ ...bg, y: v ?? 0 })} />
              </div>
              <button type="button" class="sjd-btn sjd-btn-danger sjd-btn-block" onClick={removeBg}>
                {t.backgroundRemove}
              </button>
            </>
          )}
        </section>
        <details class="sjd-shortcuts">
          <summary>{t.shortcuts}</summary>
          <dl>
            {(
              [
                ['V / H / P', `${t.select}, ${t.pan}, ${t.paint}`],
                ['R / B / S', `${t.row}, ${t.block}, ${t.section}`],
                ['T / A / G / X', `${t.roundTable}, ${t.area}, ${t.stage}, ${t.text}`],
                ['⌘Z / ⇧⌘Z', `${t.undo} / ${t.redo}`],
                ['⌘D / Del', `${t.duplicate} / ${t.delete}`],
                ['Arrows', t.shortcutNudge],
                ['Space', t.shortcutPan],
                ['+ / - / 0', t.shortcutZoom],
                ['Enter', t.shortcutPlace],
              ] as const
            ).map(([k, desc]) => (
              <div key={k}>
                <dt>
                  <kbd>{k}</kbd>
                </dt>
                <dd>{desc}</dd>
              </div>
            ))}
          </dl>
        </details>
      </aside>

      <div class="sjd-canvas" data-tool={tool} data-panning={String(space || drag?.kind === 'pan')}>
        <svg
          ref={svgRef}
          tabindex={0}
          role="application"
          aria-label={t.canvas}
          viewBox={`${view.x} ${view.y} ${size.w / view.k || 1} ${size.h / view.k || 1}`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onPointerLeave={() => setHover(null)}
          onDblClick={() => tool === 'section' && finishPolygon(poly)}
        >
          <defs>
            <pattern id="sjd-grid" width={GRID * 4} height={GRID * 4} patternUnits="userSpaceOnUse">
              <path d={`M${GRID * 4} 0H0V${GRID * 4}`} fill="none" stroke="var(--sjd-grid)" stroke-width={1 / view.k} />
            </pattern>
          </defs>
          <rect x={view.x} y={view.y} width={size.w / view.k} height={size.h / view.k} fill="url(#sjd-grid)" />
          {bg && <image href={bg.href} x={bg.x} y={bg.y} width={bg.width} height={bg.height} opacity={bg.opacity} style="pointer-events:none" />}
          {objects.map((o, i) => shown(i) && <ObjectView key={i} o={o} i={i} colors={colors} error={errorObjects.has(i)} stageText={t.stage.toUpperCase()} />)}
          {chart.focalPoint && <FocalMark p={chart.focalPoint} k={view.k} selected={focalActive} />}
          {selected.map((i) => {
            const b = objectBounds(objects[i]!);
            return <rect key={i} class="sjd-sel" x={b.x} y={b.y} width={b.width} height={b.height} rx={4 / view.k} />;
          })}
          {one && tool === 'select' && selBox && <Handles o={one} box={selBox} k={view.k} />}
          {guide?.gx !== undefined && <line class="sjd-guide" x1={guide.gx} x2={guide.gx} y1={view.y} y2={view.y + size.h / view.k} />}
          {guide?.gy !== undefined && <line class="sjd-guide" y1={guide.gy} y2={guide.gy} x1={view.x} x2={view.x + size.w / view.k} />}
          {drag?.kind === 'marquee' && <rect class="sjd-lasso" {...rectOf(drag.from, drag.to)} />}
          {drag?.kind === 'lasso' && drag.pts.length > 3 && <polygon class="sjd-lasso" points={drag.pts.map((p) => `${p.x},${p.y}`).join(' ')} />}
          {drag?.kind === 'draw' && <DrawPreview tool={tool} from={drag.from} to={drag.to} colors={colors} />}
          {poly.length > 0 && (
            <polyline class="sjd-lasso" points={[...poly, ...(hover ? [hover] : [])].map((p) => `${p.x},${p.y}`).join(' ')} />
          )}
        </svg>
        {hint && <div class="sjd-hint">{hint}</div>}
        {(pickerOpen || (!objects.length && !blank)) && tool === 'select' && (
          <div class="sjd-empty" role="group" aria-label={t.startFrom}>
            <div class="sjd-empty-head">
              <h2>{t.startFrom}</h2>
              {objects.length > 0 && <Btn label={t.close} onClick={() => setPickerOpen(false)} d="M6 6l12 12M18 6L6 18" />}
            </div>
            <div class="sjd-templates">
              {[...templates, ...samples.map((s) => [s, s.chart] as const)].map(([key, c]) => {
                const b = unionRect(c.objects.map(objectBounds))!;
                const meta = typeof key === 'string' ? { k: key, label: t[key], hint: t[`${key}Hint`] } : { k: `sample-${key.label}`, label: key.label, hint: key.hint };
                return (
                  <button key={meta.k} type="button" class="sjd-template" onClick={() => (typeof key === 'string' ? start(key) : replaceWith(key.chart))}>
                    <svg viewBox={`${b.x - 10} ${b.y - 10} ${b.width + 20} ${b.height + 20}`} aria-hidden="true">
                      {c.objects.map((o, i) => (
                        <ObjectView key={i} o={o} i={i} colors={categoryColors(c, expandChart(c), dark ? 'dark' : 'light')} error={false} stageText="" />
                      ))}
                    </svg>
                    <strong>{meta.label}</strong>
                    {meta.hint && <span>{meta.hint}</span>}
                  </button>
                );
              })}
              <button type="button" class="sjd-template" onClick={startUpload}>
                <svg viewBox="0 0 24 24" aria-hidden="true" class="sjd-blank">
                  <path d="M12 16V7M8 11l4-4 4 4M5 18h14" />
                </svg>
                <strong>{t.startUpload}</strong>
                <span>{t.startUploadHint}</span>
              </button>
              <button type="button" class="sjd-template" onClick={() => start(null)}>
                <svg viewBox="0 0 24 24" aria-hidden="true" class="sjd-blank">
                  <path d="M12 7v10M7 12h10" />
                </svg>
                <strong>{t.blank}</strong>
                <span>{t.blankHint}</span>
              </button>
            </div>
          </div>
        )}
        <input ref={imageInput} type="file" accept="image/*" hidden onChange={(e) => {
          const file = e.currentTarget.files?.[0];
          e.currentTarget.value = '';
          if (file) addImage(file);
        }} />
      </div>

      <aside class="sjd-panel sjd-panel-right" aria-label={t.properties}>
        <section>
          <h2>{t.properties}</h2>
          {selected.length > 0 && (
            <div class="sjd-actions">
              <button type="button" class="sjd-btn sjd-btn-outline" onClick={dup}>
                {t.duplicate}
              </button>
              <button type="button" class="sjd-btn sjd-btn-danger" onClick={del}>
                {t.delete}
              </button>
            </div>
          )}
          {one ? (
            <>
              <Properties o={one} chart={chart} t={t} set={(p) => patch(selected[0]!, p)} />
              {floors.length > 0 && (
                <SelectField
                  label={t.floor}
                  value={one.floor}
                  options={[['', t.none], ...floors.map((f): [string, string] => [f.key, f.label])]}
                  set={(v) => patch(selected[0]!, { floor: v })}
                />
              )}
              <label class="sjd-field">
                <span>{t.zone}</span>
                <input
                  type="text"
                  list="sjd-zones"
                  value={chart.zones?.find((z) => z.key === one.zone)?.label ?? one.zone ?? ''}
                  onChange={(e) => setZone(selected[0]!, e.currentTarget.value)}
                />
                <datalist id="sjd-zones">
                  {chart.zones?.map((z) => <option key={z.key} value={z.label} />)}
                </datalist>
              </label>
            </>
          ) : selected.length > 1 ? (
            <>
              <p class="sjd-muted">{fmt(t.multiSelected, { n: selected.length })}</p>
              <div class="sjd-btns">
                {(
                  [
                    ['left', t.alignLeft, 'M4 3v18M8 7h10v4H8zM8 13h6v4H8z'],
                    ['center', t.alignCenter, 'M12 3v18M6 7h12v4H6zM9 13h6v4H9z'],
                    ['right', t.alignRight, 'M20 3v18M6 7h10v4H6zM10 13h6v4h-6z'],
                    ['top', t.alignTop, 'M3 4h18M7 8h4v10H7zM13 8h4v6h-4z'],
                    ['middle', t.alignMiddle, 'M3 12h18M7 6h4v12H7zM13 9h4v6h-4z'],
                    ['bottom', t.alignBottom, 'M3 20h18M7 6h4v10H7zM13 10h4v6h-4z'],
                  ] as [Align, string, string][]
                ).map(([how, label, d]) => (
                  <Btn key={how} label={label} onClick={() => align(how)} d={d} />
                ))}
                <Btn label={t.distributeH} disabled={selected.length < 3} onClick={() => commit(distributeObjects(chart, selected, 'x'))} d="M4 3v18M20 3v18M10 7h4v10h-4z" />
                <Btn label={t.distributeV} disabled={selected.length < 3} onClick={() => commit(distributeObjects(chart, selected, 'y'))} d="M3 4h18M3 20h18M7 10h10v4H7z" />
              </div>
            </>
          ) : focalActive ? (
            <>
              <p class="sjd-subhead">{t.focal}</p>
              <div class="sjd-pair">
                <NumberField label={t.x} value={round1(chart.focalPoint!.x)} set={(v) => commit({ ...chart, focalPoint: { ...chart.focalPoint!, x: v ?? 0 } })} />
                <NumberField label={t.y} value={round1(chart.focalPoint!.y)} set={(v) => commit({ ...chart, focalPoint: { ...chart.focalPoint!, y: v ?? 0 } })} />
              </div>
              <p class="sjd-muted">{t.focalHint}</p>
              <button type="button" class="sjd-btn sjd-btn-danger sjd-btn-block" onClick={removeFocal}>
                {t.focalRemove}
              </button>
            </>
          ) : (
            <ChartProperties chart={chart} t={t} commit={commit} onAddSeating={() => setTool('section')} onCategories={focusCategories} />
          )}
        </section>
        <section>
          <h2>{t.errors}</h2>
          {problems.length ? (
            <ul class="sjd-errors">
              {problems.map((p, k) => (
                <li key={k}>
                  <button onClick={() => p.i !== undefined && p.i < objects.length && pick(p.i)}>
                    {p.text}
                    {p.hint && <small>{p.hint}</small>}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p class="sjd-muted">{t.noErrors}</p>
          )}
        </section>
      </aside>
    </div>
  );
}

// Screen-space geometry used by the pointer handlers (the canvas pieces have their own in canvas.tsx).
const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const angleTo = (o: ChartObject, p: Point) => (Math.atan2(p.y - (o.y ?? 0), p.x - (o.x ?? 0)) * 180) / Math.PI;
const rad = (deg: number) => (deg * Math.PI) / 180;
