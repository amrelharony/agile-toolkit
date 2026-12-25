import { describe, expect, it } from "vitest";
import { followList, itself, rowId } from "@/lib/utils/follow-list";

describe("followList", () => {
  it("keeps the ticks made here and takes the ones made elsewhere", () => {
    // Ticked "a" and unticked "b" here; elsewhere "c" was ticked and "d" unticked.
    expect(followList(["a", "d"], ["b", "d"], ["b", "d", "c"], itself).sort()).toEqual([
      "a",
      "c",
      "d",
    ]);
    expect(followList(["a", "d"], ["b", "d"], ["b"], itself)).toEqual(["a"]);
    // The same one ticked on both sides is there once.
    expect(followList(["a"], [], ["a", "b"], itself)).toEqual(["a", "b"]);
  });

  it("is the list as it is now while nothing was changed here", () => {
    expect(followList(["a", "b"], ["a", "b"], ["b", "A"], itself)).toEqual(["b", "A"]);
  });

  const row = (id: string, text: string, hard = "") => ({ id, text, hard });
  const was = [row("1", "Pay"), row("2", "Refund"), row("3", "Report")];

  it("follows rows field by field, by id", () => {
    const draft = [row("1", "Pay online"), was[1], was[2]];
    const now = [row("1", "Pay", "high"), row("2", "Refunds"), was[2]];
    expect(followList(draft, was, now, rowId)).toEqual([
      row("1", "Pay online", "high"),
      row("2", "Refunds"),
      was[2],
    ]);
  });

  it("takes rows added and removed elsewhere, and keeps what was done here", () => {
    // Here: 1 edited, 3 removed, 4 added. Elsewhere: 1 and 2 removed, 5 added.
    const draft = [row("1", "Pay online"), was[1], row("4", "Mine")];
    const now = [was[2], row("5", "Theirs")];
    const ids = followList(draft, was, now, rowId).map((r) => r.id);
    expect(ids).toContain("1");
    expect(ids).toContain("4");
    expect(ids).toContain("5");
    expect(ids).toHaveLength(3);
  });

  it("takes an order changed elsewhere, unless it was changed here too", () => {
    const now = [was[2], was[0], was[1]];
    const edited = [row("1", "Pay online"), was[1], was[2]];
    expect(followList(edited, was, now, rowId).map((r) => r.id)).toEqual(["3", "1", "2"]);
    const moved = [was[1], was[0], was[2]];
    expect(followList(moved, was, now, rowId).map((r) => r.id)).toEqual(["2", "1", "3"]);
  });
});
