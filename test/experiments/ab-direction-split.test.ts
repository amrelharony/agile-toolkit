// @vitest-environment node
/**
 * A rate that should fall, a split that isn't even, and a result read
 * against the change its plan looks for: the sample each needs, the side a
 * one-sided test takes, the words and who did better, the split checked
 * against the planned one, and what the plan form takes and stores.
 */

import { describe, expect, it } from "vitest";
import {
  analyzeConversion,
  detectableEffect,
  perVariantSize,
  resultSentence,
  sampleSizes,
  splitCheck,
  type ConversionPlan,
} from "@/lib/experiments/ab";
import {
  earlyLook,
  effectTable,
  emptyPlanDraft,
  planDraftFrom,
  planResult,
  readResult,
  tooEarlyText,
  validatePlan,
} from "@/lib/experiments/model";
import type { AbTestPlan } from "@/lib/stores/workspace-types";
import { createRng } from "@/lib/utils/random";

const plan = (over: Partial<AbTestPlan> = {}): AbTestPlan => ({
  baseline: 0.1,
  mde: 0.2,
  mdeMode: "relative",
  confidence: 0.95,
  power: 0.8,
  sided: "two",
  ...over,
});
const FALL = { direction: "decrease" } as const;
const counts = (av: number, ac: number, bv: number, bc: number) => ({
  a: { visitors: av, conversions: ac },
  b: { visitors: bv, conversions: bc },
});

/** A binomial count by its normal approximation: close enough at thousands of visitors. */
function draw(rng: () => number, n: number, p: number): number {
  const u = 1 - rng();
  const z = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
  return Math.min(n, Math.max(0, Math.round(n * p + z * Math.sqrt(n * p * (1 - p)))));
}
/** How often a test of these sizes and rates is significant. */
function power(sizes: { a: number; b: number }, p1: number, p2: number, p: ConversionPlan) {
  const rng = createRng("ab-power");
  let found = 0;
  for (let i = 0; i < 2000; i++) {
    const r = analyzeConversion(
      { visitors: sizes.a, conversions: draw(rng, sizes.a, p1) },
      { visitors: sizes.b, conversions: draw(rng, sizes.b, p2) },
      p
    );
    if (r.outcome === "better") found += 1;
  }
  return found / 2000;
}

describe("a rate that should fall", () => {
  it("is sized for the fall: 10% → 8% needs 3,213 a version, not the rise's 3,841", () => {
    expect(perVariantSize(plan(FALL))).toBe(3213);
    expect(perVariantSize(plan())).toBe(3841);
    expect(planResult(plan(FALL))?.treatment).toBeCloseTo(0.08, 12);
    expect(power({ a: 3213, b: 3213 }, 0.1, 0.08, plan(FALL))).toBeCloseTo(0.8, 1);
  });

  it("reads more drop-off as worse and less as better", () => {
    const worse = readResult(plan(FALL), counts(4000, 400, 4000, 480))!;
    expect(worse.analysis.outcome).toBe("worse");
    expect(worse.verdict).toBe(
      "B did worse than A: its rate is 2.0 points higher (95% interval +0.6 to +3.4 points; p = 0.0043), significant at 95% confidence."
    );
    const better = readResult(plan(FALL), counts(4000, 400, 4000, 320))!;
    expect(better.analysis.outcome).toBe("better");
    expect(better.verdict).toBe(
      "B did better than A: its rate is 2.0 points lower (95% interval −3.3 to −0.7 points; p = 0.0018), significant at 95% confidence."
    );
  });

  it("tests the side that helps on a one-sided plan", () => {
    const one = plan({ ...FALL, sided: "one" });
    const fell = readResult(one, counts(4000, 400, 4000, 320))!;
    expect(fell.analysis.p).toBeCloseTo(0.0009, 4);
    expect(fell.analysis.outcome).toBe("better");
    const rose = readResult(one, counts(4000, 400, 4000, 480))!;
    expect(rose.analysis.outcome).toBe("unclear");
    expect(rose.verdict).toMatch(/^B isn't shown to do better than A: \+2\.0 points/);
  });

  it("finds falls in the weeks table, as minus points", () => {
    const rows = effectTable({ ...plan(FALL), dailyTraffic: 800 });
    expect(rows.every((r) => (r.absolute as number) < 0 && (r.relative as number) < 0)).toBe(true);
    const d = detectableEffect(0.1, 3213, plan(FALL)) as number;
    expect(d).toBeCloseTo(0.02, 4);
  });

  it("says nothing new for a plan that doesn't say which way", () => {
    const c = counts(4000, 400, 4000, 480);
    expect(resultSentence(analyzeConversion(c.a, c.b, plan()))).toBe(
      "B converted better than A by 2.0 points (95% interval +0.6 to +3.4 points; p = 0.0043), significant at 95% confidence."
    );
  });
});

describe("an uneven split", () => {
  it("needs more people in all, each version its own", () => {
    const needs = sampleSizes(plan({ shareA: 0.8 }));
    expect(planResult(plan({ shareA: 0.8, dailyTraffic: 800 }))).toMatchObject({
      perVariant: 2353,
      needs: { a: 9412, b: 2353 },
      total: 11765,
      run: { days: 15, weeks: 3 },
    });
    expect(needs.a / needs.b).toBeCloseTo(4, 10);
    expect(power({ a: 9412, b: 2353 }, 0.1, 0.12, plan())).toBeCloseTo(0.8, 1);
    // An even share is the plain plan.
    expect(sampleSizes(plan({ shareA: 0.5 }))).toEqual(sampleSizes(plan()));
  });

  it("checks the visitors against the planned split, not an even one", () => {
    const eighty = plan({ shareA: 0.8 });
    const asPlanned = readResult(eighty, counts(16000, 1600, 4000, 480))!;
    expect(asPlanned.held).toBeNull();
    expect(asPlanned.unevenPlan).toBe("80/20");
    expect(readResult(plan(), counts(16000, 1600, 4000, 480))!.held).toBe("split");
    const off = readResult(eighty, counts(16000, 1600, 4600, 552))!;
    expect(off.held).toBe("split");
    expect(off.verdict).toMatch(/further from the planned 80\/20 split than chance would make it/);
    expect(
      splitCheck({ visitors: 16000, conversions: 0 }, { visitors: 4000, conversions: 0 }, 0.8)
    ).toMatchObject({ chiSquare: 0, p: 1, flagged: false });
  });

  it("names the version still short of its own sample", () => {
    const early = earlyLook(plan({ shareA: 0.8 }), counts(9500, 950, 2200, 260));
    expect(early).toEqual({ planned: 2353, smaller: 2200, met: false, version: "B" });
    expect(tooEarlyText(early)).toBe("Too early to call: B has 2,200 of the 2,353 it needs");
  });
});

describe("a broken split", () => {
  it("leaves no winner in what is read, whatever the numbers say", () => {
    const r = readResult(plan(), counts(5000, 500, 4500, 563))!;
    expect(r.held).toBe("split");
    expect(r.verdict).toBe(
      "Don't read this result yet: 5,000 against 4,500 visitors is further from an even split than chance would make it. Find the cause, then run it again."
    );
    expect(r.sentence).toBe("B − A: +2.5 points (95% interval +1.2 to +3.8 points; p = 0.00011).");
    expect(r.againstPlan).toBeNull();
    // Before "Too early to call": more visitors don't repair it.
    expect(readResult(plan(), counts(500, 50, 380, 47))!.held).toBe("split");
  });

  it("isn't raised by the ordinary wobble of a healthy test", () => {
    // p = 0.035: unlucky, not broken.
    expect(readResult(plan(), counts(10000, 1000, 10300, 1030))!.held).toBeNull();
    const rng = createRng("ab-split");
    let held = 0;
    for (let i = 0; i < 2000; i++) {
      const a = draw(rng, 10000, 0.5);
      if (readResult(plan(), counts(a, 0, 10000 - a, 0))!.held === "split") held += 1;
    }
    expect(held).toBeLessThan(10);
  });
});

describe("against the change the plan looks for", () => {
  const says = (c: ReturnType<typeof counts>, over: Partial<AbTestPlan> = {}) =>
    readResult(plan(over), c)!.againstPlan;

  it("tells a change ruled out from one still possible, and a real one that is small", () => {
    expect(says(counts(4000, 400, 4000, 430))).toBe(
      "The +2.0 points the plan looks for (20% of A's 10%) are still possible: this test can't rule them in or out."
    );
    expect(says(counts(10000, 1000, 10000, 1010))).toBe(
      "The +2.0 points the plan looks for (20% of A's 10%) are ruled out."
    );
    expect(says(counts(60000, 6000, 60000, 6300))).toBe(
      "Real, but smaller than the +2.0 points the plan looks for (20% of A's 10%)."
    );
    expect(says(counts(5000, 500, 5000, 650))).toBe(
      "Better, though it may be less than the +2.0 points the plan looks for (20% of A's 10%)."
    );
    // In points as they were planned, there is nothing to work out.
    expect(says(counts(5000, 500, 5000, 650), { mde: 0.02, mdeMode: "absolute" })).toBe(
      "Better, though it may be less than the +2.0 points the plan looks for."
    );
    // Nothing to add when all of the interval is past it.
    expect(says(counts(20000, 2000, 20000, 2900))).toBeNull();
  });

  it("takes a relative change from the rate A really had", () => {
    // Planned at 10%, A ran at 2%: +20% is 0.4 points, not 2.
    // The page says of what, as a hypothesis tied to the test may ask for another number.
    expect(says(counts(4000, 80, 4000, 96))).toMatch(
      /^The \+0\.4 points the plan looks for \(20% of A's 2%\) are still/
    );
    expect(says(counts(4000, 400, 4000, 320), FALL)).toMatch(/less than the −2\.0 points/);
  });

  it("waits for the sample, and needs a plan", () => {
    expect(says(counts(3000, 300, 3000, 390))).toBeNull();
    expect(readResult(null, counts(4000, 400, 4000, 430))!.againstPlan).toBeNull();
  });
});

describe("the plan form", () => {
  const typed = { ...emptyPlanDraft(), baselinePct: "10", mde: "20" };

  it("stores a fall and an uneven share, and reads them back", () => {
    const r = validatePlan({ ...typed, direction: "decrease", shareAPct: "80" });
    expect(r).toEqual({ ok: true, values: plan({ ...FALL, shareA: 0.8 }) });
    if (r.ok) {
      expect(planDraftFrom(r.values)).toMatchObject({ direction: "decrease", shareAPct: "80" });
    }
  });

  it("stores nothing for a rise and an even share, so plans look as they did", () => {
    expect(validatePlan({ ...typed, shareAPct: "50" })).toEqual({ ok: true, values: plan() });
    expect(validatePlan(typed)).toEqual({ ok: true, values: plan() });
  });

  it("refuses a fall to nothing, and a share that leaves a version empty", () => {
    const past = validatePlan({ ...typed, direction: "decrease", mde: "100" });
    expect(!past.ok && past.errors.mde).toBe(
      "That takes B's rate to 0% or below: pick a smaller change."
    );
    const pts = validatePlan({ ...typed, direction: "decrease", mde: "10", mdeMode: "absolute" });
    expect(!pts.ok && pts.errors.mde).toMatch(/0% or below/);
    for (const shareAPct of ["0", "100", "-5", "most"]) {
      const bad = validatePlan({ ...typed, shareAPct });
      expect(!bad.ok && bad.errors.shareAPct).toMatch(/^Enter a share from 1 to 99%/);
    }
  });
});
