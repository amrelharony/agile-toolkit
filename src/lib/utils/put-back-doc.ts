import { changedAgain, sameStored, storedText } from "@/lib/utils/put-back";
import { keyed, listTakenBack } from "@/lib/utils/put-back-list";

type Rec = Record<string, unknown>;
const isRecord = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);

/** What tells a record in a list apart: its id, else its name. */
const nameOf = (item: Record<string, unknown>) =>
  [item.id, item.name].find((x): x is string => typeof x === "string");
/** What tells an item of any list apart: its id, its name, or all it holds. */
export const itemKey = (item: unknown): string =>
  (isRecord(item) && nameOf(item)) || storedText(item);
/** Records with nothing to tell them apart but what they hold. */
const nameless = (list: readonly unknown[]) => {
  const names = list.filter((x) => typeof x === "object" && x !== null);
  return (
    names.some((x) => !isRecord(x) || !nameOf(x)) || new Set(names.map(itemKey)).size < names.length
  );
};

/** A list, or no list yet: a field the first item starts and the last one takes with it. */
const isList = (v: unknown): v is unknown[] | undefined => v === undefined || Array.isArray(v);

function listBack(
  now: unknown[] | undefined,
  was: unknown[] | undefined,
  saved: unknown[] | undefined,
  stays: () => void
): unknown[] | undefined {
  const [here, old, left] = [now ?? [], was ?? [], saved ?? []];
  let tell = itemKey;
  if ([here, old, left].some(nameless)) {
    // Told apart by what they hold, so one edited since reads as one gone and
    // one new. Where the change wrote it over an old one, that one stays away:
    // the same record would be there twice.
    tell = storedText;
    const [is, had, wrote] = [here, old, left].map((x) => new Set(keyed(x, tell).map(([k]) => k)));
    const gone = Array.from(wrote).some((k) => !had.has(k) && !is.has(k));
    const takenOut = Array.from(had).some((k) => !wrote.has(k));
    if (gone && (takenOut || Array.from(is).some((k) => !wrote.has(k)))) stays();
    if (gone && takenOut) return now;
  }
  const back = listTakenBack(here, old, left, tell, docBack, stays);
  if (back.length === 0 && (now === undefined || was === undefined)) return undefined;
  return back;
}

/** `putBackDoc` for a value under `key`; `stays` is called for each part that stays. */
function docBack(
  now: unknown,
  was: unknown,
  saved: unknown,
  stays: () => void,
  key?: string
): unknown {
  if (sameStored(now, saved)) return was;
  if (sameStored(was, saved) || sameStored(now, was)) return now;
  if (isList(now) && isList(was) && isList(saved)) return listBack(now, was, saved, stays);
  // A record the change took out, and there again since: field by field too.
  const left = saved ?? {};
  if (isRecord(now) && isRecord(was) && isRecord(left)) {
    const out: Rec = { ...now };
    let changed = false;
    for (const k of Object.keys({ ...was, ...left })) {
      const back = docBack(now[k], was[k], left[k], stays, k);
      if (back === now[k]) continue;
      changed = true;
      if (back === undefined) delete out[k];
      else out[k] = back;
    }
    return changed ? out : now;
  }
  if (changedAgain(key, now, was, saved)) stays();
  return now;
}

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
 *   onUndo: () => write(putBackDoc(read(), was, saved, keptNote("the plan"))),
 *
 * A field that was empty before is left out of the result, so write the
 * result in place of the document, never spread over it. `now` itself comes
 * back when nothing could be undone. `onKept` is called once when a part of
 * the change stays, because it was changed again since (`keptNote`).
 */
export function putBackDoc<T>(now: T, was: T, saved: T, onKept?: () => void): T {
  let kept = false;
  const back = docBack(now, was, saved, () => {
    kept = true;
  });
  if (kept) onKept?.();
  return back as T;
}

/**
 * `now` with each item written again since a clear (the same column, skill or
 * rule, by `keyOf`) under the id it had in `was`, wherever the document names
 * it. For a page that never holds two of one name: putBackDoc tells records
 * apart by their id, and would leave the old one beside the new one. An item
 * `was` holds itself keeps its own id: it was renamed since, not written again.
 */
export function withOldIds<D extends object, I extends { id: string }>(
  now: D,
  was: D,
  listOf: (doc: D) => readonly I[],
  keyOf: (item: I) => string
): D {
  const old = new Map(listOf(was).map((item) => [keyOf(item), item.id]));
  const had = new Set(listOf(was).map((item) => item.id));
  const here = new Set(listOf(now).map((item) => item.id));
  const ids = new Map<string, string>();
  for (const item of listOf(now)) {
    const id = old.get(keyOf(item));
    if (id !== undefined && !here.has(id) && !had.has(item.id)) ids.set(item.id, id);
  }
  const renamed = (v: unknown): unknown => {
    if (typeof v === "string") return ids.get(v) ?? v;
    if (Array.isArray(v)) return v.map(renamed);
    if (!isRecord(v)) return v;
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [ids.get(k) ?? k, renamed(x)]));
  };
  return ids.size > 0 ? (renamed(now) as D) : now;
}
