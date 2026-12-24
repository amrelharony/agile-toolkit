// @vitest-environment node
/**
 * lib/management-kit/merit.ts — Merit Money on one screen, nothing saved:
 * the round's set-up (2 to 20 people, 10 to 9,999 points, a unit of 4), the
 * slip line with a word or a symbol, the vote kit's own counting (every slip
 * gives out the whole amount), results only from 3 slips and in name order,
 * the pool split by largest remainders so the parts add up exactly, and the
 * Markdown with its credit.
 */

import { describe, expect, it, vi } from "vitest";
import {
  MERIT_DEFAULTS,
  centsText,
  emptyMeritTally,
  meritExampleState,
  meritMarkdown,
  meritResults,
  meritSheet,
  meritSlipLine,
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
