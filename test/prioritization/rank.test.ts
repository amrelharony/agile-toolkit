import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { BacklogItem, PrioritizationItem } from "@/lib/stores/workspace-types";
import { consensusPlaces } from "@/app/(tools)/prioritizer/order";
import { DISAGREE_SPREAD as PAGE_SPREAD } from "@/app/(tools)/prioritizer/verdict";
import {
  DISAGREE_SPREAD,
  bordaConsensus,
  consensusMethods,
  decidedOrder,
  rankByMethod,
  rankMethodRows,
  ranksFromOrder,
} from "@/lib/prioritization/rank";

/**
 * Ranking: one method's normalised rank with tied places averaged, the
 * Borda consensus across methods (ties, unscored items, coverage and
 * spread), the backlog's decided order, and a method tool's ranked rows.
 */

const STAMP = "2026-10-26T09:00:00.000Z";
const item = (id: string, patch: Partial<BacklogItem> = {}): BacklogItem => ({
  id,
  name: id.toUpperCase(),
  updatedAt: STAMP,
  ...patch,
});
const wsjf = (bv: number, size: number) => ({
  businessValue: bv,
  timeCriticality: 1,
  riskReduction: 1,
  jobSize: size,
});
const rice = (reach: number) => ({ reach, impact: 1, confidence: 100, effort: 1 });

describe("rankByMethod", () => {
  it("normalises 1 for the top to 0 for the bottom, ties sharing the average place", () => {
    const items = [
      item("a", wsjf(8, 1)), // 10
      item("b", wsjf(3, 1)), // 5
      item("c", wsjf(3, 1)), // 5 (tie)
      item("d", wsjf(1, 1)), // 3
      item("e"), // not scored
    ];
    const r = rankByMethod(items, [], "wsjf")!;
    expect(r.n).toBe(4);
    expect(Object.fromEntries(r.position)).toEqual({ a: 1, b: 2.5, c: 2.5, d: 4 });
    expect(r.normalized.get("a")).toBe(1);
    expect(r.normalized.get("b")).toBe(0.5);
    expect(r.normalized.get("d")).toBe(0);
    expect(r.normalized.has("e")).toBe(false);
  });

  it("orders Cost of Delay as its page does: a date far off after the work before it", () => {
    const cod = (id: string, fields: PrioritizationItem["fields"]): PrioritizationItem => ({
      id: `cod-${id}`,
      framework: "cost-of-delay",
      title: id,
      fields,
      backlogItemId: id,
      updatedAt: STAMP,
    });
    const rows = [
      cod("date", {
        perWeekUsd: 5000,
        durationWeeks: 2,
        urgency: "fixed_date",
        fixedDate: "2027-10-25",
      }),
      cod("fix", { perWeekUsd: 50000, durationWeeks: 2, urgency: "standard" }),
      cod("same", { perWeekUsd: 50000, durationWeeks: 2, urgency: "standard" }),
    ];
    const items = [item("date"), item("fix"), item("same")];
    const places = (today: string) =>
      Object.fromEntries(rankByMethod(items, rows, "cost-of-delay", { today })!.position);
    // Equal CD3s still share their place.
    expect(places("2026-10-26")).toEqual({ fix: 1.5, same: 1.5, date: 3 });
    // Three weeks before it must land, it has to start.
    expect(places("2027-10-04")).toEqual({ date: 1, fix: 2.5, same: 2.5 });
    expect(
      rankMethodRows("cost-of-delay", rows, [], { today: "2026-10-26" }).map((r) => r.rank)
    ).toEqual([1, 1, 2]);
  });

  it("ranks nothing below 2 scored items", () => {
    expect(rankByMethod([item("a", wsjf(8, 1)), item("b")], [], "wsjf")).toBeNull();
    const { used, skipped } = consensusMethods([item("a", wsjf(8, 1)), item("b")], []);
    expect(used).toEqual([]);
    expect(skipped.find((s) => s.method === "wsjf")).toEqual({ method: "wsjf", n: 1 });
    expect(skipped.find((s) => s.method === "rice")).toEqual({ method: "rice", n: 0 });
  });

  it("ranks a categorical method by its buckets, ties averaged", () => {
    const items = [
      item("a", { moscow: "should" }),
      item("b", { moscow: "must" }),
      item("c", { moscow: "should" }),
    ];
    const r = rankByMethod(items, [], "moscow")!;
    expect(Object.fromEntries(r.position)).toEqual({ b: 1, a: 2.5, c: 2.5 });
  });

  it("ranks a method the backlog doesn't hold from the latest linked row", () => {
    const rows: PrioritizationItem[] = [
      {
        id: "i1",
        framework: "ice",
        title: "a",
        fields: { impact: 9, confidence: 9, ease: 9 },
        backlogItemId: "a",
        updatedAt: STAMP,
      },
      {
        id: "i2",
        framework: "ice",
        title: "b",
        fields: { impact: 2, confidence: 2, ease: 2 },
        backlogItemId: "b",
        updatedAt: STAMP,
      },
    ];
    const r = rankByMethod([item("a"), item("b")], rows, "ice")!;
    expect(Object.fromEntries(r.position)).toEqual({ a: 1, b: 2 });
  });
});

describe("bordaConsensus", () => {
  const items = [
    item("a", { ...wsjf(8, 1), ...rice(100) }), // WSJF 1st, RICE 3rd
    item("b", { ...wsjf(3, 1), ...rice(900) }), // WSJF 2nd, RICE 1st
    item("c", { ...wsjf(1, 1), ...rice(500) }), // WSJF 3rd, RICE 2nd
    item("d", { ...rice(500) }), // RICE only (ties c for 2nd)
    item("e"), // unscored
    item("f"), // unscored
  ];

  it("gives each item the share of its comparisons it wins, over the methods that scored it", () => {
    const rows = bordaConsensus(items, [], ["wsjf", "rice"]);
    const by = Object.fromEntries(rows.map((r) => [r.itemId, r]));
    // WSJF compares each of its 3 with 2 others, RICE each of its 4 with 3; c and d tie there.
    expect(by.a).toMatchObject({ borda: (2 + 0) / 5, coverage: 2, spread: 1 });
    expect(by.b).toMatchObject({ borda: (1 + 3) / 5, coverage: 2, spread: 0.5 });
    expect(by.c).toMatchObject({ borda: (0 + 1.5) / 5, coverage: 2, spread: 0.5 });
    expect(by.d).toMatchObject({ borda: 0.5, coverage: 1, spread: null });
    expect(by.b.perMethod).toEqual({ wsjf: 2, rice: 1 });
    expect(by.e).toEqual({ itemId: "e", borda: null, coverage: 0, spread: null, perMethod: {} });
  });

  it("orders by consensus, then coverage, then the current rank, then name; unscored last in stored order", () => {
    const rows = bordaConsensus(items, [], ["wsjf", "rice"]);
    expect(rows.map((r) => r.itemId)).toEqual(["b", "d", "a", "c", "e", "f"]);
    // Both win half of their comparisons: the one scored by both methods goes first.
    const tie = bordaConsensus(
      [
        item("one", rice(500)),
        item("both", { ...wsjf(3, 1), ...rice(500) }),
        item("top", { ...wsjf(8, 1), ...rice(900) }),
        item("low", { ...wsjf(1, 1), ...rice(100) }),
      ],
      [],
      ["wsjf", "rice"]
    );
    expect(tie.map((r) => [r.itemId, r.borda])).toEqual([
      ["top", 1],
      ["both", 0.5],
      ["one", 0.5],
      ["low", 0],
    ]);
    const ranked = [
      item("x", { ...rice(100), rank: 2 }),
      item("y", { ...rice(100), rank: 1 }),
      item("z", rice(50)),
    ];
    expect(bordaConsensus(ranked, [], ["rice"]).map((r) => r.itemId)).toEqual(["y", "x", "z"]);
  });

  it("ties items whose places average the same, whatever the float sum comes to", () => {
    // WSJF 1..6 as listed; RICE puts them 5th, 4th, 2nd, 6th, 3rd and 1st.
    // 1st + 5th, 2nd + 4th and 4th + 2nd are the same consensus (0.6).
    const six = [
      item("login", { ...wsjf(20, 1), ...rice(200), rank: 1 }),
      item("search", { ...wsjf(16, 1), ...rice(300), rank: 2 }),
      item("refund", { ...wsjf(12, 1), ...rice(600), rank: 3 }),
      item("export", { ...wsjf(8, 1), ...rice(500), rank: 4 }),
      item("push", { ...wsjf(4, 1), ...rice(400), rank: 5 }),
      item("theme", { ...wsjf(1, 1), ...rice(100), rank: 6 }),
    ];
    const rows = bordaConsensus(six, [], ["wsjf", "rice"]);
    const by = Object.fromEntries(rows.map((r) => [r.itemId, r]));
    expect(by.login.perMethod).toEqual({ wsjf: 1, rice: 5 });
    expect(by.search.perMethod).toEqual({ wsjf: 2, rice: 4 });
    expect(by.export.perMethod).toEqual({ wsjf: 4, rice: 2 });
    expect(by.search.borda).toBe(by.login.borda);
    expect(by.export.borda).toBe(by.login.borda);
    // A tie falls back to the saved order, and the page shows one shared place.
    expect(rows.map((r) => r.itemId).slice(0, 4)).toEqual(["refund", "login", "search", "export"]);
    expect(consensusPlaces(rows).map((p) => [p.row.itemId, p.place, p.tied])).toEqual([
      ["refund", 1, false],
      ["login", 2, true],
      ["search", 2, true],
      ["export", 2, true],
      ["push", 5, false],
      ["theme", 6, false],
    ]);
  });

  it("uses every hub method with 2 or more scored items by default", () => {
    const rows = bordaConsensus(items, []);
    expect(rows[0].itemId).toBe("b");
    expect(rows.slice(-2).map((r) => r.itemId)).toEqual(["e", "f"]);
  });
});

describe("the decided order", () => {
  it("puts ranked items first by rank, then the rest in stored order", () => {
    const list = [
      item("n1"),
      item("r3", { rank: 3 }),
      item("n2"),
      item("r1", { rank: 1 }),
      item("bad", { rank: 0 }),
    ];
    expect(decidedOrder(list).map((i) => i.id)).toEqual(["r1", "r3", "n1", "n2", "bad"]);
  });

  it("numbers an order 1..N, a repeated id keeping its first place", () => {
    expect(Object.fromEntries(ranksFromOrder(["b", "a", "b", "c"]))).toEqual({ b: 1, a: 2, c: 3 });
    expect(ranksFromOrder([]).size).toBe(0);
  });
});

describe("rankMethodRows", () => {
  const row = (
    id: string,
    fields: Record<string, number | string>,
    extra: Partial<PrioritizationItem> = {}
  ) =>
    ({
      id,
      framework: "rice",
      title: id,
      fields,
      updatedAt: STAMP,
      ...extra,
    }) as PrioritizationItem;

  it("dense-ranks scored rows, ties sharing a rank, unscored last in stored order", () => {
    const rows = [
      row("none", {}),
      row("low", { reach: 10, impact: 1, confidence: 100, effort: 1 }),
      row("top", { reach: 90, impact: 1, confidence: 100, effort: 1 }),
      row("tie", { reach: 90, impact: 1, confidencePct: 100, effort: 1 }),
      row("zero-effort", { reach: 90, impact: 1, confidence: 100, effort: 0 }),
    ];
    const ranked = rankMethodRows("rice", rows);
    expect(ranked.map((r) => [r.row.id, r.rank])).toEqual([
      ["top", 1],
      ["tie", 1],
      ["low", 2],
      ["none", null],
      ["zero-effort", null],
    ]);
  });

  it("ranks two rows with the same RICE score as a tie", () => {
    // Both are exactly 4.8: 15 × 2 × 80% ÷ 5 and 12 × 2 × 80% ÷ 4.
    const ranked = rankMethodRows("rice", [
      row("bank", { reach: 15, impact: 2, confidence: 80, effort: 5 }),
      row("audit", { reach: 12, impact: 2, confidence: 80, effort: 4 }),
    ]);
    expect(ranked.map((r) => [r.row.id, r.rank, r.result.score])).toEqual([
      ["bank", 1, 4.8],
      ["audit", 1, 4.8],
    ]);
    // Both are 150, but an effort of 1.1 has no exact float.
    const typed = rankMethodRows("rice", [
      row("a", { reach: 55, impact: 3, confidence: 100, effort: 1.1 }),
      row("b", { reach: 25, impact: 3, confidence: 100, effort: 0.5 }),
      row("c", { reach: 24, impact: 3, confidence: 100, effort: 0.5 }),
    ]);
    expect(typed.map((r) => [r.row.id, r.rank])).toEqual([
      ["a", 1],
      ["b", 1],
      ["c", 2],
    ]);
  });

  it("reads a linked row through to its item", () => {
    const rows = [
      row("linked", { reach: 1, impact: 1, confidence: 100, effort: 1 }, { backlogItemId: "b" }),
    ];
    const ranked = rankMethodRows("rice", rows, [item("b", rice(700))]);
    expect(ranked[0]).toMatchObject({ live: true, result: { score: 700 } });
    expect(rankMethodRows("rice", rows, [])[0]).toMatchObject({
      live: false,
      result: { score: 1 },
    });
  });
});

describe("DISAGREE_SPREAD", () => {
  const source = (file: string) => readFileSync(path.resolve(__dirname, "../../src", file), "utf8");

  it("is defined once, in rank: the hub's verdict and the agent read the same threshold", () => {
    expect(DISAGREE_SPREAD).toBe(0.5);
    expect(PAGE_SPREAD).toBe(DISAGREE_SPREAD);
    for (const file of ["app/(tools)/prioritizer/verdict.ts", "lib/actions/tools/prioritizer.ts"]) {
      expect(source(file)).not.toMatch(/DISAGREE_SPREAD\s*=/);
      expect(source(file)).toMatch(/DISAGREE_SPREAD,[^;]*from "@\/lib\/prioritization\/rank"/);
    }
  });
});
