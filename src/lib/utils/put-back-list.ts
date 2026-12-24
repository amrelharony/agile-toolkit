import { putBack, sameStored } from "@/lib/utils/put-back";

/**
 * A list with one change taken back, for an Undo (putBack does the same for
 * a record). The items the change took out (in `was`, not in `saved`) go
 * back to their old places, the ones it added go, and one it edited reads as
 * before. An order it changed goes back too, unless the list was put in another
 * order since. What was added or edited since stays, and one deleted since
 * stays gone. `keyOf` tells the items apart: an id, a name, the line itself.
 */
export function putBackList<T>(
  now: readonly T[],
  was: readonly T[],
  saved: readonly T[],
  keyOf: (item: T) => string
): T[] {
  const byKey = (list: readonly T[]) => new Map(list.map((item) => [keyOf(item), item]));
  const before = byKey(was);
  const after = byKey(saved);
  const out: T[] = [];
  for (const item of now) {
    const key = keyOf(item);
    const old = before.get(key);
    const written = after.get(key);
    // Not in what the change wrote: added since.
    if (written === undefined) out.push(item);
    else if (old !== undefined) {
      out.push(
        typeof item === "object" && item !== null
          ? (putBack(item, old as T & object, written as T & object) as T)
          : item
      );
    } else if (!sameStored(item, written)) out.push(item);
  }
  const here = new Set(out.map(keyOf));
  // The items it only moved: in both lists, and still here.
  const moved = (item: T) => [before, after, here].every((x) => x.has(keyOf(item)));
  const order = (list: readonly T[]) => list.filter(moved).map(keyOf);
  const old = order(was);
  if (sameStored(order(out), order(saved)) && old.length === order(out).length) {
    const items = byKey(out);
    let next = 0;
    out.forEach((item, at) => {
      if (moved(item)) out[at] = items.get(old[next++]) as T;
    });
  }
  was.forEach((item, index) => {
    const key = keyOf(item);
    if (after.has(key) || here.has(key)) return;
    out.splice(Math.min(index, out.length), 0, item);
  });
  return out;
}
