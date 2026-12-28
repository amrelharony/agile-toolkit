/**
 * Two devices' changes to one synced value, put together from the copy both
 * started from.
 *
 * A tool's whole value is one row in the account (blob-adapter.ts). When a
 * phone changed it without a connection while the PC saved a change of its
 * own, the phone's copy went up over the PC's: whichever device came last
 * was right about everything, also about what nobody had touched there.
 *
 * With `base`, the copy the page last had in common with the account, a
 * change can be told from something that was only older:
 *   - changed on one side: that side's, a deletion included;
 *   - changed on both: a list of items goes item by item. An item deleted on
 *     one side and changed on the other stays, with the change. The same item
 *     changed on both keeps the fields of the side given first (whoever calls
 *     knows which edit came last), while the lists inside it are put together
 *     the same way.
 *
 * Without a base there is only `mergeBlobPayloads` (unsynced-blobs.ts), which
 * can't tell a deletion from an item the other side added.
 */

import { isPlainObject, rowId } from "./unsynced-blobs";

type Row = Record<string, unknown>;
type RowId = string | number;

const idOf = (row: Row) => rowId(row) as RowId;

/**
 * Fields of a tool that hold one choice made of parts, or a list by place: a
 * camera's x with the other device's zoom is a view nobody had, so both sides'
 * changes are not mixed in them (mergeWhole).
 */
const AS_ONE = new Set(["away", "band", "cafe", "camera", "draft", "hosts", "plan", "progress"]);

/**
 * Fields that go together under the first one: a camera is a place on the
 * board that is open, and who was drawn belongs to the list the wheel holds.
 * With another board or list on each side, they come from one side.
 */
const TOGETHER = [
  ["activeBoardId", "camera"],
  ["source", "progress", "parked"],
];

const own = (o: Record<string, unknown>, k: string) =>
  Object.prototype.hasOwnProperty.call(o, k) && o[k] !== undefined;

/** The same JSON, whatever order its keys come in (the server keeps its own). */
export function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((v, i) => sameJson(v, b[i]));
  }
  if (!isPlainObject(a) || !isPlainObject(b)) return false;
  const keys = (o: Record<string, unknown>) => Object.keys(o).filter((k) => own(o, k));
  const ka = keys(a);
  return ka.length === keys(b).length && ka.every((k) => own(b, k) && sameJson(a[k], b[k]));
}

const single = (keys: unknown[]) => new Set(keys).size === keys.length;

/** Items with an id each. Two under one id can't be told apart: not such a list. */
const isRows = (v: unknown): v is Row[] =>
  Array.isArray(v) && v.every((row) => rowId(row) !== undefined) && single(v.map(idOf));

const isNames = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((x) => typeof x === "string") && single(v);

/** A key that would write to the object's prototype. */
const unsafe = (k: string) => k === "__proto__" || k === "constructor" || k === "prototype";

/**
 * The two sides' lists as one, by key. `keep` says what an entry becomes
 * (undefined: it goes). The order is this device's, unless only the other
 * one moved things; an entry of the other list goes in after the one it
 * follows there, and after what was added at that place here.
 */
function weave<T, K>(
  base: readonly T[],
  local: readonly T[],
  remote: readonly T[],
  keyOf: (entry: T) => K,
  keep: (b: T | undefined, l: T | undefined, r: T | undefined) => T | undefined
): T[] {
  const byKey = (list: readonly T[]) => new Map(list.map((e) => [keyOf(e), e] as const));
  const b = byKey(base);
  const l = byKey(local);
  const r = byKey(remote);
  const orderIn = (list: readonly T[]) =>
    list.map(keyOf).filter((k) => b.has(k) && l.has(k) && r.has(k));
  const moved = (list: readonly T[]) => !sameJson(orderIn(list), orderIn(base));
  const [first, second] = moved(remote) && !moved(local) ? [remote, local] : [local, remote];

  const order = first.map(keyOf);
  const placed = new Set(order);
  const inSecond = new Set(second.map(keyOf));
  let after: K | undefined;
  for (const entry of second) {
    const k = keyOf(entry);
    if (!placed.has(k)) {
      placed.add(k);
      let at = after === undefined ? 0 : order.indexOf(after) + 1;
      while (at < order.length && !b.has(order[at]) && !inSecond.has(order[at])) at++;
      order.splice(at, 0, k);
    }
    after = k;
  }
  const out: T[] = [];
  for (const k of order) {
    const entry = keep(b.get(k), l.get(k), r.get(k));
    if (entry !== undefined) out.push(entry);
  }
  return out;
}

/** An entry only one side still has: gone, unless that side changed it or it is new there. */
const goneOrKept = <T>(b: T | undefined, kept: T): T | undefined =>
  b !== undefined && sameJson(b, kept) ? undefined : kept;

/** The ids of the rows anywhere inside `value`. */
function idsIn(value: unknown, into: Set<RowId> = new Set()): Set<RowId> {
  if (Array.isArray(value)) value.forEach((v) => idsIn(v, into));
  else if (isPlainObject(value)) {
    const id = rowId(value);
    if (id !== undefined) into.add(id);
    Object.values(value).forEach((v) => idsIn(v, into));
  }
  return into;
}

function mergeRows(base: unknown, local: readonly Row[], remote: readonly Row[]): Row[] {
  // Gone from a list, and in another row of it now: moved (a cause grouped
  // under another), so a change on the other side doesn't bring it back here.
  const keep = (b: Row | undefined, kept: Row, inOther: ReadonlySet<RowId>) =>
    b && inOther.has(idOf(kept)) ? undefined : goneOrKept(b, kept);
  const inLocal = idsIn(local);
  const inRemote = idsIn(remote);
  return weave<Row, RowId>(isRows(base) ? base : [], local, remote, idOf, (b, l, r) => {
    if (l === undefined) return r && keep(b, r, inLocal);
    if (r === undefined) return keep(b, l, inRemote);
    return mergeItem(b, l, r);
  });
}

function mergeNames(base: unknown, local: readonly string[], remote: readonly string[]): string[] {
  return weave<string, string>(
    isNames(base) ? base : [],
    local,
    remote,
    (name) => name,
    (b, l, r) => {
      const kept = l ?? r;
      return l === undefined || r === undefined ? kept && goneOrKept(b, kept) : l;
    }
  );
}

/** Lists of items to put together, the other side's possibly not there yet. */
const rowLists = (l: unknown, r: unknown): [Row[], Row[]] | null => {
  const left = l ?? [];
  const right = r ?? [];
  return isRows(left) && isRows(right) && left.length + right.length > 0 ? [left, right] : null;
};

/** When a row says it was last changed (ms); NaN when it doesn't. */
function changedAt(row: Record<string, unknown>): number {
  const at = row.updatedAt;
  return typeof at === "number" ? at : typeof at === "string" ? Date.parse(at) : Number.NaN;
}

/**
 * One item changed on both sides. Its own fields go together, a status with
 * its date, so they come from one side: the one that changed any, and if both
 * did the one the item itself says is later, else the first.
 */
function mergeItem(
  b: Record<string, unknown> | undefined,
  l: Record<string, unknown>,
  r: Record<string, unknown>
): Record<string, unknown> {
  if (sameJson(l, r) || (b && sameJson(b, r))) return l;
  if (b && sameJson(b, l)) return r;
  const keys = Array.from(new Set([...Object.keys(l), ...Object.keys(r)])).filter(
    (k) => !unsafe(k)
  );
  const lists = new Map<string, Row[]>();
  for (const k of keys) {
    const pair = rowLists(l[k], r[k]);
    if (pair) lists.set(k, mergeRows(b?.[k], pair[0], pair[1]));
  }
  const fieldsOf = (o: Record<string, unknown>) =>
    Object.fromEntries(Object.entries(o).filter(([k]) => !lists.has(k)));
  // The time a row was changed also moves with the lists inside it: no field of its own.
  const same = (o: Record<string, unknown>) =>
    b !== undefined && sameJson({ ...fieldsOf(b), updatedAt: 0 }, { ...fieldsOf(o), updatedAt: 0 });
  const later = changedAt(r) > changedAt(l);
  const out: Record<string, unknown> = {
    ...fieldsOf(same(l) || (later && !same(r)) ? r : l),
    ...(later ? { updatedAt: r.updatedAt } : own(l, "updatedAt") && { updatedAt: l.updatedAt }),
  };
  lists.forEach((rows, k) => {
    out[k] = rows;
  });
  return out;
}

/**
 * A field of AS_ONE changed on both sides: the first's. Only its lists of
 * names are put together, when all else in it is the same (who is away on one
 * day).
 */
function mergeWhole(b: unknown, l: unknown, r: unknown): unknown {
  if (sameJson(b, l)) return r;
  if (sameJson(b, r) || !isPlainObject(l) || !isPlainObject(r)) return l;
  const keys = Array.from(new Set([...Object.keys(l), ...Object.keys(r)]));
  const out: Record<string, unknown> = {};
  for (const k of keys) {
    const [left, right] = [l[k], r[k]];
    if (isNames(left) && isNames(right)) {
      out[k] = mergeNames(isPlainObject(b) ? b[k] : undefined, left, right);
    } else if (sameJson(left, right)) out[k] = left;
    else return l;
  }
  return out;
}

function merge(base: unknown, local: unknown, remote: unknown, depth: number): unknown {
  if (sameJson(local, remote) || sameJson(base, remote)) return local;
  if (sameJson(base, local)) return remote;
  if (isRows(local) && isRows(remote)) return mergeRows(base, local, remote);
  if (isNames(local) && isNames(remote)) return mergeNames(base, local, remote);
  if (!isPlainObject(local) || !isPlainObject(remote)) return local;
  const from = isPlainObject(base) ? base : undefined;
  if (depth >= 2) return mergeItem(from, local, remote);
  const out: Record<string, unknown> = {};
  for (const k of Array.from(new Set([...Object.keys(remote), ...Object.keys(local)]))) {
    if (unsafe(k)) continue;
    const b = from && own(from, k) ? from[k] : undefined;
    let v: unknown;
    if (own(local, k) && own(remote, k)) {
      const rows = isRows(local[k]) && isRows(remote[k]);
      v =
        AS_ONE.has(k) && !rows
          ? mergeWhole(b, local[k], remote[k])
          : merge(b, local[k], remote[k], depth + 1);
    } else v = goneOrKept(b, own(local, k) ? local[k] : remote[k]);
    if (v !== undefined) out[k] = v;
  }
  for (const group of TOGETHER) {
    const [first] = group;
    if (!own(local, first) || !own(remote, first)) continue;
    if (sameJson(local[first], remote[first])) continue;
    const side = group.every((k) => sameJson(from?.[k], local[k])) ? remote : local;
    for (const k of group) {
      if (own(side, k)) out[k] = side[k];
      else delete out[k];
    }
  }
  return out;
}

/**
 * `local` with what `remote` changed since `base`, the copy both started
 * from. Where both changed the same thing, `local` counts.
 */
export function mergeChanges(base: unknown, local: unknown, remote: unknown): unknown {
  if (local === undefined || local === null) return remote;
  if (remote === undefined || remote === null) return local;
  return merge(base, local, remote, 0);
}
