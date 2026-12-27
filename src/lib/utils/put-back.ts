/** JSON.stringify's replacer: every object with its keys in one order. */
const keysInOrder = (_key: string, value: unknown) =>
  value && typeof value === "object" && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
    : value;

/** A stored value as text, the same whatever order its keys are in. */
export const storedText = (value: unknown): string => JSON.stringify(value, keysInOrder) ?? "";

/**
 * Two stored values the same, whatever order their keys are in: a row that
 * comes back from the account (jsonb) lists them in another order than the
 * page wrote, and an Undo that took it for a later change did nothing.
 */
export const sameStored = (a: unknown, b: unknown): boolean =>
  JSON.stringify(a) === JSON.stringify(b) ||
  JSON.stringify(a, keysInOrder) === JSON.stringify(b, keysInOrder);

/** Fields every write stamps: a newer stamp is no newer value of the thing undone. */
const STAMPS = new Set<unknown>(["updatedAt"]);

/** Whether a field the change wrote reads neither as it left it nor as before: changed again since. */
export const changedAgain = (key: unknown, now: unknown, was: unknown, saved: unknown): boolean =>
  !STAMPS.has(key) && !sameStored(was, saved) && !sameStored(now, saved) && !sameStored(now, was);

/**
 * The record `now` with one change taken back, for an Undo: each field the
 * change wrote (`was` before it, `saved` after) reads as it did before,
 * where `now` still has it as saved. A field edited since stays, and so
 * does everything the change never touched. Writing the whole old record
 * back would throw all of that away.
 *
 *   revert: () => update(id, (now) => putBack(now, before, after)),
 *
 * `keys` narrows it to some fields; left out, every field that differs.
 * `onKept` is called once when a field stays because it was changed again
 * since, so the Undo can say so (`keptNote`).
 */
export function putBack<T extends object>(
  now: T,
  was: T,
  saved: T,
  keys: readonly (keyof T)[] = Object.keys({ ...was, ...saved }) as (keyof T)[],
  onKept?: () => void
): T {
  const out: Partial<T> = { ...now };
  let changed = false;
  for (const k of keys) {
    if (sameStored(was[k], saved[k]) || !sameStored(now[k], saved[k])) continue;
    changed = true;
    if (was[k] === undefined) delete out[k];
    else out[k] = was[k];
  }
  if (onKept && keys.some((k) => changedAgain(k, now[k], was[k], saved[k]))) onKept();
  return changed ? (out as T) : now;
}
