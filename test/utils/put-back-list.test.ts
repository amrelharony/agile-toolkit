import { describe, expect, it } from "vitest";
import { putBackList } from "@/lib/utils/put-back-list";

/** Undo takes back its own change to a list, and nothing done after it. */

interface Row {
  id: string;
  text: string;
  done?: boolean;
}
const row = (id: string, text = id, over: Partial<Row> = {}): Row => ({ id, text, ...over });
const back = (now: Row[], was: Row[], saved: Row[]) => putBackList(now, was, saved, (r) => r.id);

describe("putBackList", () => {
  const was = [row("a"), row("b"), row("c")];

  it("puts a removed item back at its old place, beside one added since", () => {
    const saved = [row("a"), row("c")];
    expect(back(saved, was, saved)).toEqual(was);
    expect(back([...saved, row("new")], was, saved)).toEqual([...was, row("new")]);
  });

  it("takes out what the change added, unless it was edited since", () => {
    const saved = [...was, row("d"), row("e")];
    const now = [...was, row("d"), row("e", "reworded")];
    expect(back(now, was, saved)).toEqual([...was, row("e", "reworded")]);
  });

  it("takes out what it added when the account hands it back with its keys in another order", () => {
    const now: Row[] = [...was, { text: "d", id: "d" }];
    expect(back(now, was, [...was, row("d")])).toEqual(was);
  });

  it("takes back an edit field by field", () => {
    const saved = [row("a", "new words"), row("b"), row("c")];
    const now = [row("a", "new words", { done: true }), row("b"), row("c")];
    expect(back(now, was, saved)).toEqual([row("a", "a", { done: true }), row("b"), row("c")]);
  });

  it("doesn't bring back what was deleted since, nor hold anything twice", () => {
    const saved = [row("a"), row("c")];
    expect(back([row("c")], was, saved)).toEqual([row("b"), row("c")]);
    expect(back([row("b", "back already"), ...saved], was, saved).map((r) => r.id)).toEqual([
      "b",
      "a",
      "c",
    ]);
  });

  it("puts back an order it changed, unless the list was put in another order since", () => {
    const saved = [row("c"), row("a"), row("b")];
    expect(back(saved, was, saved)).toEqual(was);
    expect(back([...saved, row("new")], was, saved)).toEqual([...was, row("new")]);
    expect(back([row("c"), row("b")], was, saved)).toEqual([row("b"), row("c")]);
    const since = [row("b"), row("c"), row("a"), row("new")];
    expect(back(since, was, saved)).toEqual(since);
    const starter = [row("a"), row("b"), row("c"), row("d")];
    const own = [row("mine"), row("c"), row("a", "own words")];
    expect(back([...starter, row("new")], own, starter)).toEqual([...own, row("new")]);
  });

  it("keeps the old order around a new first item", () => {
    const saved = [row("a"), row("b")];
    expect(back([row("new"), ...saved], was, saved)).toEqual([row("new"), ...was]);
  });

  it("tells the caller when something the change wrote stays", () => {
    const heard = (now: Row[], before: Row[], saved: Row[]) => {
      let n = 0;
      putBackList(
        now,
        before,
        saved,
        (r) => r.id,
        () => n++
      );
      return n;
    };
    const saved = [...was, row("d")];
    expect(heard([...was, row("d", "reworded"), row("e")], was, saved)).toBe(1);
    expect(heard([...was, row("d"), row("e")], was, saved)).toBe(0);
    expect(heard(was, was, saved)).toBe(0);
    // Written again since, or put in a third order.
    expect(heard([row("a", "third")], [row("a")], [row("a", "second")])).toBe(1);
    expect(heard([was[1], was[2], was[0]], was, [was[2], was[1], was[0]])).toBe(1);
  });

  it("counts a line written twice", () => {
    const lines = (now: string[], before: string[], saved: string[]) =>
      putBackList(now, before, saved, (l) => l);
    expect(lines(["x", "mine"], ["x", "x"], ["x"])).toEqual(["x", "x", "mine"]);
    expect(lines(["a", "", "sent", "", "mine"], ["a"], ["a", "", "sent"])).toEqual([
      "a",
      "",
      "mine",
    ]);
  });

  it("leaves two items that share a name as the two they are", () => {
    const named = [row("1", "Latency"), row("2", "Latency"), row("3", "Errors")];
    const now = [...named.slice(0, 2), row("4", "Cost")];
    expect(putBackList(now, named, named.slice(0, 2), (r) => r.text)).toEqual([
      named[0],
      named[1],
      named[2],
      row("4", "Cost"),
    ]);
  });

  it("works on plain lines", () => {
    const lines = (now: string[], before: string[], saved: string[]) =>
      putBackList(now, before, saved, (l) => l);
    expect(lines(["one", "two", "mine"], ["one"], ["one", "two"])).toEqual(["one", "mine"]);
  });
});
