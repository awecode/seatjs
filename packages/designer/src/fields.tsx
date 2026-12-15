import type { JSX } from 'preact';

// Small presentational form controls, shared by the toolbar and the property panels.

export function Btn({
  label,
  d,
  onClick,
  pressed,
  disabled,
  tip,
}: {
  label: string;
  d: string;
  onClick: () => void;
  pressed?: boolean;
  disabled?: boolean;
  tip?: JSX.HTMLAttributes<HTMLButtonElement>;
}) {
  return (
    <button type="button" class="sjd-btn" title={tip ? undefined : label} aria-label={label} aria-pressed={pressed} disabled={disabled} onClick={onClick} {...tip}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={d} />
      </svg>
    </button>
  );
}

export function NumberField({ label, value, set, min, step, placeholder }: { label: string; value: number | undefined; set: (v: number | undefined) => void; min?: number; step?: number; placeholder?: string }) {
  return (
    <label class="sjd-field">
      <span>{label}</span>
      <input
        type="number"
        value={value ?? ''}
        min={min}
        step={step ?? 1}
        placeholder={placeholder}
        onChange={(e) => {
          const raw = e.currentTarget.value;
          const v = raw === '' ? undefined : Number(raw);
          set(v === undefined || Number.isNaN(v) ? undefined : min !== undefined ? Math.max(min, v) : v);
        }}
      />
    </label>
  );
}

export function TextField({ label, value, set }: { label: string; value: string; set: (v: string) => void }) {
  return (
    <label class="sjd-field">
      <span>{label}</span>
      <input type="text" value={value} onChange={(e) => set(e.currentTarget.value)} />
    </label>
  );
}

export function SelectField<T extends string>({ label, value, options, set }: { label: string; value: T | undefined; options: [T | '', string][]; set: (v: T | undefined) => void }) {
  return (
    <label class="sjd-field">
      <span>{label}</span>
      <select value={value ?? ''} onChange={(e) => set((e.currentTarget.value || undefined) as T | undefined)}>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
}

export function CheckField({ label, value, set }: { label: string; value: boolean; set: (v: boolean) => void }) {
  return (
    <label class="sjd-field">
      <span>{label}</span>
      <input type="checkbox" checked={value} onChange={(e) => set(e.currentTarget.checked)} />
    </label>
  );
}
