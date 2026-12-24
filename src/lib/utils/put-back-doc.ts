import { sameStored } from "@/lib/utils/put-back";
import { putBackList } from "@/lib/utils/put-back-list";

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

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
  if (sameStored(now, saved)) return was;
  if (sameStored(was, saved)) return now;
  // A list that wasn't there, before the change or after it, counts as empty.
  if (Array.isArray(now) && [was, saved].every((x) => x === undefined || Array.isArray(x))) {
    const had = (was ?? []) as unknown[];
    const left = (saved ?? []) as unknown[];
    if (left.length > 0 && [now, had, left].some(byPlace)) return now;
    const old = new Map(had.map((x) => [keyOf(x), x]));
    const written = new Map(left.map((x) => [keyOf(x), x]));
    // An item both had goes the same way, field by field; then the list itself.
    const items = now.map((x) => {
      const key = keyOf(x);
      return old.has(key) && written.has(key)
        ? putBackDoc(x, old.get(key), written.get(key))
        : (x as unknown);
    });
    const back = putBackList<unknown>(items, had, left, keyOf);
    return (was === undefined && back.length === 0 ? was : back) as T;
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
