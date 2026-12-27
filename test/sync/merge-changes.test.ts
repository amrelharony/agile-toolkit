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
        cards: [item("one", "One"), item("three"), item("two")],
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
      "Omar",
      "Sara",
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
