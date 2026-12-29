import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { saveHistory, newHistoryId } from "@/lib/work-history/apply";
import { historyRecords, planWorkHistory } from "@/lib/work-history/plan";
import { readWorkHistory } from "@/lib/work-history/read";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { boardRows, ageingRows, cycleStats } from "@/app/(tools)/cycle-time/helpers";
import { cycleTimeToMarkdown } from "@/app/(tools)/cycle-time/markdown";
import { saveVerifiedStart } from "@/app/(tools)/cycle-time/components/verify-start";
import { itemPaces } from "@/lib/flow/pace";
import { isCalendarDay } from "@/lib/utils/calendar-day";

const today = "2026-12-29";
const now = new Date(2026, 11, 29, 14);
const stories = () => useWorkspaceStore.getState().stories;
function load(name: "full" | "mixed") {
  const csv = readFileSync(`test/fixtures/flow/jira-${name}.csv`, "utf8");
  const plan = planWorkHistory(
    readWorkHistory(csv, { now }),
    { active: true, waiting: false, sprints: false },
    { stories: stories(), sprints: [], today, cadenceDays: 14 }
  );
  saveHistory(historyRecords(plan, "jira", newHistoryId, [], now.toISOString()));
  const rows = boardRows(stories(), []);
  const stats = cycleStats(rows);
  const ageing = ageingRows(stories(), [], today, stats.percentiles[85]);
  const markdown = cycleTimeToMarkdown({
    today,
    rows,
    stats,
    sources: new Set(["story"]),
    ageing,
    sle: { pct: 85, days: stats.percentiles[85] },
  });
  return { rows, stats, ageing, markdown };
}
describe("work history through Cycle Time and export", () => {
  beforeEach(() => useWorkspaceStore.setState({ stories: [], sprints: [] }));
  it.each(["full", "mixed"] as const)(
    "preserves all six completions with %s history",
    (variant) => {
      const { rows, stats, ageing, markdown } = load(variant);
      expect(rows.map((r) => r.days)).toEqual([3, 5, 7, 7, 4, 8]);
      expect(stats.percentiles[85]).toBe(8);
      expect(ageing).toHaveLength(1);
      expect(ageing.filter((a) => a.overP85)).toHaveLength(0);
      expect(markdown).toContain("Export a statement");
      if (variant === "full") {
        expect(ageing[0]).toMatchObject({ startedOn: "2026-12-23", ageDays: 7, overP85: false });
        expect(markdown).toContain("| 7 days | No");
      } else {
        expect(ageing[0]).toMatchObject({
          startedOn: null,
          ageDays: null,
          overP85: null,
          evidence: { basis: "arrival", date: "2026-12-20" },
        });
        expect(markdown).toContain("Age unknown");
        expect(markdown).not.toContain("| 10 days | Yes");
        expect(
          itemPaces(ageing, { finishedDays: rows.map((r) => r.days), sleDays: 8, exits: new Map() })
            .size
        ).toBe(0);
      }
    }
  );
  it("checks date bounds and prevents overwriting an intervening start", () => {
    const {
      ageing: [item],
    } = load("mixed");
    for (const date of ["", "2026-11-31", "2026-12-19", "2026-12-30"]) {
      expect(saveVerifiedStart(item, date, today)).toBeTruthy();
      expect(ageingRows(stories(), [], today, 8)[0].ageDays).toBeNull();
    }
    expect(saveVerifiedStart(item, "2026-12-23", today)).toBeNull();
    expect(saveVerifiedStart(item, "2026-12-26", today)).toContain("changed");
    expect(ageingRows(stories(), [], today, 8)[0]).toMatchObject({ ageDays: 7, overP85: false });
    expect(isCalendarDay("2024-02-29")).toBe(true);
    expect(isCalendarDay("2026-02-29")).toBe(false);
  });
});
