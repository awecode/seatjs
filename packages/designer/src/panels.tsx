import { expandChart, type Chart, type ChartObject, type LabelScheme } from '@seatjs/core';
import { expandObject, fillOutline, isHidden, outlineAround, replaceCategory, resizeRow, rowNames } from './edit';
import { fmt, type Strings } from './strings';
import { Btn, CheckField, NumberField, SelectField, TextField } from './fields';

/** Paint target that hides seats instead of colouring them. */
export const HIDE = '\0hide';

export const round1 = (v: number) => Math.round(v * 10) / 10;

export function CategoriesPanel({
  chart,
  colors,
  t,
  active,
  commit,
  onPick,
}: {
  chart: Chart;
  colors: Map<string, string>;
  t: Strings;
  /** The paint target, or null when not painting. */
  active: string | undefined | null;
  commit: (c: Chart) => void;
  onPick: (key: string | undefined) => void;
}) {
  const cats = chart.categories ?? [];
  const setCat = (k: number, p: Partial<(typeof cats)[number]>) => commit({ ...chart, categories: cats.map((c, j) => (j === k ? { ...c, ...p } : c)) });
  const add = () => {
    let n = cats.length + 1;
    while (cats.some((c) => c.key === `c${n}`)) n++;
    // No colour: the palette slot follows the colour scheme, as on the booking map.
    commit({ ...chart, categories: [...cats, { key: `c${n}`, label: `${t.category} ${n}` }] });
  };
  return (
    <section id="sjd-cats">
      <h2>{t.categories}</h2>
      <ul class="sjd-cats">
        <li class="sjd-cat" data-active={String(active === undefined)}>
          <button type="button" class="sjd-btn" aria-label={`${t.paint}: ${t.none}`} title={`${t.paint}: ${t.none}`} onClick={() => onPick(undefined)}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="12" r="7" style="fill:var(--sjd-seat);stroke:none" />
            </svg>
          </button>
          <span style="grid-column:span 3">{t.none}</span>
        </li>
        <li class="sjd-cat" data-active={String(active === HIDE)}>
          <button type="button" class="sjd-btn" aria-label={`${t.paint}: ${t.hideSeats}`} title={`${t.paint}: ${t.hideSeats}`} onClick={() => onPick(HIDE)}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <rect x="5" y="5" width="14" height="14" rx="4" stroke-dasharray="3 2" />
            </svg>
          </button>
          <span style="grid-column:span 3">{t.hidden}</span>
        </li>
        {cats.map((c, k) => (
          <li key={c.key} class="sjd-cat" data-active={String(active === c.key)}>
            <input type="color" aria-label={`${c.label} ${t.categoryColor}`} value={colors.get(c.key)} onChange={(e) => setCat(k, { color: e.currentTarget.value })} />
            <input type="text" aria-label={t.categoryLabel} value={c.label} onChange={(e) => setCat(k, { label: e.currentTarget.value })} />
            <Btn label={`${t.paint}: ${c.label}`} pressed={active === c.key} onClick={() => onPick(c.key)} d="M4 20c2 0 4-1 4-3s-2-2-2-2l9-9 3 3-9 9" />
            <Btn label={`${t.removeCategory}: ${c.label}`} onClick={() => commit(replaceCategory(chart, c.key, undefined))} d="M6 6l12 12M18 6L6 18" />
            <input
              type="text"
              aria-label={t.categoryKey}
              title={t.categoryKey}
              class="sjd-cat-key"
              value={c.key}
              onChange={(e) => {
                const key = e.currentTarget.value.trim();
                if (key && !cats.some((x) => x.key === key)) commit(replaceCategory(chart, c.key, key));
                else e.currentTarget.value = c.key;
              }}
            />
          </li>
        ))}
      </ul>
      <button type="button" class="sjd-btn sjd-btn-outline sjd-btn-block" onClick={add}>
        + {t.addCategory}
      </button>
    </section>
  );
}

export function ChartProperties({ chart, t, commit, onAddSeating, onCategories }: { chart: Chart; t: Strings; commit: (c: Chart) => void; onAddSeating: () => void; onCategories: () => void }) {
  const seats = expandChart(chart).seats.length;
  return (
    <>
      <TextField label={t.name} value={chart.name ?? ''} set={(name) => commit({ ...chart, name: name || undefined })} />
      <p class="sjd-muted">{fmt(t.seatCount, { n: seats })}</p>
      {chart.focalPoint && (
        <button type="button" class="sjd-btn sjd-btn-danger sjd-btn-block" onClick={() => commit({ ...chart, focalPoint: undefined })}>
          {t.focalRemove}
        </button>
      )}
      {/* First-run coach: concrete steps with quick actions, instead of a bare "nothing selected" line. */}
      <ol class="sjd-coach">
        <li>
          <span>{t.coachStep1}</span>
          <button type="button" class="sjd-btn sjd-btn-outline" onClick={onAddSeating}>{t.coachStep1Do}</button>
        </li>
        <li>
          <span>{t.coachStep2}</span>
          <button type="button" class="sjd-btn sjd-btn-outline" onClick={onCategories}>{t.coachStep2Do}</button>
        </li>
        <li>
          <span>{t.coachStep3}</span>
          <small>{t.coachStep3Hint}</small>
        </li>
      </ol>
    </>
  );
}

function SchemeFields({ label, value, type, set, t }: { label: string; value: LabelScheme | undefined; type: 'numbers' | 'letters'; set: (v: LabelScheme | undefined) => void; t: Strings }) {
  const s = value ?? {};
  // Drop keys set back to their defaults so the JSON stays compact.
  const upd = (p: Partial<LabelScheme>) => {
    const next: LabelScheme = { ...s, ...p };
    for (const k of Object.keys(next) as (keyof LabelScheme)[]) if (next[k] === undefined || next[k] === false || next[k] === '') delete next[k];
    if (next.type === type) delete next.type;
    if (next.start === 1) delete next.start;
    if (next.step === 1) delete next.step;
    set(Object.keys(next).length ? next : undefined);
  };
  return (
    <fieldset class="sjd-fieldset">
      <legend>{label}</legend>
      <SelectField
        label={t.scheme}
        value={s.type ?? type}
        options={[
          ['numbers', t.schemeNumbers],
          ['letters', t.schemeLetters],
        ]}
        set={(v) => upd({ type: v })}
      />
      <NumberField label={t.start} value={s.start ?? 1} min={1} set={(v) => upd({ start: v })} />
      <NumberField label={t.step} value={s.step ?? 1} min={1} set={(v) => upd({ step: v })} />
      <TextField label={t.prefix} value={s.prefix ?? ''} set={(v) => upd({ prefix: v })} />
      <TextField label={t.skip} value={(s.skip ?? []).join(', ')} set={(v) => upd({ skip: v.split(',').map((x) => x.trim()).filter(Boolean) })} />
      <CheckField label={t.reversed} value={!!s.reverse} set={(v) => upd({ reverse: v })} />
    </fieldset>
  );
}

export function Properties({ o, chart, t, set }: { o: ChartObject; chart: Chart; t: Strings; set: (p: Partial<ChartObject>) => void }) {
  const cats: [string, string][] = [['', t.none], ...(chart.categories ?? []).map((c): [string, string] => [c.key, c.label])];
  const category = 'category' in o && <SelectField label={t.category} value={o.category} options={cats} set={(v) => set({ category: v })} />;
  const placed = (
    <>
      <div class="sjd-pair">
        <NumberField label={t.x} value={round1(o.x ?? 0)} set={(v) => set({ x: v ?? 0 })} />
        <NumberField label={t.y} value={round1(o.y ?? 0)} set={(v) => set({ y: v ?? 0 })} />
      </div>
      <NumberField label={t.rotation} value={o.rotation ?? 0} set={(v) => set({ rotation: v || undefined })} />
    </>
  );
  const size = (w: number | undefined, h: number | undefined, wPh?: string) => (
    <div class="sjd-pair">
      <NumberField label={t.width} value={w} min={1} placeholder={wPh} set={(v) => set({ width: v } as Partial<ChartObject>)} />
      <NumberField label={t.height} value={h} min={1} set={(v) => set({ height: v } as Partial<ChartObject>)} />
    </div>
  );

  const seatIds = (obj: Extract<ChartObject, { type: 'section' | 'table' }>) => {
    const s = expandObject(obj).seats.filter((x) => !isHidden(obj, x.ref.row, x.ref.position));
    if (!s.length) return null;
    const first = s[0]!.id;
    const last = s[s.length - 1]!.id;
    return (
      <>
        <p class="sjd-seat-ids">
          {t.seatIds}: <code>{s.length === 1 ? first : `${first} … ${last}`}</code> ({s.length})
        </p>
        <p class="sjd-seat-help">{t.seatIdHelp}</p>
      </>
    );
  };

  if (o.type === 'section') {
    const rows = o.rows;
    const first = rows[0]!.count;
    const diffs = rows.slice(1).map((r, k) => r.count - rows[k]!.count);
    // The per-row step, when the counts grow evenly (a plain block is step 0).
    const step = diffs.every((d) => d === diffs[0]) ? (diffs[0] ?? 0) : undefined;
    const setRows = (n: number) => set({ rows: Array.from({ length: n }, (_, k) => rows[k] ?? { count: Math.max(1, rows[rows.length - 1]!.count + (step ?? 0) * (k - rows.length + 1)) }) });
    const setRow = (r: number, p: Partial<(typeof rows)[number]>) => set({ rows: rows.map((x, k) => (k === r ? { ...x, ...p } : x)) });
    const names = rowNames(o);
    return (
      <>
        <TextField label={t.label} value={o.label ?? ''} set={(v) => set({ label: v || undefined })} />
        {seatIds(o)}
        {category}
        {placed}
        <NumberField label={t.rows} value={rows.length} min={1} set={(v) => v && setRows(v)} />
        {/* Changing the first row shifts every row by the same amount, so mixed counts keep their shape. */}
        <NumberField label={t.seatsFirstRow} value={first} min={1} set={(v) => v && set({ rows: rows.map((r) => resizeRow(r, Math.max(1, r.count + v - first))) })} />
        <NumberField label={t.perRow} value={step} placeholder={t.mixed} set={(d) => d !== undefined && set({ rows: rows.map((r, k) => resizeRow(r, Math.max(1, first + d * k))) })} />
        <NumberField label={t.curve} value={o.curve ?? 0} min={-180} step={5} set={(v) => set({ curve: v || undefined })} />
        <table class="sjd-rows">
          <thead>
            <tr>
              <th>{t.rowLabel}</th>
              <th>{t.seats}</th>
              <th>{t.curve}</th>
              <th>{t.gapsAfter}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, r) => (
              <tr key={r}>
                <td>
                  <input type="text" aria-label={`${t.rowLabel} ${r + 1}`} value={row.label ?? ''} placeholder={names[r]} onChange={(e) => setRow(r, { label: e.currentTarget.value || undefined })} />
                </td>
                <td>
                  <input
                    type="number"
                    min={1}
                    aria-label={`${t.seats}, ${names[r] ?? r + 1}`}
                    value={row.count}
                    onChange={(e) => {
                      const n = Math.max(1, Math.round(Number(e.currentTarget.value)) || 1);
                      set({ rows: rows.map((x, k) => (k === r ? resizeRow(x, n) : x)) });
                    }}
                  />
                </td>
                <td>
                  <input
                    type="number"
                    step={5}
                    aria-label={`${t.curve}, ${names[r] ?? r + 1}`}
                    value={row.curve ?? ''}
                    placeholder={String(o.curve ?? 0)}
                    onChange={(e) => setRow(r, { curve: e.currentTarget.value === '' ? undefined : Number(e.currentTarget.value) })}
                  />
                </td>
                <td>
                  <input
                    type="text"
                    aria-label={`${t.gapsAfter}, ${names[r] ?? r + 1}`}
                    value={(row.gaps ?? []).join(', ')}
                    placeholder="–"
                    onChange={(e) => {
                      const gaps = e.currentTarget.value.split(/[\s,]+/).map(Number).filter((g) => Number.isInteger(g) && g > 0);
                      setRow(r, { gaps: gaps.length ? gaps : undefined });
                    }}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div class="sjd-pair">
          <NumberField label={t.spacing} value={o.seatSpacing ?? 36} min={1} set={(v) => set({ seatSpacing: v === 36 ? undefined : v })} />
          <NumberField label={t.rowSpacing} value={o.rowSpacing ?? 36} min={1} set={(v) => set({ rowSpacing: v === 36 ? undefined : v })} />
        </div>
        <SelectField
          label={t.align}
          value={o.align}
          options={[
            ['', t.alignCentreRows],
            ['start', t.alignStartRows],
          ]}
          set={(v) => set({ align: v })}
        />
        <SelectField
          label={t.rowLabelPosition}
          value={o.rowLabelPosition}
          options={[
            ['', t.both],
            ['start', t.start],
            ['end', t.end],
            ['none', t.none],
          ]}
          set={(v) => set({ rowLabelPosition: v })}
        />
        <SchemeFields label={t.rowLabels} value={o.rowLabels} type="letters" t={t} set={(v) => set({ rowLabels: v })} />
        <SchemeFields label={t.seatLabels} value={o.seatLabels} type="numbers" t={t} set={(v) => set({ seatLabels: v })} />
        <button type="button" class="sjd-btn" onClick={() => set({ outline: o.outline ? undefined : outlineAround(o) })}>
          {o.outline ? t.outlineRemove : t.outlineAdd}
        </button>
        {o.outline && (
          <>
            <button type="button" class="sjd-btn" onClick={() => set(fillOutline(o))}>
              {t.fillOutline}
            </button>
            <p class="sjd-muted">{t.editPoints}</p>
          </>
        )}
      </>
    );
  }
  if (o.type === 'table') {
    return (
      <>
        <TextField label={t.label} value={o.label} set={(v) => set({ label: v })} />
        {seatIds(o)}
        {category}
        {placed}
        <SelectField
          label={t.shape}
          value={o.shape ?? 'round'}
          options={[
            ['round', t.roundTable],
            ['rect', t.rectTable],
          ]}
          set={(v) => set({ shape: v === 'round' ? undefined : v })}
        />
        <NumberField label={t.seats} value={o.seats} min={1} set={(v) => v && set({ seats: v })} />
        {size(o.width, o.shape === 'rect' ? o.height : undefined, t.auto)}
        <CheckField label={t.bookWhole} value={!!o.bookAsWhole} set={(v) => set({ bookAsWhole: v || undefined })} />
        <SchemeFields label={t.seatLabels} value={o.seatLabels} type="numbers" t={t} set={(v) => set({ seatLabels: v })} />
      </>
    );
  }
  if (o.type === 'booth') {
    return (
      <>
        <TextField label={t.label} value={o.label} set={(v) => set({ label: v })} />
        {category}
        {placed}
        {size(o.width ?? 60, o.height ?? 60)}
      </>
    );
  }
  if (o.type === 'area' || o.type === 'shape') {
    const shapes: [string, string][] = [
      ['rect', t.rect],
      ['ellipse', t.ellipse],
      ['polygon', t.polygon],
      ...(o.type === 'shape' ? ([['stage', t.stage]] as [string, string][]) : []),
    ];
    const setShape = (v: string | undefined) => {
      const w = o.width ?? 100;
      const h = o.height ?? 60;
      // Switching to polygon seeds the corners from the current box so there is something to drag.
      if (v === 'polygon')
        set({ shape: 'polygon', points: [{ x: -w / 2, y: -h / 2 }, { x: w / 2, y: -h / 2 }, { x: w / 2, y: h / 2 }, { x: -w / 2, y: h / 2 }] } as Partial<ChartObject>);
      else set({ shape: v === 'rect' ? undefined : v, points: undefined } as Partial<ChartObject>);
    };
    return (
      <>
        {o.type === 'area' ? (
          <>
            <TextField label={t.label} value={o.label} set={(v) => set({ label: v })} />
            <NumberField label={t.capacity} value={o.capacity} min={1} set={(v) => v && set({ capacity: v })} />
            {category}
          </>
        ) : (
          <>
            <TextField label={t.label} value={o.label ?? ''} set={(v) => set({ label: v || undefined })} />
            <label class="sjd-field">
              <span>{t.fill}</span>
              <input type="color" value={o.fill ?? '#ffffff'} onChange={(e) => set({ fill: e.currentTarget.value })} />
            </label>
          </>
        )}
        {placed}
        <SelectField label={t.shape} value={o.points?.length ? 'polygon' : (o.shape ?? 'rect')} options={shapes} set={setShape} />
        {o.points?.length ? <p class="sjd-muted">{t.editPoints}</p> : size(o.width, o.height)}
      </>
    );
  }
  if (o.type === 'text') {
    return (
      <>
        <TextField label={t.text} value={o.text} set={(v) => set({ text: v })} />
        <NumberField label={t.fontSize} value={o.size ?? 14} min={1} set={(v) => set({ size: v === 14 ? undefined : v })} />
        <label class="sjd-field">
          <span>{t.color}</span>
          <input type="color" value={o.color ?? '#1d2330'} onChange={(e) => set({ color: e.currentTarget.value })} />
        </label>
        {placed}
      </>
    );
  }
  return (
    <>
      {placed}
      {size(o.width, o.height)}
      <label class="sjd-field">
        <span>{t.opacity}</span>
        <input type="range" min="0.05" max="1" step="0.05" value={o.opacity ?? 1} onInput={(e) => set({ opacity: Number(e.currentTarget.value) === 1 ? undefined : Number(e.currentTarget.value) })} />
      </label>
    </>
  );
}
