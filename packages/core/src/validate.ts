import schema from '../chart.schema.json';
import { expandChart, type Chart } from './chart';

export interface ChartError {
  /** Where, e.g. `objects[2].rows[0].count`. Empty for the chart itself. */
  path: string;
  /** Readable sentence starting with the path. */
  message: string;
}

// The subset of JSON Schema that ts-json-schema-generator emits for our types.
interface Schema {
  $ref?: string;
  anyOf?: Schema[];
  type?: string | string[];
  const?: unknown;
  enum?: unknown[];
  minimum?: number;
  properties?: Record<string, Schema>;
  required?: string[];
  additionalProperties?: boolean | Schema;
  items?: Schema;
  propertyNames?: { pattern: string };
}

// Read inside the function: a top-level property access would count as a side effect and pin the
// whole schema into every bundle that imports anything from the package.
const resolve = (s: Schema): Schema =>
  s.$ref ? resolve((schema as { definitions: Record<string, Schema> }).definitions[s.$ref.slice('#/definitions/'.length)]!) : s;
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const join = (path: string, key: string) => (path ? `${path}.${key}` : key);
const typeOf = (v: unknown) => (Array.isArray(v) ? 'array' : v === null ? 'null' : Number.isInteger(v) ? 'integer' : typeof v);

// ponytail: the schema ships whole, descriptions included (~4 kB gzip for validateChart users);
// strip `description` at build time if that ever matters. The renderer never pulls it in.
/** Structural check against chart.schema.json, so the rules can never drift from the types. */
function walk(v: unknown, raw: Schema, path: string, out: ChartError[]): void {
  const s = resolve(raw);
  const fail = (what: string): void => void out.push({ path, message: `${path || 'chart'} ${what}` });
  if (s.anyOf) {
    const branches = s.anyOf.map(resolve);
    // Objects are a union tagged by `type`: judge the member that tag names, so the errors are
    // that member's rather than "matches none of 7 shapes".
    const tags = branches.map((b) => b.properties?.type?.const).filter((t) => t !== undefined);
    if (tags.length && isObject(v)) {
      const branch = branches.find((b) => b.properties?.type?.const === v.type);
      if (branch) return walk(v, branch, path, out);
      return void out.push({ path: join(path, 'type'), message: `${join(path, 'type')} must be one of ${tags.join(', ')}` });
    }
    if (!branches.some((b) => check(v, b))) fail('has the wrong shape');
    return;
  }
  if (s.type) {
    const want = ([] as string[]).concat(s.type);
    const got = typeOf(v);
    if (!want.includes(got) && !(got === 'integer' && want.includes('number'))) return fail(`must be ${want.join(' or ')}`);
  }
  if (s.const !== undefined && v !== s.const) return fail(`must be ${JSON.stringify(s.const)}`);
  if (s.enum && !s.enum.includes(v)) return fail(`must be one of ${s.enum.join(', ')}`);
  if (typeof v === 'number' && s.minimum !== undefined && v < s.minimum) fail(`must be >= ${s.minimum}`);
  if (Array.isArray(v) && s.items) v.forEach((item, i) => walk(item, s.items!, `${path}[${i}]`, out));
  if (isObject(v)) {
    for (const key of Object.keys(v)) if (s.propertyNames && !new RegExp(s.propertyNames.pattern).test(key)) out.push({ path: join(path, key), message: `${join(path, key)} is not a valid key` });
    for (const key of s.required ?? []) if (v[key] === undefined) out.push({ path: join(path, key), message: `${join(path, key)} is required` });
    for (const [key, value] of Object.entries(v)) {
      if (value === undefined) continue; // JS callers' optional fields; JSON never has these
      const prop = s.properties?.[key];
      if (prop) walk(value, prop, join(path, key), out);
      else if (s.additionalProperties === false) out.push({ path: join(path, key), message: `${join(path, key)} is not allowed` });
      else if (typeof s.additionalProperties === 'object') walk(value, s.additionalProperties, join(path, key), out);
    }
  }
}

function check(v: unknown, s: Schema): boolean {
  const errors: ChartError[] = [];
  walk(v, s, '', errors);
  return errors.length === 0;
}

/**
 * Check a chart: shape (against chart.schema.json), then meaning (category, floor and zone
 * references resolve; seat IDs are unique). Returns every problem found; empty means valid.
 */
export function validateChart(chart: unknown): ChartError[] {
  const errors: ChartError[] = [];
  walk(chart, schema as Schema, '', errors);
  if (errors.length) return errors;

  const c = chart as Chart;
  const known = (list: { key: string }[] | undefined, kind: string) => {
    const keys = new Set<string>();
    list?.forEach((item, i) => {
      if (keys.has(item.key)) errors.push({ path: `${kind}[${i}].key`, message: `${kind}[${i}].key "${item.key}" is used twice` });
      keys.add(item.key);
    });
    // No list declared means anything goes: grid charts name categories by the host's own keys.
    return (value: string | null | undefined, path: string) => {
      if (list && value != null && !keys.has(value)) errors.push({ path, message: `${path} "${value}" is not in ${kind}` });
    };
  };
  const category = known(c.categories, 'categories');
  const floor = known(c.floors, 'floors');
  const zone = known(c.zones, 'zones');

  const owner = new Map<string, number>();
  c.objects.forEach((o, i) => {
    const at = `objects[${i}]`;
    floor(o.floor, `${at}.floor`);
    zone(o.zone, `${at}.zone`);
    if ('category' in o) category(o.category, `${at}.category`);
    if (o.type === 'section') {
      o.rows.forEach((row, r) => {
        category(row.category, `${at}.rows[${r}].category`);
        for (const [pos, over] of Object.entries(row.seats ?? {})) {
          const n = Number(pos);
          const p = `${at}.rows[${r}].seats.${pos}`;
          if (!Number.isInteger(n) || n < 1 || n > row.count) errors.push({ path: p, message: `${p} must be a seat position from 1 to ${row.count}` });
          category(over.category, `${p}.category`);
        }
      });
    }
    // Expanding one object at a time ties each ID back to the object that made it.
    for (const seat of expandChart({ objects: [o] }).seats) {
      const first = owner.get(seat.id);
      if (first !== undefined) errors.push({ path: at, message: `${at} seat ID "${seat.id}" is already used by objects[${first}]` });
      else owner.set(seat.id, i);
    }
  });
  return errors;
}
