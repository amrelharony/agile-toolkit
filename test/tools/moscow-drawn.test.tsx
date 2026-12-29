import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MustBudgetPanel } from "@/app/(tools)/moscow/budget-panel";
import { budgetOf, effortScale, effortShare, planParts } from "@/app/(tools)/moscow/budget";
import { methodRow } from "@/lib/prioritization/binding";
import { rankMethodRows } from "@/lib/prioritization/rank";
import type { MoscowBucket } from "@/lib/prioritization/methods/moscow";
import type { BacklogItem } from "@/lib/stores/workspace-types";

/** MoSCoW's drawn parts: an item's effort bar and the plan as one tube, each as long as its points. */

const rowsOf = (list: [MoscowBucket, number?][], items: BacklogItem[] = []) =>
  rankMethodRows(
    "moscow",
    list.map(([bucket, effort], i) => ({
      ...methodRow({
        id: `r${i}`,
        framework: "moscow",
        title: `Item ${i}`,
        values: { bucket, effort },
        now: "2026-10-20T09:00:00.000Z",
      }),
      ...(items[i] ? { backlogItemId: items[i].id } : {}),
    })),
    items
  );

describe("MoSCoW's effort bars", () => {
  it("are as long as the effort beside the biggest one, a Won't among them", () => {
    const rows = rowsOf([["must", 4], ["should", 2], ["wont", 8], ["could"], ["could", 0]]);
    const on = effortScale(rows, []);
    expect(on).toEqual({ scale: "effort", biggest: 8 });
    const share = (effort: number | null, jobSize: number | null = null) =>
      effortShare({ effort, jobSize }, on);
    expect([share(4), share(2), share(8), share(0)]).toEqual([50, 25, 100, 0]);
    // No size at all is dashed; a size on the other scale only is left out.
    expect(share(null)).toBe("none");
    expect(share(null, 13)).toBeNull();
  });

  it("have nothing to stand against while nothing is sized", () => {
    const on = effortScale(rowsOf([["must"], ["should"]]), []);
    expect(on.biggest).toBe(0);
    expect(effortShare({ effort: null, jobSize: null }, on)).toBe("none");
  });
});

describe("MoSCoW's budget tube", () => {
  const draw = (list: [MoscowBucket, number?][]) => {
    const { container, unmount } = render(<MustBudgetPanel rows={rowsOf(list)} />);
    const meter = screen.queryByRole("meter") as HTMLElement | null;
    const width = (part: string) =>
      container.querySelector<HTMLElement>(`[data-part="${part}"]`)?.style.width;
    const seen = {
      must: meter?.style.width,
      should: width("should"),
      could: width("could"),
      over: container.querySelector<SVGElement>("[data-over-limit]")?.style.width,
    };
    unmount();
    return seen;
  };

  it("holds the plan's three parts, and leaves the Won'ts out", () => {
    expect(
      draw([
        ["must", 5],
        ["should", 3],
        ["could", 2],
        ["wont", 90],
      ])
    ).toEqual({ must: "50%", should: "30%", could: "20%", over: undefined });
  });

  it("hatches what the Musts take past the flag, and nothing at the limit", () => {
    // 80% of the plan: the last quarter of the Musts' part lies past 60%.
    const over = draw([
      ["must", 8],
      ["should", 1],
      ["could", 1],
    ]);
    expect(parseFloat(over.over ?? "")).toBeCloseTo(25, 6);
    expect(
      draw([
        ["must", 6],
        ["should", 3],
        ["could", 1],
      ]).over
    ).toBeUndefined();
  });

  it("draws no part for a bucket without effort", () => {
    const only = draw([
      ["must", 5],
      ["must", 3],
      ["must", 2],
    ]);
    expect(only).toMatchObject({ must: "100%", should: undefined, could: undefined });
  });

  it("adds the parts up as the budget does", () => {
    const rows = rowsOf([["must", 5], ["should", 3], ["could"], ["could", 4]]);
    const budget = budgetOf(rows, []);
    const parts = planParts(rows, [], budget);
    expect(parts.map((p) => p.effort)).toEqual([5, 3, 4]);
    expect(parts.reduce((n, p) => n + p.effort, 0)).toBe(budget.plannedEffort);
    expect(parts.reduce((n, p) => n + p.share, 0)).toBeCloseTo(100, 9);
  });
});
