import { describe, expect, it } from "vitest";
import {
  cardItems,
  itemPaces,
  paceText,
  stageExits,
  type FlowItem,
  type StageExit,
  type StageId,
} from "@/lib/flow";
import { card, local } from "./fixtures";

/** A card in Done that started on 1 July and went to Review and Done on these July days. */
const finished = (id: string, review: number, done: number, again?: [number, number]): FlowItem => {
  const d = (n: number) => local(`2026-07-${String(n).padStart(2, "0")}`, 12);
  return cardItems([
    card(id, {
      column: "done",
      startedAt: d(1),
      completedAt: d(done),
      history: [
        { column: "ready", from: "backlog", at: local("2026-06-30", 9) },
        { column: "in_progress", from: "ready", at: d(1) },
        { column: "review", from: "in_progress", at: d(review) },
        ...(again
          ? [
              { column: "in_progress" as const, from: "review" as const, at: d(again[0]) },
              { column: "review" as const, from: "in_progress" as const, at: d(again[1]) },
            ]
          : []),
        { column: "done", from: "review", at: d(done) },
      ],
    }),
  ])[0];
};
const age = (id: string, stage: string, ageDays: number) => ({
  id,
  kind: "card" as const,
  stage,
  ageDays,
});
const none = new Map<StageId, StageExit>();

describe("stageExits", () => {
  it("reads how old each item was when it left the stage, the start day as 1", () => {
    const items = [2, 2, 3, 3, 4].map((review, i) => finished(`c${i}`, review, review + 3));
    const exits = stageExits(items);
    expect(exits.get("in_progress")).toEqual({ stage: "in_progress", items: 5, p50: 3, p85: 4 });
    expect(exits.get("review")).toEqual({ stage: "review", items: 5, p50: 6, p85: 7 });
  });

  it("counts the last time an item left, when a review sent it back", () => {
    const items = Array.from({ length: 5 }, (_, i) => finished(`c${i}`, 2, 9, [4, 7]));
    expect(stageExits(items).get("in_progress")).toMatchObject({ p50: 7, p85: 7 });
  });

  it("reads only the items finished in the range given", () => {
    const early = [2, 2, 3, 3, 4].map((review, i) => finished(`e${i}`, review, review + 3));
    const late = [12, 13, 14, 15, 16].map((review, i) => finished(`l${i}`, review, 20));
    const items = [...early, ...late];
    expect(stageExits(items).get("in_progress")).toMatchObject({ items: 10, p85: 15 });
    expect(stageExits(items, { to: "2026-07-07" }).get("in_progress")).toMatchObject({
      items: 5,
      p85: 4,
    });
    expect(stageExits(items, { from: "2026-07-20" }).get("in_progress")).toMatchObject({
      items: 5,
      p85: 16,
    });
  });

  it("says nothing below five items, or with no moves recorded", () => {
    expect(stageExits([2, 3, 4, 5].map((r, i) => finished(`c${i}`, r, r + 1))).size).toBe(0);
    const stamped = cardItems(
      Array.from({ length: 6 }, (_, i) =>
        card(`s${i}`, {
          column: "done",
          createdAt: local("2026-06-30"),
          startedAt: local("2026-07-01"),
          completedAt: local("2026-07-04"),
        })
      )
    );
    expect(stageExits(stamped).size).toBe(0);
  });
});

describe("itemPaces", () => {
  // Ten finished items: 9 of 10 within 8 days.
  const finishedDays = [1, 1, 2, 2, 3, 3, 6, 7, 8, 20];

  it("the odds of making the SLE fall as an item ages", () => {
    const at = (ageDays: number) =>
      itemPaces([age("a", "in_progress", ageDays)], { finishedDays, sleDays: 8, exits: none }).get(
        "card:a"
      );
    expect(at(1)).toMatchObject({ chance: { made: 9, of: 10 }, missed: false });
    expect(at(4)).toMatchObject({ chance: { made: 3, of: 4 } });
    // Only two got to day 8: too few to say.
    expect(at(8)).toMatchObject({ chance: null, missed: false });
    // Past it: no, whatever the sample.
    expect(at(9)).toMatchObject({ chance: { made: 0, of: 1 }, missed: true });
    expect(at(40)).toMatchObject({ chance: { made: 0, of: 0 }, missed: true });
  });

  it("has no odds without an expectation", () => {
    const p = itemPaces([age("a", "review", 3)], { finishedDays, sleDays: null, exits: none });
    expect(p.get("card:a")).toEqual({ chance: null, missed: false, stage: null });
  });

  it("flags an item behind its stage while it is still inside the SLE", () => {
    const exits = new Map<StageId, StageExit>([
      ["in_progress", { stage: "in_progress", items: 9, p50: 2, p85: 3 }],
    ]);
    const read = (ageDays: number) =>
      itemPaces([age("a", "in_progress", ageDays)], { finishedDays, sleDays: 8, exits }).get(
        "card:a"
      )!;
    expect(paceText(read(2).stage)).toBe("Usual: half had left In progress by day 2");
    expect(paceText(read(3).stage)).toBe("Slower than half: 50% had left In progress by day 2");
    expect(read(4).missed).toBe(false);
    expect(paceText(read(4).stage)).toBe("Behind: 85% had left In progress by day 3");
    expect(paceText(null)).toBeNull();
  });
});
