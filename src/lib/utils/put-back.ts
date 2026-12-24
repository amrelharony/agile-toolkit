const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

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
 */
export function putBack<T extends object>(
  now: T,
  was: T,
  saved: T,
  keys: readonly (keyof T)[] = Object.keys({ ...was, ...saved }) as (keyof T)[]
): T {
  const out: Partial<T> = { ...now };
  let changed = false;
  for (const k of keys) {
    if (same(was[k], saved[k]) || !same(now[k], saved[k])) continue;
    changed = true;
    if (was[k] === undefined) delete out[k];
    else out[k] = was[k];
  }
  return changed ? (out as T) : now;
}
