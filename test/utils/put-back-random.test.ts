import { describe, expect, it } from "vitest";
import { putBackDoc } from "@/lib/utils/put-back-doc";

/**
 * Undo on random documents of the kinds the tools keep: records with an id,
 * with a name only and with neither, maps, lists in lists, fields that are
 * missing or empty. One random change, then a random later one: Undo at once
 * gives the old document, a later change elsewhere stays, nothing is there
 * twice, and `onKept` is called exactly when the change can't all go back.
 */

type Doc = Record<string, unknown>;
type Row = Record<string, unknown>;
/** Writes one place of a document; `at` names the place. */
interface Edit {
  at: string;
  run: (d: Doc) => void;
}

function rng(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function tools(seed: number) {
  const next = rng(seed);
  let n = 0;
  const int = (max: number) => Math.floor(next() * max);
  const pick = <T>(list: readonly T[]): T => list[int(list.length)];
  const some = <T>(max: number, make: () => T): T[] => Array.from({ length: int(max + 1) }, make);
  /** Never the same value twice, so no two edits agree by chance. */
  const word = () => `w${++n}`;
  const maybe = (row: Row, key: string, make: () => unknown) => {
    if (next() < 0.6) row[key] = make();
  };
  const row = (): Row => {
    const r: Row = { id: word(), text: pick(["", word()]) };
    maybe(r, "owner", word);
    maybe(r, "agreedBy", () => some(3, word));
    maybe(r, "votes", () => map());
    maybe(r, "actions", () => some(2, () => ({ id: word(), text: word() })));
    maybe(r, "sentTo", () => some(2, () => ({ route: "story", at: ++n })));
    return r;
  };
  const map = (): Row => Object.fromEntries(some(3, () => [pick(["a", "b", "c", "d"]), ++n]));
  const doc = (): Doc => {
    const d: Doc = { id: "doc", title: pick(["", word()]), rows: some(4, row), scores: map() };
    maybe(d, "note", word);
    maybe(d, "tags", () => some(3, word));
    maybe(d, "people", () => some(3, () => ({ name: word(), points: ++n })));
    maybe(d, "moves", () => some(3, () => ({ from: ++n, to: ++n })));
    maybe(d, "grid", () => ({ x: map(), y: map() }));
    maybe(d, "plan", () => ({ days: ++n, words: word() }));
    return d;
  };

  const listOf = (o: Row, key: string) => (o[key] ??= []) as unknown[];
  const make: Record<string, () => unknown> = {
    rows: row,
    tags: word,
    people: () => ({ name: word(), points: ++n }),
    moves: () => ({ from: ++n, to: ++n }),
  };

  /** One write somewhere in `d`. A list and an item in it are two places; so are two items. */
  const edit = (d: Doc): Edit => {
    const kind = int(9);
    if (kind === 0) {
      const key = pick(["title", "note"]);
      const value = pick([word(), word(), key === "note" ? undefined : ""]);
      return { at: key, run: (x) => put(x, key, value) };
    }
    if (kind === 1) {
      const key = pick(["a", "b", "c", "d"]);
      const value = pick([++n, undefined]);
      return { at: `scores.${key}`, run: (x) => put(x.scores as Row, key, value) };
    }
    if (kind === 2) {
      const value = { days: ++n, words: word() };
      return { at: "plan", run: (x) => put(x, "plan", value) };
    }
    if (kind === 3 || kind === 4) {
      const key = pick(Object.keys(make));
      const item = make[key]();
      const first = next() < 0.4;
      return {
        at: `${key}.${nameOf(item)}`,
        run: (x) => void (first ? listOf(x, key).unshift(item) : listOf(x, key).push(item)),
      };
    }
    const key = pick(["rows", "people", "tags", "rows"]);
    const list = (d[key] ?? []) as unknown[];
    if (list.length === 0) return edit(d);
    const item = pick(list);
    const id = nameOf(item);
    const find = (x: Doc) => ((x[key] ?? []) as unknown[]).findIndex((i) => nameOf(i) === id);
    if (kind === 5 || key === "tags") {
      return {
        at: `${key}.${id}`,
        run: (x) => {
          const at = find(x);
          if (at >= 0) (x[key] as unknown[]).splice(at, 1);
        },
      };
    }
    const field = key === "people" ? "points" : pick(["text", "owner", "agreedBy", "votes"]);
    const value =
      field === "agreedBy" ? some(3, word) : field === "votes" ? map() : pick([word(), word()]);
    return {
      at: `${key}.${id}.${field}`,
      run: (x) => {
        const at = find(x);
        if (at >= 0) put((x[key] as Row[])[at], field, value);
      },
    };
  };
  /** Reads and writes the one value at an edit's place; null for an item that came or went. */
  const valueAt = (at: string) => {
    const [key, id, field] = at.split(".");
    if (key === "scores") return place((d) => d.scores as Row, id);
    if (field) return place((d) => (d[key] as Row[]).find((i) => nameOf(i) === id) as Row, field);
    return id ? null : place((d) => d, key);
  };
  return { doc, edit, int, next, valueAt };
}

const place = (of: (d: Doc) => Row, key: string) => ({
  read: (d: Doc) => of(d)[key],
  write: (d: Doc, value: unknown) => put(of(d), key, value),
});

const put = (o: Row, key: string, value: unknown) => {
  if (value === undefined) delete o[key];
  else o[key] = value;
};
const nameOf = (x: unknown) =>
  typeof x === "string" ? x : String((x as Row).id ?? (x as Row).name ?? JSON.stringify(x));
const after = (d: Doc, edits: readonly Edit[]): Doc => {
  const out = structuredClone(d);
  edits.forEach((e) => e.run(out));
  return out;
};
/** One place holds the other: their two edits don't stand side by side. */
const touches = (a: Edit, b: Edit) =>
  a.at === b.at || a.at.startsWith(`${b.at}.`) || b.at.startsWith(`${a.at}.`);

/** An empty list reads as none, and each list by what is in it: where a new item goes is its own matter. */
const loose = (v: unknown): unknown => {
  if (Array.isArray(v)) return v.map(loose).sort((a, b) => (text(a) < text(b) ? -1 : 1));
  if (typeof v !== "object" || v === null) return v;
  return Object.fromEntries(
    Object.entries(v)
      .filter(([, x]) => !(Array.isArray(x) && x.length === 0))
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, x]) => [k, loose(x)])
  );
};
const text = (v: unknown) => JSON.stringify(v) ?? "";

/** The same document with every object's keys the other way round, as the account may hand it back. */
const turned = (v: unknown): unknown => {
  if (Array.isArray(v)) return v.map(turned);
  if (typeof v !== "object" || v === null) return v;
  return Object.fromEntries(
    Object.entries(v)
      .reverse()
      .map(([k, x]) => [k, turned(x)])
  );
};

const doubled = (v: unknown): boolean => {
  if (Array.isArray(v)) return new Set(v.map(nameOf)).size < v.length || v.some(doubled);
  return typeof v === "object" && v !== null && Object.values(v).some(doubled);
};

const SEEDS = Array.from({ length: 1500 }, (_, i) => i + 1);

describe("putBackDoc on random documents", () => {
  it("gives the old document back at once", () => {
    for (const seed of SEEDS) {
      const t = tools(seed);
      const was = t.doc();
      const saved = t.next() < 0.2 ? { id: "doc", title: "", rows: [], scores: {} } : null;
      const left = saved ?? after(was, [t.edit(was), t.edit(was), t.edit(was)]);
      let kept = 0;
      expect(
        putBackDoc<unknown>(left, was, left, () => kept++),
        `seed ${seed}`
      ).toStrictEqual(was);
      expect(putBackDoc<unknown>(turned(left), was, left, () => kept++)).toStrictEqual(was);
      expect(kept).toBe(0);
    }
  });

  it("keeps a later change elsewhere, whole, beside all that comes back", () => {
    for (const seed of SEEDS) {
      const t = tools(seed);
      const was = t.doc();
      const change = [t.edit(was), t.edit(was)];
      const left = after(was, change);
      const later = [t.edit(left), t.edit(left)].filter((e) => !change.some((c) => touches(c, e)));
      let kept = 0;
      const back = putBackDoc<unknown>(after(left, later), was, left, () => kept++);
      expect(loose(back), `seed ${seed}`).toEqual(loose(after(was, later)));
      expect(doubled(back), `seed ${seed}`).toBe(false);
      expect(kept, `seed ${seed}`).toBe(0);
    }
  });

  it("leaves a place written again since, and says so, unless it reads as before already", () => {
    for (const seed of SEEDS) {
      const t = tools(seed);
      const was = t.doc();
      const change = t.edit(was);
      const left = after(was, [change]);
      const value = t.valueAt(change.at);
      // A field of the document, a score, or a field of a record in a list.
      if (!value || text(left) === text(was)) continue;
      const again = t.next() < 0.7 ? "again" : value.read(was);
      const now = structuredClone(left);
      value.write(now, again);
      let kept = 0;
      const back = putBackDoc<unknown>(now, was, left, () => kept++);
      const wanted = structuredClone(was);
      value.write(wanted, again);
      expect(loose(back), `seed ${seed}`).toEqual(loose(wanted));
      expect(kept, `seed ${seed}`).toBe(again === "again" ? 1 : 0);
    }
  });

  it("puts old items back in their old order, wherever a new one went", () => {
    for (const seed of SEEDS) {
      const t = tools(seed);
      const was = Array.from({ length: 2 + t.int(5) }, (_, i) => ({ id: `r${i}`, text: "" }));
      const left = was.filter(() => t.next() < 0.6);
      const now = [...left];
      now.splice(t.int(now.length + 1), 0, { id: "new", text: "" });
      const back = putBackDoc(now, was, left);
      expect(back.filter((r) => r.id !== "new")).toEqual(was);
      expect(back).toHaveLength(was.length + 1);
    }
  });
});
