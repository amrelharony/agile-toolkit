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
    expect(back([row("c")], was, saved)).toEqual([row("c"), row("b")]);
    expect(back([row("b", "back already"), ...saved], was, saved).map((r) => r.id)).toEqual([
      "b",
      "a",
      "c",
    ]);
  });

  it("works on plain lines", () => {
    const lines = (now: string[], before: string[], saved: string[]) =>
      putBackList(now, before, saved, (l) => l);
    expect(lines(["one", "two", "mine"], ["one"], ["one", "two"])).toEqual(["one", "mine"]);
  });
});
