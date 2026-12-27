import { sameStored } from "./put-back";
import { putBackList } from "./put-back-list";

/**
 * A list in a form's `draft` (ticks, names, rows) brought up to date entry by
 * entry. `followUntouched` takes a list as one value: one tick here kept the
 * whole old list, and saving it dropped what another device had added since.
 * What was added, edited, moved or taken out here stays so; the rest reads as
 * it does `now`. `keyOf` tells the entries apart: the id, the name itself.
 */
export function followList<T>(
  draft: readonly T[],
  was: readonly T[],
  now: readonly T[],
  keyOf: (item: T) => string
): T[] {
  if (sameStored(draft, was)) return [...now];
  // From `was` to `now` is `now` to `was` taken back, which an Undo does the same way.
  return putBackList(draft, now, was, keyOf);
}

/** `keyOf` for a list of names or ids. */
export const itself = (item: string): string => item;

/** `keyOf` for rows with an id. */
export const rowId = (row: { id: string }): string => row.id;
