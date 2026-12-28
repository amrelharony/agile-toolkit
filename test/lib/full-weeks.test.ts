/**
 * The trend tests and forecasts read full weeks only: the week still running
 * looked like a fall every Monday.
 */

import { describe, expect, it } from "vitest";
import { fullWeeks, throughputChartText, throughputWeeks } from "@/app/(tools)/kanban/flow-view";
import { analyseRisks } from "@/app/(tools)/risk-register/analysis";
import { mannKendall } from "@/lib/analytics/trend-test";
import { fullWeeksNewFlakies } from "@/lib/quality/flaky";
import type { FlakyTest, KanbanCard } from "@/lib/stores/workspace-types";

/** Monday morning. */
const NOW = new Date(2026, 5, 29, 9);
const iso = (daysAgo: number) => new Date(2026, 5, 29 - daysAgo, 8).toISOString();
const card = (daysAgo: number, k: number) =>
  ({
    id: `${daysAgo}-${k}`,
    title: "Card",
    column: "done",
    createdAt: iso(200),
    completedAt: iso(daysAgo),
  }) as KanbanCard;
/** `n` calendar days from `from`, as ISO days. */
const daysFrom = (from: Date, n: number) =>
  Array.from({ length: n }, (_, i) => {
    const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + i);
    const two = (x: number) => String(x).padStart(2, "0");
    return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  });
/** `counts` cards finished in each week back from last week, then today's. */
const cards = (counts: number[], today: number) => [
  ...counts.flatMap((c, i) =>
    Array.from({ length: c }, (_, k) => card(7 * (counts.length - i) - 2, k))
  ),
  ...Array.from({ length: today }, (_, k) => card(0, k)),
];

describe("full weeks", () => {
  it("leaves this week out, so a steady team isn't falling on Monday", () => {
    const list = cards([6, 5, 6, 5, 5, 4, 5], 1);
    // This week shows on the chart apart, as so far.
    expect(throughputWeeks(list, NOW).open?.value).toBe(1);
    const full = fullWeeks(list, NOW).map((w) => w.value);
    expect(full).toEqual([6, 5, 6, 5, 5, 4, 5]);
    expect(mannKendall([...full, 1]).significant).toBe(true);
    expect(mannKendall(full).significant).toBe(false);
  });

  it("counts the quiet weeks since the last finish", () => {
    expect(fullWeeks(cards([4, 4, 0, 0], 0), NOW).map((w) => w.value)).toEqual([4, 4, 0, 0]);
    expect(fullWeeks([], NOW)).toEqual([]);
  });

  it("leaves out the weeks the team mostly had off, and says so", () => {
    // Five cards a week, then the team is off 8 to 26 June: three weeks.
    const list = cards([5, 4, 6, 5, 0, 0, 0], 0);
    const off = { workingDays: [1, 2, 3, 4, 5], holidays: daysFrom(new Date(2026, 5, 8), 19) };
    expect(fullWeeks(list, NOW).map((w) => w.value)).toEqual([5, 4, 6, 5, 0, 0, 0]);
    expect(fullWeeks(list, NOW, off).map((w) => w.value)).toEqual([5, 4, 6, 5]);
    const { complete, open, off: left } = throughputWeeks(list, NOW, off);
    expect(left).toEqual({ weeks: 3, cards: 0 });
    expect(throughputChartText(complete, open, left).summary).toBe(
      "Cards finished per week stayed at 5 over 4 weeks; 20 cards finished in all, none this week yet. 3 weeks the team was mostly off aren't shown."
    );
    // A card somebody still finished in one of them counts in the total only.
    const one = throughputWeeks([...list, card(12, 9)], NOW, off);
    expect(throughputChartText(one.complete, one.open, one.off).summary).toMatch(
      /21 cards finished in all.* aren't shown, with 1 card finished\.$/
    );
    // One holiday in a week doesn't take the week out.
    const monday = { workingDays: [1, 2, 3, 4, 5], holidays: ["2026-06-08"] };
    expect(fullWeeks(list, NOW, monday)).toHaveLength(7);
    expect(throughputWeeks(list, NOW, monday).off).toBeUndefined();
  });

  it("does the same for new flaky tests", () => {
    const flaky = ["2026-06-02", "2026-06-10", "2026-06-29"].map(
      (firstSeenAt, i) =>
        ({ id: `${i}`, name: `t${i}`, status: "active", firstSeenAt }) as FlakyTest
    );
    expect(fullWeeksNewFlakies(flaky, "2026-06-29").map((w) => w.count)).toEqual([1, 1, 0, 0]);
    expect(fullWeeksNewFlakies(flaky.slice(2), "2026-06-29")).toEqual([]);
  });

  it("reads the risks raised over full weeks, and the open ones up to now", () => {
    const points = [3, 2, 3, 2, 3, 2, 0].map((raised, i) => ({
      period: `2026-W${20 + i}`,
      from: "",
      to: "",
      raised,
      open: i,
    }));
    expect(analyseRisks(points, points.slice(0, -1)).trend).toMatch(/^No clear trend/);
    expect(analyseRisks(points, points.slice(0, 5)).trend).toBeNull();
    expect(analyseRisks(points, points.slice(0, 5)).forecast).not.toBeNull();
  });
});
