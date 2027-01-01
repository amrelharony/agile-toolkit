import { describe, it, expect } from "vitest";
import { effectiveScope, chanceWithin, simulateRelease } from "@/lib/sprints/release-forecast";
import { itemsAfterChange } from "@/lib/sprints/throughput-forecast";
import { readJiraCsv } from "@/lib/jira/csv-export";
import { sprintLength, DEFAULT_CADENCE } from "@/lib/sprints/cadence";
import { effectiveHours } from "@/lib/sprints/capacity";
import { storyProgress } from "@/lib/sprints/progress";
import { planCsv, planToMarkdown } from "@/app/(tools)/sprint-planning/markdown";
import { storyCounts } from "@/app/(tools)/sprint/view";
import { openUnpointed } from "@/lib/sprints/burn";
import type { Story, Sprint } from "@/lib/stores/workspace-types";

describe("values shared by planning and reports", () => {
  it("forecasts equivalent scopes identically without losing a fraction at the cutoff", () => {
    const points = effectiveScope(7, 15)!;
    expect(points).toBe(8.05);
    expect(points).toBe(effectiveScope(8.05, 0));
    const history = Array(10).fill(8);
    const runs = simulateRelease(points, history)!;
    expect(runs.p85).toBe(2);
    expect(chanceWithin(runs, 1)).toBe(0);
    expect(chanceWithin(simulateRelease(8, history)!, 1)).toBe(1);
    expect(itemsAfterChange(50, 15)).toBe(58);
    expect(itemsAfterChange(50, 15)).toBe(itemsAfterChange(57.5, 0));
  });

  it("rejects the entire file with the opening line of an unclosed field", () => {
    const head = "Issue key,Summary,Story Points,Description\r\n";
    const broken = 'CSV-1,Login,3,"Incomplete note\r\nCSV-2,Reset password,5,Add tests';
    const read = readJiraCsv(head + broken);
    expect(read.issues).toEqual([]);
    expect(read.problem).toMatch(/quote.*line 2/i);
    const ok = readJiraCsv(head + broken.replace("note", 'note, with a\r\nsecond ""line"""'));
    expect(ok.problem).toBeNull();
    expect(ok.issues).toHaveLength(2);
  });

  it.each([
    [
      "2027-01-04",
      "2027-01-08",
      ["2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07", "2027-01-08"],
    ],
    ["2027-01-09", "2027-01-10", []],
  ] as const)("doesn't invent a day off the calendar for %s", (startDate, endDate, holidays) => {
    const { workingDays } = sprintLength(
      { startDate, endDate },
      { ...DEFAULT_CADENCE, holidays: [...holidays] }
    );
    expect(workingDays).toBe(0);
    expect(
      effectiveHours(
        { availability: 100, daysOff: 0 },
        { sprintDays: workingDays, focusFactor: 0.8, hoursPerDay: 8, ceremonyOverhead: 15 }
      )
    ).toBe(0);
  });

  const sprint: Sprint = {
    id: "one",
    name: "One",
    startDate: "2027-01-04",
    endDate: "2027-01-18",
    status: "completed",
    pointsCompleted: 3,
    pointsPlanned: 8,
  };
  const story: Story = { id: "first", title: "First", points: 3, status: "done", sprintId: "one" };
  it("exports the original commitment even with every unfinished story carried out", () => {
    for (const stories of [[story], []]) {
      const md = planToMarkdown({
        sprint,
        stories,
        capacityHours: null,
        targetPoints: null,
        averageVelocity: null,
      });
      expect(md).toContain("**Commitment:** 8 points");
      expect(md).toContain("**Completed:** 3 points");
      expect(md).toContain("**Still assigned:** " + (stories.length ? 3 : 0));
    }
  });
  it("keeps zero and quarter-point estimates distinct from blanks across the board, cockpit and files", () => {
    const rows: Story[] = [
      { ...story, points: 0.25 },
      { ...story, id: "zero", title: "Zero", points: 0, status: "todo" },
      { ...story, id: "blank", points: undefined, status: "todo" },
    ];
    expect(storyProgress(rows, sprint.id)).toMatchObject({
      scope: 0.25,
      done: 0.25,
      unestimated: 1,
    });
    expect(storyCounts(rows).unestimated).toBe(1);
    expect(openUnpointed(rows, sprint.id)).toBe(1);
    expect(planCsv(rows).rows.map((r) => r[1])).toEqual([0.25, 0, ""]);
    expect(
      planToMarkdown({
        sprint: { ...sprint, status: "planned" },
        stories: rows,
        capacityHours: null,
        targetPoints: 0.25,
        averageVelocity: null,
      })
    ).toContain("| Zero | 0 |");
  });
});
