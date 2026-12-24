import { putBackList } from "@/lib/utils/put-back-list";

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
/** JSON.stringify's replacer: every record with its keys in one order. */
const keysInOrder = (_key: string, v: unknown) =>
  isRecord(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v;
/**
 * The same document, whatever order its keys are in: one that comes back from
 * the owner's account lists them in another order than the page wrote.
 */
export const sameDoc = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b) ||
  JSON.stringify(a, keysInOrder) === JSON.stringify(b, keysInOrder);

/** What tells a record in a list apart: its id, else its name. */
const nameOf = (item: Record<string, unknown>) =>
  [item.id, item.name].find((x): x is string => typeof x === "string");
const keyOf = (item: unknown) => (isRecord(item) && nameOf(item)) || JSON.stringify(item);
/** Records with nothing to tell them apart: only their places do. */
const byPlace = (list: readonly unknown[]) => {
  const names = list.filter((x) => typeof x === "object" && x !== null);
  return (
    names.some((x) => !isRecord(x) || !nameOf(x)) || new Set(names.map(keyOf)).size < names.length
  );
};

/**
 * A whole document with one change taken back, for the Undo of a "Clear all"
 * or a "Reset". `was` is the document before the change, `saved` what the
 * change left, `now` what it is when Undo is pressed. A field nobody touched
 * since reads as before; a list gets its old items back and keeps the ones
 * added since; a map (scores by person) likewise, key by key. A text or a
 * number written since stays. Writing `was` back whole would throw away
 * whatever was added in the seconds between.
 *
 *   onReset: () => { was = read(); write(empty()); saved = read(); },
 *   onUndo: () => write(putBackDoc(read(), was, saved)),
 */
export function putBackDoc<T>(now: T, was: T, saved: T): T {
  if (sameDoc(now, saved)) return was;
  if (sameDoc(was, saved)) return now;
  if (Array.isArray(now) && Array.isArray(was) && (saved === undefined || Array.isArray(saved))) {
    const left = (saved ?? []) as unknown[];
    if (left.length > 0 && [now, was, left].some(byPlace)) return now;
    const old = new Map(was.map((x) => [keyOf(x), x]));
    const written = new Map(left.map((x) => [keyOf(x), x]));
    // An item both had goes the same way, field by field; then the list itself.
    const items = now.map((x) => {
      const key = keyOf(x);
      return old.has(key) && written.has(key)
        ? putBackDoc(x, old.get(key), written.get(key))
        : (x as unknown);
    });
    return putBackList<unknown>(items, was, left, keyOf) as T;
  }
  if (isRecord(now) && isRecord(was) && isRecord(saved)) {
    const out: Record<string, unknown> = { ...now };
    for (const k of Object.keys({ ...was, ...saved })) {
      const back = putBackDoc(now[k], was[k], saved[k]);
      if (back === undefined) delete out[k];
      else out[k] = back;
    }
    return out as T;
  }
  return now;
}
