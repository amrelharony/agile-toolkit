import { describe, expect, it } from "vitest";
import {
  historyRecords,
  planWorkHistory,
  type HistoryChoices,
  type PlanContext,
} from "@/lib/work-history/plan";
import { readWorkHistory } from "@/lib/work-history/read";
import { inferSprintLength, suggestSprintDates } from "@/lib/work-history/windows";
import { isoDayNumber } from "@/lib/sprints/calendar";
import { predictability, velocity } from "@/lib/sprints/metrics";
import { sprintTrends } from "@/lib/sprints/trends";
import { finishedItems, storyItems } from "@/lib/flow";
import type { Sprint, Story } from "@/lib/stores/workspace-types";

const now = new Date(2026, 11, 23, 10);
const AT = now.toISOString();
const today = "2026-12-23";
const CHOICES: HistoryChoices = { active: true, waiting: false, sprints: true };
const EMPTY: PlanContext = { stories: [], sprints: [], today, cadenceDays: 14 };

const HEAD =
  "Issue Type,Issue key,Summary,Status,Status Category,Status Category Changed,Resolution,Created,Resolved,Story Points,Sprint,Sprint";
const done = (key: string, day: string, points: number | "", ...sprints: string[]) =>
  `Story,${key},${key} title,Done,Done,${day} 16:00,Done,2026-08-01 09:00,${day} 16:00,${points},${sprints[0] ?? ""},${sprints[1] ?? ""}`;
const active = (key: string, since: string, sprint: string) =>
  `Story,${key},${key} title,In Progress,In Progress,${since} 09:00,,2026-08-01 09:00,,5,${sprint},`;
const file = (...rows: string[]) => readWorkHistory([HEAD, ...rows].join("\n"), { now });
/** Counted-up ids, so a record can be named. */
const ids = () => {
  let n = 0;
  return (kind: string) => `${kind}_${++n}`;
};

/** Three two-week sprints from Monday 2 November, finishing late as sprints do. */
const THREE = [
  done("A-1", "2026-11-06", 3, "Sprint 1"),
  done("A-2", "2026-11-12", 5, "Sprint 1"),
  done("A-3", "2026-11-13", 2, "Sprint 1"),
  done("A-4", "2026-11-19", 3, "Sprint 1", "Sprint 2"),
  done("A-5", "2026-11-26", 5, "Sprint 2"),
  done("A-6", "2026-11-27", 8, "Sprint 2"),
  done("A-7", "2026-12-03", 1, "Sprint 3"),
  done("A-8", "2026-12-10", 3, "Sprint 3"),
  done("A-9", "2026-12-11", 5, "Sprint 3"),
];

describe("sprint dates the file doesn't have", () => {
  const days = (...isos: string[]) => isos.map((d) => isoDayNumber(d) as number);

  it("works out a two-week rhythm and starts it on the Monday that holds the work", () => {
    const groups = [
      { name: "Sprint 1", doneDays: days("2026-11-06", "2026-11-12", "2026-11-13") },
      { name: "Sprint 2", doneDays: days("2026-11-19", "2026-11-26", "2026-11-27") },
      { name: "Sprint 3", doneDays: days("2026-12-03", "2026-12-10", "2026-12-11") },
    ];
    expect(inferSprintLength(groups, 7)).toBe(14);
    expect(Object.fromEntries(suggestSprintDates(groups, 14))).toEqual({
      "sprint 1": { start: "2026-11-02", end: "2026-11-15" },
      "sprint 2": { start: "2026-11-16", end: "2026-11-29" },
      "sprint 3": { start: "2026-11-30", end: "2026-12-13" },
    });
  });

  it("falls back to the team's own length with one sprint to go by", () => {
    expect(inferSprintLength([{ name: "S", doneDays: days("2026-11-06") }], 21)).toBe(21);
  });

  it("leaves a sprint with nothing finished without dates", () => {
    expect(suggestSprintDates([{ name: "S", doneDays: [] }], 14).size).toBe(0);
  });
});

describe("planWorkHistory", () => {
  it("counts every explicit same-day start across the shared flow reports", () => {
    const rows = readWorkHistory(
      [
        "Issue key,Title,Started,Done,Points,Sprint",
        ...[14, 14, 13, 9, 7].map(
          (d, i) =>
            `QA-${i + 1},Story ${i},2026-12-${String(d).padStart(2, "0")},2026-12-14,1,Winter`
        ),
      ].join("\n"),
      { now }
    );
    const records = historyRecords(planWorkHistory(rows, CHOICES, EMPTY), "jira", ids(), [], AT);
    const days = (stories: Story[]) =>
      finishedItems(storyItems(stories))
        .map((x) => x.days)
        .sort((a, b) => a - b);
    expect(days(records.stories)).toEqual([1, 1, 2, 6, 8]);
    expect(days(records.stories.map((s) => ({ ...s, statusHistory: undefined })))).toEqual([
      1, 1, 2, 6, 8,
    ]);
    const unseen = {
      ...records.stories[0],
      statusHistory: undefined,
      sprintHistory: undefined,
      sourceRef: undefined,
      importedPoints: undefined,
    };
    expect(days([unseen])).toEqual([]);
  });
  it("fills velocity from past sprints and leaves the unknown commitment unknown", () => {
    const plan = planWorkHistory(file(...THREE), CHOICES, EMPTY);
    expect(plan.sprints.map((s) => [s.name, s.start, s.finished, s.points, s.dates])).toEqual([
      ["Sprint 1", "2026-11-02", 3, 10, "suggested"],
      ["Sprint 2", "2026-11-16", 3, 16, "suggested"],
      ["Sprint 3", "2026-11-30", 3, 9, "suggested"],
    ]);
    const { sprints } = historyRecords(plan, "jira", ids(), [], AT);
    expect(velocity(sprints)).toMatchObject({ count: 3, average: 11.7 });
    // Nobody said what was committed: say/do has no sprint to go by, not 100%.
    expect(predictability(sprints).count).toBe(0);
  });

  it("uses the commitments and dates the person typed", () => {
    const plan = planWorkHistory(
      file(...THREE),
      {
        ...CHOICES,
        committed: { "sprint 1": 12 },
        dates: { "sprint 1": { start: "2026-11-03" } },
      },
      EMPTY
    );
    expect(plan.sprints[0]).toMatchObject({
      start: "2026-11-03",
      end: "2026-11-15",
      dates: "typed",
      committed: 12,
    });
    const { sprints } = historyRecords(plan, "jira", ids(), [], AT);
    expect(sprints[0].pointsPlanned).toBe(12);
  });

  it("flags work finished outside a sprint's days and dates that can't be", () => {
    const wrong = planWorkHistory(
      file(...THREE),
      { ...CHOICES, dates: { "sprint 1": { start: "2026-11-10", end: "2026-11-12" } } },
      EMPTY
    );
    expect(wrong.sprints.find((s) => s.name === "Sprint 1")?.outside).toBe(2);
    const backwards = planWorkHistory(
      file(...THREE),
      { ...CHOICES, dates: { "sprint 1": { end: "2026-11-01" } } },
      EMPTY
    );
    expect(backwards.sprints.find((s) => s.name === "Sprint 1")?.error).toMatch(/after the first/);
  });

  it("dates the running sprint on the same rhythm", () => {
    const plan = planWorkHistory(
      file(...THREE, active("A-10", "2026-12-16", "Sprint 4")),
      CHOICES,
      EMPTY
    );
    expect(plan.sprints[3]).toMatchObject({
      name: "Sprint 4",
      start: "2026-12-14",
      end: "2026-12-27",
      status: "active",
      finished: 0,
    });
  });

  it("keeps a carry-over as one, and claims nothing about scope", () => {
    const waiting = `Story,A-30,Never begun,To Do,To Do,2026-11-30 09:00,,2026-08-01 09:00,,2,Sprint 2,`;
    const plan = planWorkHistory(file(...THREE, waiting), CHOICES, EMPTY);
    const { sprints, stories } = historyRecords(plan, "jira", ids(), [], AT);
    const { rows } = sprintTrends({ sprints, stories });
    expect(rows.map((r) => r.carryOver)).toEqual([
      { count: 1, points: 3, pct: null, source: "history" },
      // In the sprint, never started, now back in the backlog: carried out of it too.
      { count: 1, points: 2, pct: null, source: "history" },
      { count: 0, points: 0, pct: null, source: "history" },
    ]);
    expect(stories.find((s) => s.ticketKey === "A-30")).toMatchObject({ status: "backlog" });
    expect(stories.find((s) => s.ticketKey === "A-30")?.sprintId).toBeUndefined();
    // No export says when an item was added: "0 points added" would be made up.
    expect(rows.every((r) => r.scope.source === "none")).toBe(true);
  });

  it("counts Jira's finished work without claiming a cycle time for it", () => {
    const plan = planWorkHistory(file(...THREE), CHOICES, EMPTY);
    expect([plan.finished, plan.timed]).toEqual([9, 0]);
    const { stories } = historyRecords(plan, "jira", ids(), [], AT);
    const items = storyItems(stories);
    expect(items.filter((i) => i.doneOn)).toHaveLength(9);
    expect(finishedItems(items)).toHaveLength(0);
  });

  it("leaves out dropped work, unticked types, old work and what wasn't asked for", () => {
    const read = file(
      ...THREE,
      `Epic,A-20,Epic,Done,Done,2026-11-12 16:00,Done,2026-08-01 09:00,2026-11-12 16:00,,,`,
      `Story,A-21,Gone,Done,Done,2026-11-12 16:00,Won't Do,2026-08-01 09:00,2026-11-12 16:00,3,,`,
      `Story,A-22,Later,To Do,To Do,2026-11-12 16:00,,2026-08-01 09:00,,3,,`,
      active("A-23", "2026-12-16", "")
    );
    const plan = planWorkHistory(
      read,
      { active: false, waiting: false, sprints: true, since: "2026-11-16" },
      EMPTY
    );
    expect(plan.left).toEqual({
      type: 1,
      dropped: 1,
      old: 3,
      active: 1,
      waiting: 1,
      overMost: 0,
    });
    expect(plan.add).toHaveLength(6);
  });

  it("makes no sprints when they aren't wanted", () => {
    const plan = planWorkHistory(file(...THREE), { ...CHOICES, sprints: false }, EMPTY);
    const { sprints, stories } = historyRecords(plan, "jira", ids(), [], AT);
    expect(sprints).toEqual([]);
    expect(stories.every((s) => s.sprintId === undefined && s.sprintHistory === undefined)).toBe(
      true
    );
  });
});

describe("importing again", () => {
  const first = () => {
    const read = file(...THREE, active("A-10", "2026-12-16", "Sprint 4"));
    const plan = planWorkHistory(read, CHOICES, EMPTY);
    return historyRecords(plan, "jira", ids(), [], AT);
  };

  it("adds nothing twice, and finishes what has finished with the start it was seen with", () => {
    const before = first();
    const again = planWorkHistory(
      file(...THREE, done("A-10", "2026-12-22", 5, "Sprint 4")),
      CHOICES,
      { ...EMPTY, stories: before.stories, sprints: before.sprints }
    );
    expect([again.add.length, again.unchanged]).toEqual([0, 9]);
    expect(again.update.map((u) => [u.before.title, u.to])).toEqual([["A-10 title", "done"]]);
    // The sprints are here already, by name, and stay as they are.
    expect(again.sprints.every((s) => s.existingId)).toBe(true);
    const records = historyRecords(again, "jira", ids(), before.sprints, AT);
    expect(records.sprints).toEqual([]);
    // A real cycle time, which one Jira export alone can't give.
    expect(finishedItems(storyItems(records.stories))).toMatchObject([
      { startedOn: "2026-12-16", doneOn: "2026-12-22", days: 7 },
    ]);
  });

  it("leaves a story done here done, whatever the file says", () => {
    const before = first();
    const again = planWorkHistory(file(active("A-1", "2026-12-20", "Sprint 4")), CHOICES, {
      ...EMPTY,
      stories: before.stories,
      sprints: before.sprints,
    });
    expect([again.update.length, again.unchanged]).toEqual([0, 1]);
  });

  it("finishes a story planned here, and doesn't make up when it started", () => {
    const planned: Story = {
      id: "s1",
      title: "Mine",
      status: "todo",
      ticketKey: "a-1",
      createdAt: "2026-10-01T09:00:00.000Z",
    };
    const plan = planWorkHistory(file(done("A-1", "2026-11-06", 3, "Sprint 1")), CHOICES, {
      ...EMPTY,
      stories: [planned],
    });
    const { stories, before } = historyRecords(plan, "jira", ids(), [], AT);
    expect(before).toEqual([planned]);
    expect(stories[0]).toMatchObject({ id: "s1", title: "Mine", status: "done", points: 3 });
    expect(stories[0].startedAt).toBeUndefined();
    expect(finishedItems(storyItems(stories))).toHaveLength(0);
  });

  it("records a move out of a sprint that had begun as carried over", () => {
    const old: Sprint = {
      id: "old",
      name: "Old",
      startDate: "2026-10-19",
      endDate: "2026-11-01",
      pointsPlanned: 10,
      status: "completed",
    };
    const story: Story = {
      id: "s1",
      title: "Mine",
      status: "in_progress",
      startedAt: "2026-10-20T09:00:00.000Z",
      ticketKey: "A-1",
      sprintId: "old",
      points: 3,
    };
    const plan = planWorkHistory(file(...THREE), CHOICES, {
      ...EMPTY,
      stories: [story],
      sprints: [old],
    });
    const { stories, sprints } = historyRecords(plan, "jira", ids(), [old], AT);
    const moved = stories.find((s) => s.id === "s1");
    expect(moved?.sprintId).toBe(sprints.find((s) => s.name === "Sprint 1")?.id);
    expect(moved?.startedAt).toBe("2026-10-20T09:00:00.000Z");
    expect(moved?.sprintHistory?.at(-1)).toMatchObject({ from: "old", carriedOver: true });
  });
});

describe("a tracker that gives its sprint dates", () => {
  it("uses Linear's, whose end is the next cycle's start", () => {
    const read = readWorkHistory(
      [
        "ID,Team,Title,Status,Estimate,Cycle Number,Cycle Name,Cycle Start,Cycle End,Created,Started,Completed,Canceled",
        `ENG-1,Eng,Login,Done,3,12,Cycle 12,${new Date(2026, 10, 2).toISOString()},${new Date(2026, 10, 16).toISOString()},${new Date(2026, 9, 20).toISOString()},${new Date(2026, 10, 3, 9).toISOString()},${new Date(2026, 10, 6, 17).toISOString()},`,
      ].join("\n"),
      { now }
    );
    const plan = planWorkHistory(read, CHOICES, EMPTY);
    expect(plan.sprints[0]).toMatchObject({
      start: "2026-11-02",
      end: "2026-11-15",
      dates: "tracker",
    });
    expect(plan.timed).toBe(1);
    const { stories } = historyRecords(plan, "linear", ids(), [], AT);
    expect(finishedItems(storyItems(stories))).toMatchObject([{ days: 4 }]);
  });
});
