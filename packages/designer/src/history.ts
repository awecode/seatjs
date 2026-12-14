/**
 * Undo/redo over immutable snapshots. Edits never mutate a chart, so a snapshot is a reference and
 * unchanged objects are shared between snapshots.
 *
 * A drag calls `set` on its first move (pushing the pre-drag state) and `replace` after that, so the
 * whole gesture is one undo step.
 */
export interface History<T> {
  readonly present: T;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  set(next: T): void;
  replace(next: T): void;
  undo(): void;
  redo(): void;
  reset(next: T): void;
}

// ponytail: fixed cap; snapshots share structure so memory stays small. Make it an option if asked.
const LIMIT = 200;

export function createHistory<T>(initial: T): History<T> {
  let past: T[] = [];
  let future: T[] = [];
  let present = initial;
  return {
    get present() {
      return present;
    },
    get canUndo() {
      return past.length > 0;
    },
    get canRedo() {
      return future.length > 0;
    },
    set(next) {
      if (next === present) return;
      past.push(present);
      if (past.length > LIMIT) past.shift();
      future = [];
      present = next;
    },
    replace(next) {
      present = next;
    },
    undo() {
      const prev = past.pop();
      if (prev === undefined) return;
      future.push(present);
      present = prev;
    },
    redo() {
      const next = future.pop();
      if (next === undefined) return;
      past.push(present);
      present = next;
    },
    reset(next) {
      past = [];
      future = [];
      present = next;
    },
  };
}
