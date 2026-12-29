import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  bellPath,
  planBells,
  resultBells,
  shareOf,
  ticksOf,
} from "@/app/(tools)/ab-calculator/bell-math";
import { PlanBells, ResultBells } from "@/app/(tools)/ab-calculator/bells";
import { PlanFields } from "@/app/(tools)/ab-calculator/plan-fields";
import { ResultView } from "@/app/(tools)/ab-calculator/result-view";
import { PAGES, WeekPages } from "@/app/(tools)/ab-calculator/week-pages";
import { TooltipProvider } from "@/components/ui/tooltip";
import { analyzeConversion } from "@/lib/experiments/ab";
import {
  effectTable,
  emptyPlanDraft,
  readResult,
  validatePlan,
  type PlanDraft,
} from "@/lib/experiments/model";

const read = (a: [number, number], b: [number, number], direction?: "increase" | "decrease") =>
  analyzeConversion(
    { visitors: a[0], conversions: a[1] },
    { visitors: b[0], conversions: b[1] },
    { confidence: 0.95, sided: "two", direction }
  );

const parts = (container: HTMLElement) => {
  const bar = container.querySelector<HTMLElement>("[data-difference]")!;
  return { bar, left: parseFloat(bar.style.left), width: parseFloat(bar.style.width) };
};

describe("the result's two curves", () => {
  it("peak at each rate, and the difference starts from A's", () => {
    const r = read([4020, 402], [3980, 477]);
    const { a, b, scale } = resultBells(r);
    expect(a.at).toBeCloseTo(0.1);
    expect(b.at - a.at).toBeCloseTo(r.difference);
    const { container } = render(<ResultBells result={r} held={false} />);
    const { bar, left, width } = parts(container);
    const [dl, dh] = r.differenceInterval;
    expect(left / 100).toBeCloseTo(shareOf(scale, a.at + dl), 4);
    expect((left + width) / 100).toBeCloseTo(shareOf(scale, a.at + dh), 4);
    // The whole bar is past A's rate: a difference, and a better one.
    expect(left / 100).toBeGreaterThan(shareOf(scale, a.at));
    expect(bar).toHaveClass("bg-success");
  });

  it("paints a loss, a fall that was wanted and an unclear result by what they are", () => {
    const paint = (r: ReturnType<typeof read>, held = false) =>
      parts(render(<ResultBells result={r} held={held} />).container).bar.className;
    expect(paint(read([4020, 477], [3980, 402]))).toContain("bg-danger");
    expect(paint(read([4020, 477], [3980, 402], "decrease"))).toContain("bg-success");
    expect(paint(read([1000, 100], [1000, 104]))).toContain("bg-sub");
    // Too early, or the split is off: neither won nor lost.
    expect(paint(read([4020, 402], [3980, 477]), true)).toContain("bg-sub");
  });

  it.each([
    ["nobody converted", [4000, 0], [4000, 0]],
    ["everybody did", [50, 50], [50, 50]],
    ["one visitor each", [1, 0], [1, 1]],
    ["a billion visitors", [1e9, 2e6], [1e9, 2.4e6]],
  ] as const)("stays on the sheet with %s", (_, a, b) => {
    const r = read([...a], [...b]);
    const { container } = render(<ResultBells result={r} held={false} />);
    const { left, width } = parts(container);
    expect(left).toBeGreaterThanOrEqual(0);
    expect(left + width).toBeLessThanOrEqual(100);
    for (const path of Array.from(container.querySelectorAll("path"))) {
      expect(path.getAttribute("d")).not.toMatch(/NaN|Infinity/);
    }
  });
});

describe("the plan's two curves", () => {
  const plan = { confidence: 0.95, power: 0.8, sided: "two" as const };

  it("stand as far apart as confidence and power ask for", () => {
    const at = planBells(plan);
    expect(at.line).toBeCloseTo(1.96, 2);
    expect(at.other).toBeCloseTo(-1.96, 2);
    expect(at.b.at).toBeCloseTo(1.96 + 0.8416, 2);
    expect(planBells({ ...plan, confidence: 0.99, power: 0.9 }).b.at).toBeGreaterThan(at.b.at);
  });

  it("have one line for a one-sided plan, and change sides for a rate that should fall", () => {
    const at = planBells({ ...plan, sided: "one", direction: "decrease" });
    expect(at.line).toBeCloseTo(-1.645, 2);
    expect(at.other).toBeNull();
    expect(at.b.at).toBeLessThan(at.line);
    const { container } = render(<PlanBells {...plan} sided="one" direction="decrease" />);
    expect(container.textContent).toBe("ABConfidence 95%Power 80%");
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
  });
});

describe("the parts of a curve and its line", () => {
  const scale = { min: -4, max: 4 };
  const bell = { at: 0, left: 1, right: 1 };

  it("has its top at the value and nothing where there is nothing to draw", () => {
    const all = bellPath(bell, scale, { top: 10, base: 60 })!;
    expect(all.line).toContain("500 10");
    expect(bellPath(bell, scale, { from: 3, to: 3, top: 10, base: 60 })).toBeNull();
    expect(bellPath({ at: 0, left: 0, right: 0 }, scale, { top: 10, base: 60 })).toBeNull();
  });

  it("rules a handful of round places, zero among them when counted from a value", () => {
    const { at, step } = ticksOf({ min: 0.083, max: 0.147 }, 0.1005);
    expect(step).toBeCloseTo(0.01);
    expect(at.length).toBeLessThanOrEqual(8);
    expect(at.find((t) => t.n === 0)?.v).toBe(0.1005);
  });
});

describe("the calendar pages", () => {
  const days = (el: HTMLElement) => ({
    pages: el.querySelectorAll("[data-week]").length,
    needed: el.querySelectorAll('[data-day="needed"]').length,
  });

  it("paints the days until the sample is in, on whole weeks", () => {
    expect(days(render(<WeekPages days={10} weeks={2} />).container)).toEqual({
      pages: 2,
      needed: 10,
    });
    expect(days(render(<WeekPages days={7} weeks={1} />).container).needed).toBe(7);
  });

  it("stops at eight pages and says how many weeks more", () => {
    const { container } = render(<WeekPages days={288} weeks={42} />);
    expect(days(container)).toEqual({ pages: PAGES, needed: PAGES * 7 });
    expect(container).toHaveTextContent("+ 34 weeks");
  });
});

describe("the smallest effect each run could find", () => {
  const tubes = (over: Partial<PlanDraft>) => {
    const draft = {
      ...emptyPlanDraft(),
      baselinePct: "10",
      mde: "20",
      dailyTraffic: "800",
      ...over,
    };
    const checked = validatePlan(draft);
    if (!checked.ok) throw new Error("the plan can't be read");
    const { container } = render(
      <TooltipProvider>
        <PlanFields draft={draft} onChange={() => {}} showAll={false} />
      </TooltipProvider>
    );
    const rows = Array.from(container.querySelectorAll("tbody tr"));
    return {
      effects: effectTable(checked.values),
      shares: rows.map((r) => parseFloat(r.querySelector<HTMLElement>(".meter-fill")!.style.width)),
      planned: rows.map((r) =>
        parseFloat(r.querySelector<HTMLElement>("[data-planned]")!.style.left)
      ),
      found: rows.map((r) => r.querySelector("[data-found]") !== null),
    };
  };

  it("is a tube as long as the effect, on one scale with the planned change", () => {
    const { effects, shares, planned } = tubes({});
    const most = Math.max(...effects.map((e) => Math.abs(e.absolute!)), 0.02);
    effects.forEach((e, i) => {
      expect(shares[i]).toBeCloseTo((Math.abs(e.absolute!) / most) * 100, 3);
      // 20% of a rate of 10%: two points.
      expect(planned[i]).toBeCloseTo((0.02 / most) * 100, 3);
    });
    // The longer it runs, the finer it sees.
    expect([...shares].sort((a, b) => b - a)).toEqual(shares);
  });

  it("is ticked once: at the first run fine enough for the plan", () => {
    const { effects, found } = tubes({});
    const first = effects.findIndex((e) => Math.abs(e.absolute!) <= 0.02);
    expect(first).toBeGreaterThan(0);
    expect(found).toEqual(effects.map((_, i) => i === first));
    // No run in the table is long enough for a change this small.
    expect(tubes({ mde: "0.5" }).found).not.toContain(true);
  });

  it("measures a fall by its size", () => {
    const { effects, shares, found } = tubes({ direction: "decrease" });
    expect(effects.every((e) => e.absolute! < 0)).toBe(true);
    expect(Math.max(...shares)).toBeCloseTo(100, 3);
    expect(found.filter(Boolean)).toHaveLength(1);
  });
});

describe("the verdict's balance and the split bar", () => {
  const plan = (over: Partial<PlanDraft> = {}) => {
    const checked = validatePlan({ ...emptyPlanDraft(), baselinePct: "10", mde: "20", ...over });
    if (!checked.ok) throw new Error("the plan can't be read");
    return checked.values;
  };
  const show = (a: [number, number], b: [number, number], over?: Partial<PlanDraft>) => {
    const reading = readResult(plan(over), {
      a: { visitors: a[0], conversions: a[1] },
      b: { visitors: b[0], conversions: b[1] },
    })!;
    const { container } = render(<ResultView reading={reading} />);
    const split = container.querySelector<HTMLElement>("[data-split]")!;
    return {
      balance: container.querySelector("[data-ink]")!.getAttribute("data-ink"),
      cut: parseFloat(split.querySelector<HTMLElement>("[style*='width']")!.style.width),
      planned: parseFloat(split.querySelector<HTMLElement>("[style*='left']")!.style.left),
    };
  };

  it("tips to the version that did better, and is tied down while it can't be read", () => {
    const wins = show([4020, 402], [3980, 477]).balance;
    const loses = show([4020, 477], [3980, 402]).balance;
    const level = show([4000, 400], [4000, 404]).balance;
    const early = show([400, 40], [400, 60]).balance;
    expect(new Set([wins, loses, level, early]).size).toBe(4);
    // A fall that was wanted is B's win; a split far off is not read at all.
    expect(show([4020, 477], [3980, 402], { direction: "decrease" }).balance).toBe(wins);
    expect(show([6000, 600], [3980, 477]).balance).toBe(early);
  });

  it("cuts the bar where the visitors split, with a mark where they should have", () => {
    const even = show([4020, 402], [3980, 477]);
    expect(even.cut).toBeCloseTo(50.25, 2);
    expect(even.planned).toBe(50);
    const uneven = show([8000, 800], [2000, 240], { shareAPct: "80" });
    expect(uneven.cut).toBeCloseTo(80, 2);
    expect(uneven.planned).toBe(80);
  });
});
