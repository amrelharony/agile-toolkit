// @vitest-environment node
/**
 * lib/management-kit/merit.ts — Merit Money on one screen, nothing saved:
 * the round's set-up (2 to 20 people, 10 to 9,999 points, a unit of 4), the
 * slip line with a word or a symbol, the vote kit's own counting (every slip
 * gives out the whole amount), results only from 3 slips and in name order,
 * the pool split by largest remainders so the parts add up exactly, shares
 * that allow for a slip nobody handed in, and the Markdown with its credit.
 */

import { describe, expect, it, vi } from "vitest";
import {
  MERIT_DEFAULTS,
  centsText,
  emptyMeritTally,
  meritExampleState,
  meritMarkdown,
  meritPool,
  meritResults,
  meritSheet,
  meritSlipLine,
  meritSlipNote,
  meritTickLine,
  meritWriters,
  poolCents,
  poolProblem,
  poolReadAs,
  poolSplit,
  shareText,
  validateMeritRound,
} from "@/lib/management-kit/merit";
import { addAllocation, allocationCountProblem } from "@/lib/realtime/vote-room/allocation";
import { buildExample } from "@/app/(tools)/management-kit/example";

const ROUND = { recipients: ["Zoë", "ada", "Bilal"], budget: 100, unit: "pts" };

describe("setting up a round", () => {
  it("takes 2 to 20 people, once each, a whole budget of 10 to 9,999 and a short unit", () => {
    expect(
      validateMeritRound({ recipients: ["Ada", " ada ", "Bilal"], budget: "100", unit: "pts" })
    ).toEqual({ ok: true, values: { recipients: ["Ada", "Bilal"], budget: 100, unit: "pts" } });
    const bad = validateMeritRound({ recipients: ["Ada"], budget: "9", unit: "points" });
    expect(bad).toEqual({
      ok: false,
      errors: {
        recipients: "Add at least 2 people to share the points among.",
        budget: "Enter a whole number from 10 to 9,999.",
        unit: "Keep the unit to 4 characters.",
      },
    });
    expect(validateMeritRound({ recipients: ["A", "B"], budget: "12.5", unit: "" }).ok).toBe(false);
    expect(MERIT_DEFAULTS).toEqual({ budget: 100, unit: "pts" });
  });

  it("says the slip line with a word or a symbol", () => {
    expect(meritSlipLine({ budget: 100, unit: "pts" })).toBe(
      "Split 100 pts among your teammates. Leave yourself out."
    );
    expect(meritSlipLine({ budget: 100, unit: "$" })).toBe(
      "Split $100 among your teammates. Leave yourself out."
    );
  });

  it("is an allocation sheet every slip must spend in full, which the counting accepts", () => {
    const sheet = meritSheet(ROUND);
    expect(sheet).toMatchObject({ budget: 100, unit: "pts", spendAll: true });
    expect(sheet.items.map((x) => x.text)).toEqual(ROUND.recipients);
    expect(allocationCountProblem(sheet)).toBeNull();
    const t = emptyMeritTally(ROUND);
    expect(addAllocation(t, [50, 50, 0], sheet)).not.toBeNull();
    // A slip that doesn't give out the whole amount isn't counted.
    expect(addAllocation(t, [50, 40, 0], sheet)).toBeNull();
  });
});

describe("results", () => {
  const slips = [
    [0, 60, 40],
    [50, 0, 50],
    [30, 70, 0],
  ];
  const fold = (n: number) => {
    const sheet = meritSheet(ROUND);
    let t = emptyMeritTally(ROUND);
    for (const s of slips.slice(0, n)) t = addAllocation(t, s, sheet)!;
    return t;
  };

  it("shows nothing before 3 slips", () => {
    expect(meritResults(ROUND, fold(2))).toBeNull();
  });

  it("gives each person's points and share in name order, never by points", () => {
    const results = meritResults(ROUND, fold(3))!;
    expect(results.map((r) => r.name)).toEqual(["ada", "Bilal", "Zoë"]);
    expect(results.map((r) => r.points)).toEqual([130, 90, 80]);
    expect(results.reduce((a, r) => a + r.share, 0)).toBeCloseTo(1);
    expect(shareText(results[0].share)).toBe("43%");
  });
});

describe("the pool", () => {
  it("splits by the points with largest remainders, adding up to the cent", () => {
    expect(poolSplit([1, 1, 1], 100)).toEqual([34, 33, 33]);
    const parts = poolSplit([130, 90, 80], 200_000);
    expect(parts.reduce((a, b) => a + b, 0)).toBe(200_000);
    expect(parts).toEqual([86_667, 60_000, 53_333]);
    // Exact at the largest pool and the most points the counting allows.
    const big = poolSplit([9_989_001, 1, 7], 100_000_000_000);
    expect(big.reduce((a, b) => a + b, 0)).toBe(100_000_000_000);
  });

  it("gives every part 0 when nobody has points", () => {
    expect(poolSplit([0, 0], 5_000)).toEqual([0, 0]);
  });

  it("reads a number with up to 2 decimals, at most a billion", () => {
    expect(poolProblem("")).toBeNull();
    expect(poolCents("2,000.5")).toBe(200_050);
    expect(poolCents("2000")).toBe(200_000);
    expect(poolProblem("12.345")).toBe("Enter a number, with at most 2 decimals.");
    expect(poolProblem("1000000001")).toBe("Enter at most 1,000,000,000.");
    expect(poolCents("abc")).toBeNull();
    expect(centsText(123_456_7)).toBe("12,345.67");
  });

  it("reads a decimal comma as the point, and says what a marked number was read as", () => {
    expect(poolCents("1000,50")).toBe(100_050);
    expect(poolCents("2,5")).toBe(250);
    expect(poolCents("1.000,50")).toBe(100_050);
    expect(poolProblem("2,5,5")).toBe("Enter a number, with at most 2 decimals.");
    expect(poolReadAs("1,234")).toBe("Read as 1,234.00.");
    expect(poolReadAs("1000,50")).toBe("Read as 1,000.50.");
    for (const plain of ["", "2000", "1000.5", "abc"]) expect(poolReadAs(plain), plain).toBeNull();
  });
});

describe("the Markdown and the example", () => {
  it("writes the totals in name order, the slip count, the pool and the credit", () => {
    const md = meritMarkdown(
      ROUND,
      [
        { name: "ada", points: 130, share: 130 / 300 },
        { name: "Bi|lal", points: 90, share: 0.3 },
      ],
      3,
      200_000,
      "Merit Money is a Management 3.0 practice."
    );
    expect(md).toContain("# Merit Money");
    expect(md).toContain(
      "Split 100 pts among your teammates. Leave yourself out. 3 slips counted."
    );
    expect(md).toContain("| Person | Points | Share | Of the pool |");
    expect(md).toContain("| ada | 130 pts | 43% |");
    expect(md).toContain("Bi\\|lal");
    expect(md).toContain("Pool: 2,000.00, split by the points.");
    expect(md.trim().endsWith("Merit Money is a Management 3.0 practice.")).toBe(true);
  });

  it("titles the Markdown with the practice's name, so a fallback rename reaches it", async () => {
    vi.resetModules();
    vi.doMock("@/lib/management-kit/credit", async (importOriginal) => {
      const actual = await importOriginal<typeof import("@/lib/management-kit/credit")>();
      return { ...actual, PRACTICE_NAMES: { ...actual.PRACTICE_NAMES, merit: "Peer points" } };
    });
    try {
      const renamed = await import("@/lib/management-kit/merit");
      const md = renamed.meritMarkdown(ROUND, [], 3, null, "Peer points credit.");
      expect(md.startsWith("# Peer points\n")).toBe(true);
      expect(md).not.toContain("Merit Money");
      expect(renamed.meritSheet(ROUND).title).toBe("Peer points");
    } finally {
      vi.doUnmock("@/lib/management-kit/credit");
      vi.resetModules();
    }
  });

  it("counts the example's four slips of 100 into totals of 400, showing", () => {
    const ex = buildExample().merit;
    const state = meritExampleState(ex);
    expect(state).toMatchObject({ example: true, shown: true, pool: "2000" });
    expect(state.tally?.ballots).toBe(4);
    expect(state.tally?.totals.reduce((a, b) => a + b, 0)).toBe(400);
    const results = meritResults(state.round!, state.tally!)!;
    expect(results.map((r) => r.name)).toEqual([...ex.recipients].sort());
  });
});

// A slip leaves its writer out, so whoever handed none in could be named on
// one slip more than the rest: with the same praise for everybody, Eli got 25%
// of the points and 250.00 of a pool of 1,000.00, and the four writers 187.50.
describe("fewer slips than people", () => {
  const TEAM = ["Ana", "Ben", "Cleo", "Dev", "Eli"];
  const round = { recipients: TEAM, budget: 100, unit: "pts" };
  const sheet = meritSheet(round);
  /** Each slip gives everyone but its writer the same 25 points. */
  const equal = TEAM.map((_, w) => TEAM.map((__, i) => (i === w ? 0 : 25)));
  const uneven = [
    [0, 40, 30, 20, 10],
    [40, 0, 20, 20, 20],
    [30, 30, 0, 30, 10],
    [50, 20, 20, 0, 10],
    [30, 30, 20, 20, 0],
  ];
  const tallyOf = (slips: number[][]) =>
    slips.reduce((t, s) => addAllocation(t, s, sheet)!, emptyMeritTally(round));
  /** The points, the shares and the pool's parts of 1,000.00, as the page shows them. */
  const shown = (slips: number[][], ticked: string[]) => {
    const results = meritResults(round, tallyOf(slips), ticked);
    if (!results) return null;
    const pool = meritPool(round, results, slips.length, 100_000, ticked);
    return {
      points: results.map((r) => r.points),
      shares: results.map((r) => shareText(r.share)),
      pool: pool?.map(centsText) ?? null,
    };
  };
  const EVEN = Array(5).fill("20%");
  const EVEN_POOL = Array(5).fill("200.00");

  it.each<[string, number, number[]]>([
    ["everyone's slip", 5, [100, 100, 100, 100, 100]],
    ["four slips of five", 4, [75, 75, 75, 75, 100]],
    ["three slips of five", 3, [50, 50, 50, 75, 75]],
  ])("gives equal praise equal shares with %s, and shows the points as given", (_, n, points) => {
    expect(shown(equal.slice(0, n), TEAM.slice(0, n))).toEqual({
      points,
      shares: EVEN,
      pool: EVEN_POOL,
    });
  });

  it("changes nothing about a round everyone handed a slip in", () => {
    const results = meritResults(round, tallyOf(uneven))!;
    expect(results.map((r) => r.points)).toEqual([150, 120, 90, 90, 50]);
    expect(results.map((r) => r.share)).toEqual([0.3, 0.24, 0.18, 0.18, 0.1]);
    const parts = meritPool(round, results, 5, 99_999, [])!;
    expect(parts).toEqual(
      poolSplit(
        results.map((r) => r.points),
        99_999
      )
    );
    expect(meritSlipNote(round, 5, [])).toBeNull();
  });

  it("puts a missing slip's round close to the full one, the parts still adding up", () => {
    const ticked = TEAM.slice(0, 4);
    const results = meritResults(round, tallyOf(uneven.slice(0, 4)), ticked)!;
    // Eli gets 10% of the full round; the points alone gave 12.5% for handing nothing in.
    expect(results.find((r) => r.name === "Eli")!.share).toBeCloseTo(0.097, 3);
    expect(results.reduce((a, r) => a + r.share, 0)).toBeCloseTo(1);
    const parts = meritPool(round, results, 4, 100_000, ticked)!;
    expect(parts.reduce((a, b) => a + b, 0)).toBe(100_000);
  });

  it("holds the pool back until as many people are ticked as there are slips", () => {
    for (const ticked of [[], TEAM.slice(0, 3), TEAM, ["Ana", "Ben", "Cleo", "Zed"]]) {
      expect(meritWriters(round, 4, ticked), ticked.join()).toBeNull();
      expect(shown(equal.slice(0, 4), ticked), ticked.join()).toEqual({
        points: [75, 75, 75, 75, 100],
        shares: ["19%", "19%", "19%", "19%", "25%"],
        pool: null,
      });
      expect(meritSlipNote(round, 4, ticked), ticked.join()).toBe(
        "4 slips for 5 people. The share of anyone who didn't hand one in reads high: all 4 slips could name them, and only 3 could name anybody else."
      );
    }
    expect(meritSlipNote(round, 4, TEAM.slice(0, 4))).toBe(
      "4 of 5 people handed in a slip. Each share goes by the points per slip that could name the person: 3 slips for someone who wrote one, 4 for someone who didn't."
    );
  });

  it("says how many are left to tick", () => {
    expect([0, 2, 4, 5].map((n) => meritTickLine(4, n))).toEqual([
      "Tick the 4 who did, and the shares and the pool allow for it.",
      "2 ticked, 2 more to tick.",
      "4 ticked. The shares and the pool now allow for it.",
      "5 ticked, but there were 4 slips: untick 1.",
    ]);
  });

  it("still shows nothing under 3 slips, and asks nothing when more slips than people came in", () => {
    expect(shown(equal.slice(0, 2), TEAM.slice(0, 2))).toBeNull();
    expect(meritSlipNote(round, 6, [])).toBeNull();
    expect(meritWriters(round, 6, [])).toEqual([true, true, true, true, true]);
  });

  it("says it in the Markdown too, and never who handed one in", () => {
    const ticked = TEAM.slice(0, 4);
    const tally = tallyOf(equal.slice(0, 4));
    const known = meritMarkdown(
      round,
      meritResults(round, tally, ticked)!,
      4,
      100_000,
      "Credit.",
      ticked
    );
    expect(known).toContain("4 of 5 people handed in a slip. Each share goes by the points");
    expect(known).toContain("| Ana | 20% | 200.00 |");
    expect(known).toContain("| Eli | 20% | 200.00 |");
    expect(known).toContain("Pool: 1,000.00, split by the shares.");
    const unknown = meritMarkdown(round, meritResults(round, tally)!, 4, 100_000, "Credit.");
    expect(unknown).toContain("4 slips for 5 people. The share of anyone who didn't hand one in");
    expect(unknown).toContain("| Person | Points | Share |\n|---|---:|---:|\n");
    expect(unknown).toContain("| Eli | 100 pts | 25% |");
    expect(unknown).toContain("Pool: 1,000.00, not split: who handed in a slip wasn't ticked.");
    // The names are only in the table, the ticks nowhere.
    for (const md of [known, unknown]) expect(md.match(/Ana/g)).toHaveLength(1);
  });

  // "| Dev | 75 pts | 20% | 198.02 |" over "| Eli | 85 pts | 17% | 168.32 |":
  // more points and a smaller share, so Eli handed none in.
  it("leaves the points out of the Markdown once the shares allow for a missing slip", () => {
    const slips = [
      [0, 30, 20, 25, 25],
      [35, 0, 25, 20, 20],
      [25, 25, 0, 30, 20],
      [20, 40, 20, 0, 20],
    ];
    const ticked = TEAM.slice(0, 4);
    const results = meritResults(round, tallyOf(slips), ticked)!;
    expect(results.map((r) => r.points)).toEqual([80, 95, 65, 75, 85]);
    for (const pool of [100_000, null]) {
      const md = meritMarkdown(round, results, 4, pool, "Credit.", ticked);
      expect(md).toContain(
        "4 for someone who didn't. The points are left out here: beside these shares they would show who didn't."
      );
      expect(md).toContain(
        pool
          ? "| Person | Share | Of the pool |\n|---|---:|---:|\n"
          : "| Person | Share |\n|---|---:|\n"
      );
      expect(md).toContain(pool ? "| Eli | 17% | 168.32 |" : "| Eli | 17% |");
      expect(md).not.toMatch(/\| (65|75|80|85|95) pts/);
    }
    // Everyone's slip in: nobody to show, so the points stay.
    const all = meritMarkdown(round, meritResults(round, tallyOf(equal))!, 5, 100_000, "Credit.");
    expect(all).toContain("| Eli | 100 pts | 20% | 200.00 |");
  });
});
