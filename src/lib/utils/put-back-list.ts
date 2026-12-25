import { putBack, sameStored } from "@/lib/utils/put-back";

/** One item taken back: `old` before the change, `written` after it (undefined: the change took it out). */
type TakeBack<T> = (item: T, old: T, written: T | undefined, onKept: () => void) => T;

/** Each item with what tells it apart; two of one key (a line written twice) are counted. */
export function keyed<T>(list: readonly T[], keyOf: (item: T) => string): [string, T][] {
  const seen = new Map<string, number>();
  return list.map((item) => {
    const key = keyOf(item);
    const nth = seen.get(key) ?? 0;
    seen.set(key, nth + 1);
    return [nth === 0 ? key : `${key}\n${nth}`, item];
  });
}

const keysOf = (list: readonly [string, unknown][]) => list.map(([key]) => key);

/**
 * Where the item at `index` of `was` goes in `now`: beside its old neighbour,
 * so a list that got a new first item since keeps its old ones in order. With
 * none of them left, at its old place.
 */
function placeIn(now: readonly string[], was: readonly string[], index: number): number {
  for (let i = index - 1; i >= 0; i--) {
    const at = now.indexOf(was[i]);
    if (at >= 0) return at + 1;
  }
  for (let i = index + 1; i < was.length; i++) {
    const at = now.indexOf(was[i]);
    if (at >= 0) return at;
  }
  return Math.min(index, now.length);
}

/** `putBackList`, with `each` taking the change to one item back. */
export function listTakenBack<T>(
  now: readonly T[],
  was: readonly T[],
  saved: readonly T[],
  keyOf: (item: T) => string,
  each: TakeBack<T>,
  onKept?: () => void
): T[] {
  let kept = false;
  const stays = () => {
    kept = true;
  };
  const old = keyed(was, keyOf);
  const oldKeys = keysOf(old);
  const written = keyed(saved, keyOf);
  const before = new Map(old);
  const after = new Map(written);
  const out: [string, T][] = [];
  for (const [key, item] of keyed(now, keyOf)) {
    if (before.has(key)) {
      out.push([key, each(item, before.get(key) as T, after.get(key), stays)]);
    } else if (!after.has(key)) {
      // Not in what the change wrote: added since.
      out.push([key, item]);
    } else if (!sameStored(item, after.get(key))) {
      out.push([key, item]);
      stays();
    }
  }
  const here = new Map(out);
  // The items it only moved: in both lists, and still here.
  const moved = (key: string) => before.has(key) && after.has(key) && here.has(key);
  const oldOrder = oldKeys.filter(moved);
  const left = keysOf(written).filter(moved);
  const order = keysOf(out).filter(moved);
  if (sameStored(order, left)) {
    let next = 0;
    out.forEach(([key], at) => {
      if (!moved(key)) return;
      const back = oldOrder[next++];
      out[at] = [back, here.get(back) as T];
    });
  } else if (!sameStored(oldOrder, left) && !sameStored(order, oldOrder)) stays();
  const places = keysOf(out);
  const items = out.map(([, item]) => item);
  old.forEach(([key, item], index) => {
    if (after.has(key) || here.has(key)) return;
    const at = placeIn(places, oldKeys, index);
    places.splice(at, 0, key);
    items.splice(at, 0, item);
  });
  if (kept) onKept?.();
  return items;
}

/**
 * A list with one change taken back, for an Undo (putBack does the same for
 * a record). The items the change took out (in `was`, not in `saved`) go
 * back beside their old neighbours, the ones it added go, and one it edited
 * reads as before. An order it changed goes back too, unless the list was put
 * in another order since. What was added or edited since stays, and one
 * deleted since stays gone. `keyOf` tells the items apart: an id, a name, the
 * line itself. `onKept` is called once when something the change wrote stays,
 * because it was changed again since (`keptNote`).
 */
export function putBackList<T>(
  now: readonly T[],
  was: readonly T[],
  saved: readonly T[],
  keyOf: (item: T) => string,
  onKept?: () => void
): T[] {
  return listTakenBack(
    now,
    was,
    saved,
    keyOf,
    (item, old, written, stays) => {
      // Taken out by the change, and there again since: the newer one stays.
      if (written === undefined) {
        if (!sameStored(item, old)) stays();
        return item;
      }
      return typeof item === "object" && item !== null
        ? (putBack(item, old as T & object, written as T & object, undefined, stays) as T)
        : item;
    },
    onKept
  );
}
