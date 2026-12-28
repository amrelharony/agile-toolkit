/**
 * Two devices' changes to one tool, put together from the copy both started
 * from (lib/sync/merge-changes).
 */

import { describe, expect, it } from "vitest";
import { mergeChanges, sameJson } from "@/lib/sync/merge-changes";

const item = (id: string, title = id, more: object = {}) => ({ id, title, ...more });
const ids = (v: unknown) => (v as { id: string }[]).map((x) => x.id);

describe("a list of items", () => {
  const base = [item("a"), item("b"), item("c")];

  it("keeps what each side added, changed and deleted", () => {
    const phone = [item("a"), item("b", "b, on the phone"), item("c"), item("phone")];
    const pc = [item("a", "a, on the PC"), item("b"), item("pc")];
    expect(mergeChanges(base, phone, pc)).toEqual([
      item("a", "a, on the PC"),
      item("b", "b, on the phone"),
      item("pc"),
      item("phone"),
    ]);
  });

  it("doesn't bring back what was deleted here", () => {
    const pc = [...base, item("pc")];
    expect(ids(mergeChanges(base, [item("a"), item("c")], pc))).toEqual(["a", "c", "pc"]);
  });

  it("keeps an item changed on one side and deleted on the other", () => {
    const changed = [item("a"), item("b", "still needed"), item("c")];
    const deleted = [item("a"), item("c")];
    expect(mergeChanges(base, changed, deleted)).toEqual(changed);
    expect(mergeChanges(base, deleted, changed)).toEqual([
      item("a"),
      item("b", "still needed"),
      item("c"),
    ]);
  });

  it("keeps the order the one side that moved things gave it", () => {
    const moved = [item("c"), item("a"), item("b")];
    expect(ids(mergeChanges(base, [...base, item("new")], moved))).toEqual(["c", "new", "a", "b"]);
    expect(ids(mergeChanges(base, moved, [...base, item("new")]))).toEqual(["c", "new", "a", "b"]);
  });

  it("puts an item added at the top at the top", () => {
    expect(ids(mergeChanges(base, [...base, item("last")], [item("first"), ...base]))).toEqual([
      "first",
      "a",
      "b",
      "c",
      "last",
    ]);
  });
});

describe("one item changed on both sides", () => {
  const board = (more: object) => [
    { id: "board", name: "Retro", status: "open", cards: [item("one")], ...more },
  ];

  it("takes this device's own fields, and both sides' cards", () => {
    const phone = board({
      status: "done",
      doneAt: "2026-12-27",
      cards: [item("one"), item("two")],
    });
    const pc = board({ name: "Retro 12", cards: [item("one", "One"), item("three")] });
    expect(mergeChanges(board({}), phone, pc)).toEqual(
      board({
        status: "done",
        doneAt: "2026-12-27",
        cards: [item("one", "One"), item("two"), item("three")],
      })
    );
  });

  it("takes the other device's fields when only the cards changed here", () => {
    const phone = board({ cards: [item("one"), item("two")] });
    const pc = board({ name: "Retro 12", status: "done" });
    expect(mergeChanges(board({}), phone, pc)).toEqual(
      board({ name: "Retro 12", status: "done", cards: [item("one"), item("two")] })
    );
  });

  it("reads a list one side doesn't have yet as empty", () => {
    const base = [{ id: "x", title: "x" }];
    const phone = [{ id: "x", title: "x", notes: [item("n1")] }];
    const pc = [{ id: "x", title: "X" }];
    expect(mergeChanges(base, phone, pc)).toEqual([{ id: "x", title: "X", notes: [item("n1")] }]);
  });
});

describe("a tool's whole value", () => {
  it("goes part by part", () => {
    const base = { items: [item("a")], settings: { wip: 3, unit: "days" }, view: "list" };
    const phone = {
      items: [item("a"), item("b")],
      settings: { wip: 5, unit: "days" },
      view: "list",
    };
    const pc = { items: [], settings: { wip: 3, unit: "hours" }, view: "board" };
    expect(mergeChanges(base, phone, pc)).toEqual({
      items: [item("b")],
      settings: { wip: 5, unit: "hours" },
      view: "board",
    });
  });

  it("keeps a score each side gave, by option", () => {
    const base = { scores: { x: { cost: 1 } } };
    const phone = { scores: { x: { cost: 2 }, y: { cost: 4 } } };
    const pc = { scores: { x: { cost: 1 }, z: { cost: 5 } } };
    expect(mergeChanges(base, phone, pc)).toEqual({
      scores: { x: { cost: 2 }, y: { cost: 4 }, z: { cost: 5 } },
    });
  });

  it("puts names together, and leaves numbers as this device has them", () => {
    expect(mergeChanges(["Mona", "Ali"], ["Mona", "Ali", "Sara"], ["Ali", "Omar"])).toEqual([
      "Ali",
      "Sara",
      "Omar",
    ]);
    expect(mergeChanges([0.1, 0.2], [0.3, 0.2], [0.1, 0.9])).toEqual([0.3, 0.2]);
  });

  it("takes the side that has something, and never writes to a prototype", () => {
    expect(mergeChanges({ a: 1 }, null, { a: 2 })).toEqual({ a: 2 });
    expect(mergeChanges({ a: 1 }, { a: 2 }, undefined)).toEqual({ a: 2 });
    const pc = JSON.parse('{"__proto__": {"polluted": true}, "b": 2}');
    expect(mergeChanges({}, { a: 1 }, pc)).toEqual({ a: 1, b: 2 });
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

it("compares by content, whatever order the server keeps the keys in", () => {
  expect(sameJson({ id: 1, a: [1, { b: 2, c: 3 }] }, { a: [1, { c: 3, b: 2 }], id: 1 })).toBe(true);
  expect(sameJson({ a: 1, b: undefined }, { a: 1 })).toBe(true);
  expect(sameJson({ a: 1 }, { a: 1, b: null })).toBe(false);
  expect(sameJson([1, 2], [2, 1])).toBe(false);
});

describe("what a tool really holds", () => {
  it("keeps the live round each device saved: rounds go by roundId", () => {
    const round = (roundId: string) => ({ roundId, ballots: 4 });
    const base = { rounds: [round("r0")] };
    const merged = mergeChanges(
      base,
      { rounds: [round("r0"), round("phone")] },
      { rounds: [round("r0"), round("pc")] }
    ) as typeof base;
    expect(merged.rounds.map((r) => r.roundId).sort()).toEqual(["pc", "phone", "r0"]);
  });

  it.each([
    ["camera", { x: 0, y: 0, zoom: 1 }, { x: 300, y: 0, zoom: 1 }, { x: 0, y: -900, zoom: 2 }],
    ["band", { low: 80, high: 100 }, { low: 90, high: 100 }, { low: 80, high: 85 }],
    ["plan", { opening: "o1", closing: "c1" }, { opening: "o1", closing: "c2" }, { opening: "o3" }],
    ["hosts", ["Ali", "Mona"], ["Omar", "Mona"], ["Ali", "Zed"]],
  ])("never makes up a %s from half of each device's", (field, base, phone, pc) => {
    expect(mergeChanges({ [field]: base }, { [field]: phone }, { [field]: pc })).toEqual({
      [field]: phone,
    });
    expect(mergeChanges({ [field]: base }, { [field]: base }, { [field]: pc })).toEqual({
      [field]: pc,
    });
  });

  it("puts together who is away on one day, and what is added to one agenda", () => {
    const away = (day: string, ...keys: string[]) => ({ away: { day, keys } });
    const [mon, tue] = ["2026-12-28", "2026-12-29"];
    expect(
      mergeChanges(away(mon, "ann"), away(mon, "ann", "bob"), away(mon, "ann", "cat"))
    ).toEqual(away(mon, "ann", "bob", "cat"));
    expect(mergeChanges(away(mon, "ann"), away(tue, "bob"), away(mon, "ann", "cat"))).toEqual(
      away(tue, "bob")
    );
    const agenda = (goal: string, ...segments: string[]) => ({
      agenda: { goal, segments: segments.map((s) => item(s)) },
    });
    expect(mergeChanges(agenda("", "s1"), agenda("Plan", "s1"), agenda("", "s1", "s2"))).toEqual(
      agenda("Plan", "s1", "s2")
    );
  });

  it("keeps what each side put in an item that is new on both", () => {
    const deck = (...cards: string[]) => [
      { id: "deck", title: "d", cards: cards.map((c) => item(c)) },
    ];
    expect(mergeChanges([], deck("a", "phone"), deck("a", "pc"))).toEqual(deck("a", "phone", "pc"));
  });

  it("still puts maps together by their keys", () => {
    const merged = mergeChanges(
      { checks: { a: "yes" } },
      { checks: { a: "yes", b: "no" } },
      { checks: { a: "no", c: "yes" } }
    );
    expect(merged).toEqual({ checks: { a: "no", b: "no", c: "yes" } });
  });

  it("keeps the camera with the board it looks at", () => {
    const base = { activeBoardId: "A", camera: { x: 0, zoom: 1 }, showGrid: true };
    const panned = { ...base, camera: { x: -5000, zoom: 2 } };
    const moved = { ...base, activeBoardId: "B", camera: { x: 100, zoom: 0.5 }, showGrid: false };
    expect(mergeChanges(base, panned, moved)).toEqual({ ...panned, showGrid: false });
    expect(mergeChanges(base, moved, panned)).toEqual(moved);
    // Another board opened on one side only, and nothing moved on the other.
    expect(mergeChanges(base, { ...base, showGrid: false }, { ...moved, showGrid: true })).toEqual(
      moved
    );
  });

  it("keeps who was drawn with the list the wheel holds", () => {
    const base = { source: "team", progress: { drawn: ["Ann"] }, parked: [] as unknown[] };
    const drew = { ...base, progress: { drawn: ["Ann", "Bob"] } };
    const other = {
      source: "topics",
      progress: { drawn: ["One"] },
      parked: [{ source: "team", drawn: ["Ann"] }],
    };
    expect(mergeChanges(base, drew, other)).toEqual(drew);
    expect(mergeChanges(base, other, drew)).toEqual(other);
  });

  it("doesn't list a card twice when one device grouped it and the other changed it", () => {
    const cause = (id: string, more: object = {}) => ({ id, text: id, ...more });
    const base = { premortems: [{ id: "p", causes: [cause("a"), cause("b", { votes: 3 })] }] };
    const grouped = { premortems: [{ id: "p", causes: [cause("a", { merged: [cause("b")] })] }] };
    const voted = { premortems: [{ id: "p", causes: [cause("a"), cause("b", { votes: 4 })] }] };
    for (const merged of [
      mergeChanges(base, grouped, voted),
      mergeChanges(base, voted, grouped),
    ] as (typeof base)[]) {
      expect(ids(merged.premortems[0].causes)).toEqual(["a"]);
    }
  });

  it("takes the later edit of an item that says when it was changed", () => {
    const at = (title: string, hour: number, more: object = {}) => ({
      id: "a",
      title,
      updatedAt: `2026-12-27T${hour}:00:00.000Z`,
      ...more,
    });
    const base = [at("a", 10)];
    expect(mergeChanges(base, [at("noon", 12)], [at("eleven", 11)])).toEqual([at("noon", 12)]);
    expect(mergeChanges(base, [at("eleven", 11)], [at("noon", 12)])).toEqual([at("noon", 12)]);
    // A line added inside it later is no later title.
    expect(
      mergeChanges(
        [at("a", 10, { lines: [item("l1")] })],
        [at("a", 13, { lines: [item("l1"), item("l2")] })],
        [at("eleven", 11, { lines: [item("l1")] })]
      )
    ).toEqual([at("eleven", 13, { lines: [item("l1"), item("l2")] })]);
  });
});
