import { describe, expect, it } from "vitest";
import type { BacklogItem, PrioritizationItem } from "@/lib/stores/workspace-types";
import { bordaConsensus, isWont, suggestedOrder } from "@/lib/prioritization/rank";
import { analyseOrder, orderVerdict } from "@/app/(tools)/prioritizer/verdict";
import { buildExample } from "@/app/(tools)/prioritizer/example";
import { importCandidates, importWonts, placedWonts } from "@/app/(tools)/sprint-planning/view";

/**
 * The order the Prioritizer suggests: a score that rests on one method no
 * longer beats the same place in four, a method with two items scored no
 * longer weighs as much as one with ten, MoSCoW's Musts go first and its
 * Won'ts stay out, here and in Sprint Planning's import.
 */

const STAMP = "2026-12-23T09:00:00.000Z";

type Moscow = BacklogItem["moscow"];
/** MoSCoW; WSJF value, time, risk, size; RICE reach, impact, confidence, effort; matrix effort. */
const scored = (
  id: string,
  name: string,
  moscow: Moscow,
  [businessValue, timeCriticality, riskReduction, jobSize]: number[],
  [reach, impact, confidence, effort]: number[],
  matrixEffort: number
): BacklogItem => ({
  id,
  name,
  moscow,
  businessValue,
  timeCriticality,
  riskReduction,
  jobSize,
  reach,
  impact,
  confidence,
  effort,
  matrixEffort,
  updatedAt: STAMP,
});

const consensusOf = (items: BacklogItem[], rows: PrioritizationItem[] = []) =>
  bordaConsensus(items, rows).map((c) => ({
    id: c.itemId,
    score: c.borda === null ? null : Math.round(c.borda * 1000) / 10,
    coverage: c.coverage,
  }));

describe("an idea scored in one method", () => {
  const items = [
    scored("fix", "Fix failing payments", "must", [20, 13, 8, 2], [9000, 3, 100, 1], 3),
    scored("guest", "Guest checkout", "must", [13, 8, 5, 3], [6000, 2, 80, 2], 4),
    scored("cards", "Saved cards", "should", [8, 5, 3, 5], [4000, 1, 80, 3], 5),
    scored("track", "Order tracking", "should", [5, 3, 2, 5], [3000, 1, 80, 4], 6),
    scored("wish", "Wish list", "could", [3, 2, 1, 8], [1000, 0.5, 50, 5], 7),
    { id: "dark", name: "Dark mode", businessValue: 20, matrixEffort: 1, updatedAt: STAMP },
  ];

  it("doesn't lead the ones every method puts near the top", () => {
    // It had 100 and led; the fix, first in WSJF and RICE, had 91.9.
    expect(consensusOf(items).slice(0, 2)).toEqual([
      { id: "fix", score: 91.2, coverage: 4 },
      { id: "dark", score: 82.4, coverage: 1 },
    ]);
  });

  it("is named when it still leads, with what to do", () => {
    const nameOf = (id: string) => items.find((i) => i.id === id)!.name;
    const agree = orderVerdict(analyseOrder(items, []), nameOf);
    expect(agree).not.toContain("score it in more");
    // With the clear winners gone, nothing scored in all four wins as often.
    const thin = analyseOrder(items.slice(3), []);
    expect(thin.consensus[0].itemId).toBe("dark");
    expect(orderVerdict(thin, nameOf)).toContain(
      "“Dark mode” leads on 1 of 4 methods, so score it in more before you use this order."
    );
  });
});

describe("a method with two items scored", () => {
  const ids = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"];
  // A is first in WSJF, RICE and the matrix and joint first in MoSCoW.
  const items = ids.map((id, n) =>
    scored(
      id,
      id.toUpperCase(),
      n < 3 ? "must" : n < 7 ? "should" : "could",
      [20, 20 - n, 1, 1 + n],
      [1000 - n * 90, 1, 100, 1],
      n + 1
    )
  );
  const ice = (id: string, impact: number, confidence: number, ease: number) =>
    ({
      id: `ice-${id}`,
      framework: "ice",
      title: id,
      fields: { impact, confidence, ease },
      backlogItemId: id,
      updatedAt: STAMP,
    }) as PrioritizationItem;

  it("doesn't weigh as much as one with ten", () => {
    expect(bordaConsensus(items, [])[0].itemId).toBe("a");
    // Only A and J are scored on ICE, and J wins: A went from 1st to 3rd.
    const [first] = bordaConsensus(items, [ice("a", 6, 6, 6), ice("j", 7, 7, 7)]);
    expect(first.itemId).toBe("a");
    // 9 + 9 + 9 + 8 of its 36 comparisons, and none of ICE's one.
    expect(first.borda).toBeCloseTo(35 / 37, 5);
  });

  it("changes nothing while every method scores every item", () => {
    const n = items.length;
    for (const row of bordaConsensus(items, [])) {
      const places = Object.values(row.perMethod) as number[];
      const average = places.reduce((s, p) => s + (n - p) / (n - 1), 0) / places.length;
      expect(row.borda).toBeCloseTo(average, 10);
    }
  });
});

describe("Musts and Won'ts", () => {
  const items = [
    scored("confetti", "Confetti after checkout", "wont", [13, 8, 5, 1], [9000, 1, 100, 0.5], 1),
    scored("cards", "Saved cards", "should", [8, 5, 3, 3], [6000, 1, 80, 1], 3),
    scored("track", "Order tracking", "should", [8, 3, 2, 5], [4000, 1, 80, 2], 5),
    scored("wish", "Wish list", "could", [5, 2, 1, 5], [2000, 1, 80, 2], 5),
    scored("law", "Delete-my-data request", "must", [3, 5, 8, 13], [50, 1, 100, 3], 7),
  ];

  it("puts the Must first and leaves the Won't out, whatever they score", () => {
    const consensus = bordaConsensus(items, []);
    // As votes: the Won't first, the legal duty joint last.
    expect(consensus[0].itemId).toBe("confetti");
    expect(suggestedOrder(consensus, items, [])).toEqual({
      ids: ["law", "cards", "track", "wish"],
      musts: ["law"],
      wonts: ["confetti"],
    });
  });

  it("can keep the Must at its place in the consensus; the Won't still stays out", () => {
    const consensus = bordaConsensus(items, []);
    const loose = suggestedOrder(consensus, items, [], { mustsFirst: false });
    expect(loose.ids.slice(0, 2)).toEqual(["cards", "track"]);
    expect(loose.ids).toContain("law");
    expect(loose.wonts).toEqual(["confetti"]);
  });

  it("decides nothing by MoSCoW once the team takes it out of the methods", () => {
    const consensus = bordaConsensus(items, [], ["wsjf", "rice", "value-effort"]);
    const free = suggestedOrder(consensus, items, [], { moscow: false });
    expect(free).toMatchObject({ musts: [], wonts: [] });
    expect(free.ids).toEqual(consensus.map((c) => c.itemId));
  });

  it("puts a Must no other method scored first too, and an unsorted, unscored item nowhere", () => {
    const only: BacklogItem[] = [
      { id: "m", name: "Must", moscow: "must", updatedAt: STAMP },
      { id: "n", name: "New", updatedAt: STAMP },
      ...items.slice(1, 3).map((i) => ({ ...i, moscow: undefined })),
    ];
    expect(suggestedOrder(bordaConsensus(only, []), only, []).ids).toEqual(["m", "cards", "track"]);
  });

  it("leaves the Won't out of Sprint Planning's import, until it has a place in the order", () => {
    expect(importCandidates(items, []).map((i) => i.id)).toEqual(["cards", "track", "wish", "law"]);
    expect(importWonts(items, []).map((i) => i.id)).toEqual(["confetti"]);
    const wanted = items.map((i) => (i.id === "confetti" ? { ...i, rank: 1 } : i));
    expect(importCandidates(wanted, [])[0].id).toBe("confetti");
    expect(importWonts(wanted, [])).toEqual([]);
    // Placed or not on purpose, the import can't tell: it is named.
    expect(placedWonts(importCandidates(wanted, []), []).map((i) => i.id)).toEqual(["confetti"]);
    expect(placedWonts(importCandidates(items, []), [])).toEqual([]);
  });

  it("reads a Won't an older item keeps only on its linked MoSCoW row", () => {
    // Saved before items held their own bucket: "should" was filled in for everyone.
    const item: BacklogItem = { id: "x", name: "X", moscow: "should" };
    const row = {
      id: "row",
      framework: "moscow",
      title: "X",
      fields: { bucket: "wont" },
      backlogItemId: "x",
      updatedAt: STAMP,
    } as PrioritizationItem;
    expect(isWont(item)).toBe(false);
    expect(isWont(item, [row])).toBe(true);
  });

  it("suggests the example's Musts first and leaves out its Won't", () => {
    const example = buildExample(STAMP);
    const { ids, musts, wonts } = suggestedOrder(bordaConsensus(example, []), example, []);
    const bucket = (id: string) => example.find((i) => i.id === id)!.moscow;
    expect(musts).toHaveLength(2);
    expect(ids.slice(0, 2)).toEqual(musts);
    expect(wonts.map(bucket)).toEqual(["wont"]);
    expect(ids.some((id) => wonts.includes(id))).toBe(false);
  });
});
