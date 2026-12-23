/**
 * The trend tests and forecasts read full weeks only: the week still running
 * looked like a fall every Monday.
 */

import { describe, expect, it } from "vitest";
import { fullWeeks, throughputWeeks } from "@/app/(tools)/kanban/flow-view";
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
