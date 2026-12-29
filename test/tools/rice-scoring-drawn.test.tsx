import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { RiceRowValues, riceScale, riceShare } from "@/app/(tools)/rice-scoring/rice-inputs";
import { RICE } from "@/lib/prioritization/methods";
import { RICE_CONFIDENCE_STEPS, RICE_IMPACT_STEPS } from "@/lib/prioritization/methods/rice";
import type { RankedRow } from "@/lib/prioritization/rank";
import type { PrioritizationItem } from "@/lib/stores/workspace-types";
import { RICE_ART } from "@/components/prioritization/rice-scoring-art";

/** RICE's drawn parts: the tubes that show a row's sum, and the pictures of its two scales. */

const row = (id: string, fields: Record<string, number | string>): RankedRow => {
  const values = RICE.read(fields);
  const item = { id, framework: "rice", title: id, fields, status: "scored" };
  return {
    row: { ...item, updatedAt: "2026-10-20T09:00:00.000Z" } as PrioritizationItem,
    values,
    result: RICE.evaluate(values),
    rank: null,
    extraPlaces: 0,
  } as RankedRow;
};

const filled = (ranked: RankedRow, rows: readonly RankedRow[]) => {
  const { container, unmount } = render(<RiceRowValues ranked={ranked} rows={rows} />);
  const out = Object.fromEntries(
    Array.from(container.querySelectorAll<HTMLElement>("[data-part]"), (el) => [
      el.dataset.part,
      el.style.width,
    ])
  );
  unmount();
  return out;
};

describe("a row's tubes", () => {
  const a = row("a", { reach: 2000, reachPeriod: "month", impact: 3, confidence: 50, effort: 12 });
  const b = row("b", {
    reach: 3000,
    reachPeriod: "quarter",
    impact: 0.25,
    confidence: 100,
    effort: 3,
  });

  it("measure reach per quarter, whatever period it was typed in", () => {
    const rows = [a, b];
    // 2,000 a month is 6,000 a quarter: the longest, though 3,000 is the larger number.
    expect(riceScale(rows)).toEqual({ reach: 6000, impact: 3, effort: 12 });
    expect(filled(a, rows)).toEqual({
      reach: "100%",
      impact: "100%",
      confidence: "50%",
      effort: "100%",
    });
    const second = filled(b, rows);
    expect(second.reach).toBe("50%");
    expect(parseFloat(second.impact)).toBeCloseTo(8.33, 1);
    expect(second.effort).toBe("25%");
  });

  it("stretch to a custom impact over the scale, and stay empty for what isn't there", () => {
    const custom = row("c", { reach: 0, impact: 6, confidence: 80, effort: 1 });
    const blank = row("d", {});
    const rows = [custom, blank];
    expect(riceScale(rows).impact).toBe(6);
    expect(filled(custom, rows)).toMatchObject({ reach: "0%", impact: "100%" });
    expect(filled(blank, rows)).toEqual({});
  });

  it("hold a share between nothing and all", () => {
    expect([riceShare(5, 10), riceShare(50, 10), riceShare(-1, 10), riceShare(0, 0)]).toEqual([
      50, 100, 0, 0,
    ]);
    expect(riceShare(undefined, 10)).toBeNull();
  });
});

it("has a picture for every step of both scales", () => {
  const steps = { impact: RICE_IMPACT_STEPS, confidence: RICE_CONFIDENCE_STEPS };
  for (const key of ["impact", "confidence"] as const)
    expect(Object.keys(RICE_ART[key].options ?? {}).sort()).toEqual(
      steps[key].map((s) => String(s.value)).sort()
    );
});
