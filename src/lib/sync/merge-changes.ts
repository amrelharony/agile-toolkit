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

import { hasId, isPlainObject } from "./unsynced-blobs";

type Row = Record<string, unknown> & { id: string | number };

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
  Array.isArray(v) && v.every(hasId) && single(v.map((row: Row) => row.id));

const isNames = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((x) => typeof x === "string") && single(v);

/** A key that would write to the object's prototype. */
const unsafe = (k: string) => k === "__proto__" || k === "constructor" || k === "prototype";

/**
 * The two sides' lists as one, by key. `keep` says what an entry becomes
 * (undefined: it goes). The order is this device's, unless only the other
 * one moved things; an entry of the other list goes in after the one it
 * follows there.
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
  let after: K | undefined;
  for (const entry of second) {
    const k = keyOf(entry);
    if (!placed.has(k)) {
      placed.add(k);
      order.splice(after === undefined ? 0 : order.indexOf(after) + 1, 0, k);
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

function mergeRows(base: unknown, local: readonly Row[], remote: readonly Row[]): Row[] {
  return weave<Row, string | number>(
    isRows(base) ? base : [],
    local,
    remote,
    (row) => row.id,
    (b, l, r) => {
      if (l === undefined) return r && goneOrKept(b, r);
      if (r === undefined) return goneOrKept(b, l);
      return mergeItem(b, l, r) as Row;
    }
  );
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

/**
 * One item changed on both sides. Its own fields go together, a status with
 * its date, so they come from one side: this device's, if it changed any.
 */
function mergeItem(
  b: Record<string, unknown> | undefined,
  l: Record<string, unknown>,
  r: Record<string, unknown>
): Record<string, unknown> {
  if (b === undefined || sameJson(l, r) || sameJson(b, r)) return l;
  if (sameJson(b, l)) return r;
  const keys = Array.from(new Set([...Object.keys(l), ...Object.keys(r)])).filter(
    (k) => !unsafe(k)
  );
  const lists = new Map<string, Row[]>();
  for (const k of keys) {
    const pair = rowLists(l[k], r[k]);
    if (pair) lists.set(k, mergeRows(b[k], pair[0], pair[1]));
  }
  const fieldsOf = (o: Record<string, unknown>) =>
    Object.fromEntries(Object.entries(o).filter(([k]) => !lists.has(k)));
  const mine = fieldsOf(l);
  const out: Record<string, unknown> = { ...(sameJson(fieldsOf(b), mine) ? fieldsOf(r) : mine) };
  lists.forEach((rows, k) => {
    out[k] = rows;
  });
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
    if (own(local, k) && own(remote, k)) v = merge(b, local[k], remote[k], depth + 1);
    else v = goneOrKept(b, own(local, k) ? local[k] : remote[k]);
    if (v !== undefined) out[k] = v;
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
