/**
 * Importing for a second time, and files that are harder than one team's
 * clean export: each case is one that gave a wrong number before.
 */
import { describe, expect, it } from "vitest";
import {
  HISTORY_MAX_ITEMS,
  historyRecords,
  planWorkHistory,
  type HistoryChoices,
  type PlanContext,
} from "@/lib/work-history/plan";
import { readWorkHistory, type HistoryRead } from "@/lib/work-history/read";
import { planSummary } from "@/lib/work-history/words";
import { velocity } from "@/lib/sprints/metrics";
import { finishedItems, storyItems } from "@/lib/flow";
import { sprintTrends } from "@/lib/sprints/trends";
import { isoFromDayNumber, isoDayNumber } from "@/lib/sprints/calendar";
import type { Sprint, Story } from "@/lib/stores/workspace-types";

const CHOICES: HistoryChoices = { active: true, waiting: false, sprints: true };
const HEAD =
  "Issue Type,Issue key,Summary,Status,Status Category,Status Category Changed,Resolution,Created,Resolved,Story Points,Sprint,Sprint";
const done = (key: string, day: string, points: number | "", ...sprints: string[]) =>
  `Story,${key},${key} title,Done,Done,${day} 16:00,Done,2026-08-01 09:00,${day} 16:00,${points},${sprints[0] ?? ""},${sprints[1] ?? ""}`;
const active = (key: string, since: string, ...sprints: string[]) =>
  `Story,${key},${key} title,In Progress,In Progress,${since} 09:00,,2026-08-01 09:00,,5,${sprints[0] ?? ""},${sprints[1] ?? ""}`;
const waiting = (key: string, ...sprints: string[]) =>
  `Story,${key},${key} title,To Do,To Do,,,2026-08-01 09:00,,3,${sprints[0] ?? ""},${sprints[1] ?? ""}`;
/** The same row with another size. */
const sized = (row: string, points: number | "") =>
  row.replace(/,\d*(,[^,]*,[^,]*)$/, `,${points}$1`);

/** A workspace that imports come into one after the other. */
function workspace(sprints: Sprint[] = [], stories: Story[] = []) {
  let n = 0;
  const ws = {
    sprints,
    stories,
    plan(text: string | HistoryRead, today: string, choices: Partial<HistoryChoices> = {}) {
      const now = new Date(`${today}T10:00:00`);
      const read = typeof text === "string" ? readWorkHistory(text, { now }) : text;
      const context: PlanContext = { ...ws, today, cadenceDays: 14 };
      return planWorkHistory(read, { ...CHOICES, ...choices }, context);
    },
    bring(text: string | HistoryRead, today: string, choices: Partial<HistoryChoices> = {}) {
      const plan = ws.plan(text, today, choices);
      const records = historyRecords(
        plan,
        "jira",
        (kind) => `${kind}_${++n}`,
        ws.sprints,
        `${today}T15:00:00.000Z`
      );
      const story = new Map(records.stories.map((s) => [s.id, s]));
      const old = new Set(ws.stories.map((s) => s.id));
      ws.stories = [
        ...ws.stories.map((s) => story.get(s.id) ?? s),
        ...records.stories.filter((s) => !old.has(s.id)),
      ];
      const after = new Map(records.changed.map((c) => [c.after.id, c.after]));
      ws.sprints = [...ws.sprints.map((s) => after.get(s.id) ?? s), ...records.sprints];
      return plan;
    },
    story: (key: string) => ws.stories.find((s) => s.ticketKey === key) as Story,
    days: () => ws.sprints.map((s) => [s.name, s.startDate.slice(0, 10), s.endDate.slice(0, 10)]),
    points: () => ws.sprints.map((s) => [s.name, s.status, s.pointsCompleted ?? null]),
  };
  return ws;
}
const jira = (...rows: string[]) => [HEAD, ...rows].join("\n");

/** Three two-week sprints from Monday 16 November; the third is running on 23 December. */
const FIRST = [
  done("A-1", "2026-11-20", 4, "PAY Sprint 1"),
  done("A-2", "2026-11-26", 6, "PAY Sprint 1"),
  done("A-3", "2026-12-04", 5, "PAY Sprint 2"),
  done("A-4", "2026-12-10", 5, "PAY Sprint 2"),
  done("A-6", "2026-12-18", 5, "PAY Sprint 3"),
];

describe("next month's file", () => {
  it("keeps the rhythm of the sprints that are here, however short the file is", () => {
    const ws = workspace();
    ws.bring(jira(...FIRST, active("A-5", "2026-12-16", "PAY Sprint 3")), "2026-12-23");
    // Four items over two sprints read alone look like a one-week team's.
    ws.bring(
      jira(
        done("A-5", "2026-12-22", 5, "PAY Sprint 3"),
        done("A-7", "2026-12-24", 5, "PAY Sprint 3"),
        done("A-8", "2026-12-31", 5, "PAY Sprint 4"),
        done("A-9", "2027-01-07", 5, "PAY Sprint 4"),
        active("A-10", "2027-01-12", "PAY Sprint 5")
      ),
      "2027-01-13"
    );
    expect(ws.days()).toEqual([
      ["PAY Sprint 1", "2026-11-16", "2026-11-29"],
      ["PAY Sprint 2", "2026-11-30", "2026-12-13"],
      ["PAY Sprint 3", "2026-12-14", "2026-12-27"],
      ["PAY Sprint 4", "2026-12-28", "2027-01-10"],
      ["PAY Sprint 5", "2027-01-11", "2027-01-24"],
    ]);
  });

  it("finishes the sprint that was running, with the points finished in it since", () => {
    const ws = workspace();
    ws.bring(jira(...FIRST, active("A-5", "2026-12-16", "PAY Sprint 3")), "2026-12-23");
    expect(ws.points()[2]).toEqual(["PAY Sprint 3", "active", null]);
    const plan = ws.bring(
      jira(
        done("A-6", "2026-12-18", 5, "PAY Sprint 3"),
        done("A-5", "2026-12-22", 5, "PAY Sprint 3"),
        done("A-7", "2026-12-24", 5, "PAY Sprint 3"),
        active("A-10", "2027-01-12", "PAY Sprint 5")
      ),
      "2027-01-13"
    );
    expect(plan.sprints[0].change).toEqual({ points: 15, was: null, closes: true });
    expect(ws.points()[2]).toEqual(["PAY Sprint 3", "completed", 15]);
    // It was left out, and two sprints were running at once.
    expect(velocity(ws.sprints).average).toBe(11.7);
    expect(ws.sprints.filter((s) => s.status === "active").map((s) => s.name)).toEqual([
      "PAY Sprint 5",
    ]);
  });

  it("adds up a sprint again when a later file finishes more in it", () => {
    const ws = workspace();
    ws.bring(jira(...FIRST.slice(0, 3)), "2026-12-23");
    expect(ws.points()[1]).toEqual(["PAY Sprint 2", "completed", 5]);
    ws.bring(jira(...FIRST.slice(3, 4)), "2026-12-23");
    expect(ws.points()[1]).toEqual(["PAY Sprint 2", "completed", 10]);
    // Again, and nothing changes.
    expect(ws.plan(jira(...FIRST.slice(0, 4)), "2026-12-23").sprints.map((s) => s.change)).toEqual([
      undefined,
      undefined,
    ]);
  });

  it("leaves a sprint the team closed with its own number alone, and says which", () => {
    const ws = workspace();
    ws.bring(jira(...FIRST), "2026-12-23");
    ws.sprints = ws.sprints.map((s) =>
      s.name === "PAY Sprint 2" ? { ...s, pointsCompleted: 12 } : s
    );
    const plan = ws.bring(jira(done("A-9", "2026-12-11", 3, "PAY Sprint 2")), "2026-12-23");
    expect(plan.sprints[0]).toMatchObject({ keeps: { points: 12 } });
    expect(ws.points()[1]).toEqual(["PAY Sprint 2", "completed", 12]);
  });

  it("doesn't close a running sprint over work of the team's own that is still open in it", () => {
    const ws = workspace();
    ws.bring(jira(...FIRST, active("A-5", "2026-12-16", "PAY Sprint 3")), "2026-12-23");
    const third = ws.sprints[2].id;
    ws.stories.push({ id: "own", title: "Ours", status: "todo", sprintId: third });
    ws.bring(jira(done("A-5", "2026-12-22", 5, "PAY Sprint 3")), "2027-01-13");
    expect(ws.points()[2]).toEqual(["PAY Sprint 3", "active", null]);
  });

  it("doesn't close a running sprint over imported work the file no longer mentions", () => {
    const ws = workspace();
    ws.bring(jira(...FIRST, active("A-5", "2026-12-16", "PAY Sprint 3")), "2026-12-23");
    // A-5 may have been deleted there, or left out by the filter: it is the team's to say.
    const plan = ws.bring(jira(done("A-7", "2026-12-24", 5, "PAY Sprint 3")), "2027-01-13");
    expect(plan.sprints[0].change).toBeUndefined();
    expect(ws.points()[2]).toEqual(["PAY Sprint 3", "active", null]);
    expect(ws.story("A-5").status).toBe("in_progress");
  });

  it("puts work nobody started back in the backlog when its sprint is over", () => {
    const ws = workspace();
    const rows = [...FIRST, waiting("A-20", "PAY Sprint 3")];
    ws.bring(jira(...rows), "2026-12-23");
    const third = ws.sprints[2].id;
    expect(ws.story("A-20")).toMatchObject({ status: "todo", sprintId: third });
    // The sprint ended and the file still has it there, which is where a tracker leaves it.
    const plan = ws.bring(jira(...rows), "2027-01-13");
    expect(plan.update.map((u) => [u.before.ticketKey, u.to])).toEqual([["A-20", "moved"]]);
    expect(ws.story("A-20").status).toBe("backlog");
    expect(ws.story("A-20").sprintId).toBeUndefined();
    expect(ws.story("A-20").sprintHistory?.at(-1)).toMatchObject({
      from: third,
      carriedOver: true,
    });
    expect(ws.points()[2]).toEqual(["PAY Sprint 3", "completed", 5]);
    expect(sprintTrends(ws).rows.at(-1)?.carryOver).toMatchObject({ count: 1, points: 3 });
  });

  it("doesn't call work carried over that left a sprint before it began", () => {
    const next = [active("A-30", "2026-12-21", "PAY Sprint 4")];
    const both = [active("A-30", "2026-12-21", "PAY Sprint 4", "PAY Sprint 5")];
    const rest = [...FIRST, active("A-31", "2026-12-21", "PAY Sprint 4")];
    const ws = workspace();
    ws.bring(jira(...rest, ...next), "2026-12-23");
    expect(ws.days()[3]).toEqual(["PAY Sprint 4", "2026-12-28", "2027-01-10"]);
    // On Christmas Eve it is planned for the sprint after: that isn't Sprint 4's unfinished work.
    ws.bring(jira(...rest, ...both), "2026-12-24");
    const [fourth, fifth] = [ws.sprints[3].id, ws.sprints[4].id];
    const move = ws.story("A-30").sprintHistory?.at(-1);
    expect(move).toMatchObject({ sprintId: fifth, from: fourth, imported: true });
    expect(move?.carriedOver).toBeUndefined();
    // Nor did it happen on 11 January, when Sprint 5 starts.
    expect(move?.at.slice(0, 10)).toBe("2026-12-24");
    const closed = () => {
      ws.sprints = ws.sprints.map((s) =>
        s.name === "PAY Sprint 4" ? { ...s, status: "completed", pointsCompleted: 0 } : s
      );
      return sprintTrends(ws).rows.find((r) => r.sprint.name === "PAY Sprint 4")?.carryOver;
    };
    expect(closed()).toMatchObject({ count: 1, points: 5 });

    // The same for a file that names both sprints the first time it is read.
    const other = workspace();
    other.bring(jira(...rest, ...both), "2026-12-24");
    expect(
      other.story("A-30").sprintHistory?.map((m) => [m.at.slice(0, 10), m.carriedOver])
    ).toEqual([
      ["2026-12-24", undefined],
      ["2026-12-24", undefined],
    ]);
    // Once Sprint 4 is running, leaving it for the next one is.
    ws.bring(jira(active("A-31", "2026-12-21", "PAY Sprint 4", "PAY Sprint 5")), "2027-01-05");
    expect(ws.story("A-31").sprintHistory?.at(-1)).toMatchObject({ carriedOver: true });
  });

  it("doesn't call work carried over that another team took on in the same two weeks", () => {
    const both = [...FIRST, ...FIRST.map((row) => row.replace(/A-/g, "B-").replace("PAY", "OPS"))];
    // Written on the 16th, two days into both teams' third sprint.
    const shared = active("A-30", "2026-12-17", "PAY Sprint 3", "OPS Sprint 3").replace(
      "2026-08-01",
      "2026-12-16"
    );
    const ws = workspace();
    ws.bring(jira(...both, shared), "2026-12-21");
    const moves = ws.story("A-30").sprintHistory ?? [];
    const id = (name: string) => ws.sprints.find((s) => s.name === name)?.id;
    expect(moves.map((m) => m.sprintId)).toEqual([id("PAY Sprint 3"), id("OPS Sprint 3")]);
    expect(moves.map((m) => [m.at.slice(0, 10), m.carriedOver])).toEqual([
      ["2026-12-16", undefined],
      ["2026-12-16", undefined],
    ]);
  });

  it("moves open work on to the sprint the file has it in, as carried over", () => {
    const ws = workspace();
    ws.bring(jira(...FIRST, active("A-5", "2026-12-16", "PAY Sprint 3")), "2026-12-23");
    const plan = ws.bring(
      jira(...FIRST, active("A-5", "2026-12-16", "PAY Sprint 3", "PAY Sprint 4")),
      "2027-01-05"
    );
    expect(plan.update.map((u) => [u.before.ticketKey, u.to])).toEqual([["A-5", "moved"]]);
    const fourth = ws.sprints.find((s) => s.name === "PAY Sprint 4");
    expect(ws.story("A-5")).toMatchObject({ status: "in_progress", sprintId: fourth?.id });
    expect(ws.story("A-5").sprintHistory?.at(-1)).toMatchObject({ carriedOver: true });
    // The third sprint closes with what it finished, and says what it carried over.
    expect(ws.points()[2]).toEqual(["PAY Sprint 3", "completed", 5]);
    expect(sprintTrends(ws).rows.at(-1)?.carryOver).toMatchObject({ count: 1, points: 5 });
  });

  describe("with open work only", () => {
    const first = () => {
      const ws = workspace();
      ws.bring(jira(...FIRST, active("A-5", "2026-12-16", "PAY Sprint 3")), "2026-12-23");
      return ws;
    };
    const inSprint = (ws: ReturnType<typeof first>, key: string) =>
      ws.sprints.find((s) => s.id === ws.story(key).sprintId)?.name;

    it.each([
      ["a tracker that lists every sprint", ["PAY Sprint 3", "PAY Sprint 4"]],
      ["one that lists the latest", ["PAY Sprint 4"]],
    ])("doesn't take the next sprint for the one its story was in, from %s", (_, sprints) => {
      const ws = first();
      const plan = ws.bring(jira(active("A-5", "2026-12-16", ...sprints)), "2027-01-05");
      expect(plan.update.map((u) => u.to)).toEqual(["moved"]);
      expect(inSprint(ws, "A-5")).toBe("PAY Sprint 4");
      // Dated from the sprints here, as nothing in the file is finished.
      expect(ws.days().at(-1)).toEqual(["PAY Sprint 4", "2026-12-28", "2027-01-10"]);
      expect(sprintTrends(ws).rows.at(-1)?.sprint.name).not.toBe("PAY Sprint 4");
    });

    it("still knows a sprint renamed here by the open story that was never in another", () => {
      const ws = first();
      ws.sprints = ws.sprints.map((s) =>
        s.name === "PAY Sprint 3" ? { ...s, name: "Wallet" } : s
      );
      const plan = ws.bring(jira(active("A-5", "2026-12-16", "PAY Sprint 3")), "2026-12-24");
      expect(plan.sprints).toMatchObject([{ name: "Wallet", matchedBy: "stories" }]);
      expect(ws.sprints).toHaveLength(3);
      // Moved on since, it says nothing about the sprint it left.
      ws.bring(jira(active("A-5", "2026-12-16", "PAY Sprint 3", "PAY Sprint 4")), "2027-01-05");
      expect(inSprint(ws, "A-5")).toBe("PAY Sprint 4");
    });

    it("isn't dated by another team's sprints", () => {
      const ws = first();
      ws.sprints = ws.sprints.map((s) => ({ ...s, name: s.name.replace("PAY", "Search") }));
      const plan = ws.plan(jira(active("A-9", "2027-01-04", "PAY Sprint 4")), "2027-01-05");
      expect(plan.sprints).toEqual([]);
      expect(plan.add).toHaveLength(1);
    });
  });

  it("leaves work where somebody put it here", () => {
    const ws = workspace();
    ws.bring(jira(...FIRST, active("A-5", "2026-12-16", "PAY Sprint 3")), "2026-12-23");
    const [first, , third] = ws.sprints;
    ws.stories = ws.stories.map((s) =>
      s.ticketKey === "A-5"
        ? {
            ...s,
            sprintId: first.id,
            sprintHistory: [
              ...(s.sprintHistory ?? []),
              { sprintId: first.id, from: third.id, at: "2026-12-23T16:00:00.000Z" },
            ],
          }
        : s
    );
    const plan = ws.plan(
      jira(...FIRST, active("A-5", "2026-12-16", "PAY Sprint 3", "PAY Sprint 4")),
      "2027-01-05"
    );
    expect(plan.update).toEqual([]);
  });
});

describe("a story finished, opened again and finished in the next sprint", () => {
  const A7 = done("A-7", "2026-12-22", 5, "PAY Sprint 3");
  const AGAIN = done("A-6", "2027-01-05", 5, "PAY Sprint 3", "PAY Sprint 4");
  const FOURTH = [
    done("A-8", "2027-01-04", 5, "PAY Sprint 4"),
    done("A-9", "2027-01-07", 5, "PAY Sprint 4"),
  ];
  /** December's file, then this one in January. */
  const january = (...rows: string[]) => {
    const ws = workspace();
    ws.bring(jira(...FIRST, A7), "2026-12-23");
    return { ws, plan: ws.bring(jira(...rows), "2027-01-13") };
  };

  it.each([
    ["since 1 January", []],
    ["in the last month", [A7]],
  ])("doesn't make that sprint the one before, from what was finished %s", (_, more) => {
    const { ws, plan } = january(AGAIN, ...FOURTH, ...more);
    expect(plan.sprints.map((s) => [s.name, s.fileName])).toEqual([
      ["PAY Sprint 3", undefined],
      ["PAY Sprint 4", undefined],
    ]);
    expect(ws.days()[3]).toEqual(["PAY Sprint 4", "2026-12-28", "2027-01-10"]);
    // The story counts once, in the sprint it stays done in: 5 of these 10 points went to the wrong one.
    expect(plan.sprints[1]).toMatchObject({ finished: 2, points: 10 });
    expect(ws.points().slice(2)).toEqual([
      ["PAY Sprint 3", "completed", 10],
      ["PAY Sprint 4", "completed", 10],
    ]);
    expect(velocity(ws.sprints).points).toEqual([10, 10, 10]);
  });

  it("still knows a sprint renamed here by the work whose finish is the same", () => {
    const ws = workspace();
    ws.bring(jira(...FIRST, A7), "2026-12-23");
    ws.sprints = ws.sprints.map((s) => (s.name === "PAY Sprint 3" ? { ...s, name: "Wallet" } : s));
    const plan = ws.bring(jira(AGAIN, A7, ...FOURTH), "2027-01-13");
    expect(plan.sprints.map((s) => [s.name, s.matchedBy])).toEqual([
      ["Wallet", "stories"],
      ["PAY Sprint 4", undefined],
    ]);
  });

  it("leaves a running sprint renamed here known by what is open in it", () => {
    const ws = workspace();
    ws.bring(jira(...FIRST, active("A-5", "2026-12-16", "PAY Sprint 3")), "2026-12-20");
    ws.sprints = ws.sprints.map((s) => (s.name === "PAY Sprint 3" ? { ...s, name: "Wallet" } : s));
    // Its one finished item was opened again and finished three days later.
    const plan = ws.plan(
      jira(
        done("A-6", "2026-12-21", 5, "PAY Sprint 3"),
        active("A-5", "2026-12-16", "PAY Sprint 3")
      ),
      "2026-12-22"
    );
    expect(plan.sprints).toMatchObject([{ name: "Wallet", matchedBy: "stories" }]);
  });

  it("keeps the size it was finished with", () => {
    const later = january(sized(AGAIN, 8), A7, ...FOURTH);
    expect([later.ws.story("A-6").points, later.plan.update]).toEqual([5, []]);
    const open = january(sized(active("A-6", "2027-01-05", "PAY Sprint 4"), 8), A7);
    expect([open.ws.story("A-6").points, open.plan.update]).toEqual([5, []]);
    // Finished again in its own sprint, it is that sprint's work at its new size.
    const same = january(done("A-6", "2026-12-23", 8, "PAY Sprint 3"), A7);
    expect(same.ws.story("A-6").points).toBe(8);
    expect(same.ws.points()[2]).toEqual(["PAY Sprint 3", "completed", 13]);
  });

  it("doesn't count in a sprint it is still open in", () => {
    const ws = workspace();
    ws.bring(jira(...FIRST, done("B-1", "2026-12-15", 5)), "2026-12-29");
    const next = [active("B-1", "2027-01-04", "PAY Sprint 4"), ...FOURTH];
    ws.bring(jira(...next), "2027-01-13");
    expect(ws.story("B-1")).toMatchObject({ status: "done" });
    expect(ws.story("B-1").sprintId).toBeUndefined();
    expect(ws.points()[3]).toEqual(["PAY Sprint 4", "completed", 10]);
  });
});

describe("a size that changed in the tracker", () => {
  const A7 = done("A-7", "2026-12-22", 5, "PAY Sprint 3");

  it("is taken over, and the sprint closes with it", () => {
    const ws = workspace();
    ws.bring(
      jira(...FIRST, A7, sized(active("A-5", "2026-12-16", "PAY Sprint 3"), 3)),
      "2026-12-23"
    );
    const plan = ws.bring(
      jira(FIRST[4], A7, done("A-5", "2026-12-24", 8, "PAY Sprint 3")),
      "2027-01-13"
    );
    // The row says what the sprint then closes with; it said 18 points and closed with 13.
    expect(plan.sprints[0]).toMatchObject({
      finished: 3,
      points: 18,
      change: { points: 18, was: null, closes: true },
    });
    expect(ws.points()[2]).toEqual(["PAY Sprint 3", "completed", 18]);
    expect(planSummary(plan)).toBe(
      "Of the stories already here, 1 finishes. 1 story already here changes size: A-5 from 3 to 8 points. Of the sprints already here, 1 is over and closes. 2 items already here stay as they are."
    );
  });

  it("is taken over on finished work, once", () => {
    const ws = workspace();
    ws.bring(jira(...FIRST.slice(0, 4)), "2026-12-23");
    const corrected = jira(...FIRST.slice(0, 3), sized(FIRST[3], 8));
    const plan = ws.bring(corrected, "2026-12-23");
    expect(plan.update.map((u) => [u.before.ticketKey, u.to, u.points])).toEqual([
      ["A-4", "resized", 8],
    ]);
    expect(planSummary(plan)).toBe(
      "1 story already here changes size: A-4 from 5 to 8 points. Of the sprints already here, 1 gets its points added up again. 3 items already here stay as they are."
    );
    expect(ws.points()[1]).toEqual(["PAY Sprint 2", "completed", 13]);
    expect(planSummary(ws.plan(corrected, "2026-12-23"))).toBe(
      "Nothing new: all 4 items are here already."
    );
  });

  it("is taken over each time, from no size on, in the backlog too", () => {
    const ws = workspace();
    const file = (points: number | "") =>
      jira(
        ...["A-1", "A-2", "A-3", "A-4"].map((key) => sized(active(key, "2026-12-16"), points)),
        sized(active("A-5", "2026-12-16", "PAY Sprint 3"), points),
        done("A-6", "2026-12-18", 5, "PAY Sprint 3")
      );
    ws.bring(file(""), "2026-12-23");
    const said = [3, 5, 8].map((points) => planSummary(ws.bring(file(points), "2026-12-23")));
    expect(ws.stories.map((s) => s.points)).toEqual([8, 8, 8, 8, 8, 5]);
    expect(said[0]).toMatch(/5 get the size or start day they lacked\./);
    expect(said[2]).toContain(
      "5 stories already here change size: A-1 from 5 to 8 points, A-2 from 5 to 8 points, A-3 from 5 to 8 points and 2 more."
    );
  });

  it("is said by the title where there is no key, with a sign where that is cut", () => {
    const ws = workspace();
    const table = (points: number) =>
      [
        "Title,Done,Points",
        `Login,2026-12-04,${points}`,
        `The invoice of a customer who has moved to another country,2026-12-08,${points}`,
      ].join("\n");
    ws.bring(table(3), "2026-12-23");
    expect(planSummary(ws.plan(table(1), "2026-12-23"))).toBe(
      "2 stories already here change size: “Login” from 3 to 1 point and “The invoice of a customer who has moved…” from 3 to 1 point."
    );
  });

  it("isn't taken over where the team gave the story a size of its own", () => {
    const own = { id: "own", title: "Mine", status: "todo", ticketKey: "A-9", points: 2 } as const;
    const ws = workspace([], [own]);
    const keys = ["A-5", "A-8", "A-9"];
    const file = (points: number) =>
      jira(
        ...FIRST.slice(0, 5),
        ...keys.map((key) =>
          sized(active(key, "2026-12-16", ...(key === "A-8" ? [] : ["PAY Sprint 3"])), points)
        )
      );
    ws.bring(file(3), "2026-12-23");
    // Planning Poker, an agent or a hand: the story has another size than the file gave it.
    ws.stories = ws.stories.map((s) =>
      s.ticketKey === "A-5" || s.ticketKey === "A-8" ? { ...s, points: 13 } : s
    );
    const plan = ws.bring(file(8), "2026-12-24");
    expect(keys.map((key) => ws.story(key).points)).toEqual([13, 13, 2]);
    expect(planSummary(plan)).toBe("Nothing new: all 8 items are here already.");
    // The sprint's row counts the sizes that are kept: 5, 13 and 2.
    const [a5, , a9] = keys.map((key) => done(key, "2026-12-24", 8, "PAY Sprint 3"));
    const finished = ws.plan(jira(...FIRST.slice(0, 5), a5, a9), "2026-12-29");
    expect(finished.sprints[2]).toMatchObject({
      points: 20,
      change: { points: 20, was: null, closes: true },
    });
  });

  it("changes the total of the sprint its story is in here, wherever the tracker has it now", () => {
    const ws = workspace();
    ws.bring(jira(...FIRST.slice(0, 4)), "2026-12-23");
    const moved = sized(done("A-4", "2026-12-10", 5, "PAY Sprint 1"), 8);
    ws.bring(jira(...FIRST.slice(0, 3), moved), "2026-12-29");
    expect([ws.story("A-4").points, ws.story("A-4").sprintId]).toEqual([8, ws.sprints[1].id]);
    // They said 18 and 5, while their stories hold 10 and 13.
    expect(ws.points()).toEqual([
      ["PAY Sprint 1", "completed", 10],
      ["PAY Sprint 2", "completed", 13],
    ]);
  });

  it("stays as it was where the total of its closed sprint stays", () => {
    const corrected = [...FIRST.slice(0, 3), sized(FIRST[3], 8)];
    const after = (
      change: (ws: ReturnType<typeof workspace>) => void,
      file = corrected,
      choices: Partial<HistoryChoices> = {}
    ) => {
      const ws = workspace();
      ws.bring(jira(...FIRST.slice(0, 4)), "2026-12-23");
      change(ws);
      const plan = ws.bring(jira(...file), "2026-12-29", choices);
      expect(planSummary(plan)).toBe("Nothing new: all 4 items are here already.");
      return [ws.story("A-4").points, ws.sprints[1].pointsCompleted];
    };
    const total = (points: number) => (ws: ReturnType<typeof workspace>) => {
      ws.sprints[1] = { ...ws.sprints[1], pointsCompleted: points };
    };
    // Closed here with another number, or with work of the team's own in it.
    expect(after(total(12))).toEqual([5, 12]);
    const own = (ws: ReturnType<typeof workspace>) => {
      total(13)(ws);
      const { id: sprintId } = ws.sprints[1];
      ws.stories.push({ id: "own", title: "Ours", status: "done", points: 3, sprintId });
    };
    expect(after(own)).toEqual([5, 13]);
    // No sprints asked for, or none in the file.
    expect(after(() => {}, corrected, { sprints: false })).toEqual([5, 10]);
    expect(
      after(
        () => {},
        corrected.map((row) => row.replace(/PAY Sprint \d/, ""))
      )
    ).toEqual([5, 10]);
  });

  it("isn't taken over for a story somebody put in another sprint here", () => {
    const ws = workspace();
    ws.bring(jira(...FIRST, active("A-5", "2026-12-16", "PAY Sprint 3")), "2026-12-23");
    const [first] = ws.sprints;
    ws.stories = ws.stories.map((s) =>
      s.ticketKey === "A-5"
        ? {
            ...s,
            sprintId: first.id,
            sprintHistory: [
              ...(s.sprintHistory ?? []),
              { sprintId: first.id, from: s.sprintId, at: "2026-12-23T16:00:00.000Z" },
            ],
          }
        : s
    );
    ws.bring(jira(...FIRST, sized(active("A-5", "2026-12-16", "PAY Sprint 3"), 8)), "2026-12-24");
    expect(ws.story("A-5").points).toBe(5);
  });
});

describe("the sprints that come next", () => {
  /** Two-week sprints from Monday 1 June 2026, three 5-point stories in each. */
  const on = (sprint: number, day: number) =>
    isoFromDayNumber((isoDayNumber("2026-06-01") as number) + (sprint - 1) * 14 + day);
  const work = (sprint: number, ...days: number[]) =>
    days.map((day, i) => done(`S${sprint}-${i}`, on(sprint, day), 5, `PAY Sprint ${sprint}`));
  const twelve = () => {
    const ws = workspace();
    const numbers = Array.from({ length: 12 }, (_, i) => i + 1);
    ws.bring(jira(...numbers.flatMap((n) => work(n, 2, 8, 10))), "2026-11-16", {
      dates: Object.fromEntries(
        numbers.map((n) => [`pay sprint ${n}`, { start: on(n, 0), end: on(n, 13) }])
      ),
    });
    return ws;
  };
  const THIRTEENTH = work(13, 3, 8, 10);

  it.each([
    ["nothing left behind", []],
    ["an item left open in Sprint 10", [active("S-1", "2026-10-10", "PAY Sprint 10")]],
    [
      "items left open in Sprints 9 and 12",
      [active("S-1", "2026-09-26", "PAY Sprint 9"), active("S-2", "2026-11-07", "PAY Sprint 12")],
    ],
    ["a finish of Sprint 10 and one of Sprint 12", [work(10, 2)[0], work(12, 2)[0]]],
  ])("are as long as the team's others, with %s", (_, left) => {
    const ws = twelve();
    expect(ws.days()[11]).toEqual(["PAY Sprint 12", "2026-11-02", "2026-11-15"]);
    const plan = ws.bring(
      jira(...left, ...THIRTEENTH, active("S-9", "2026-12-01", "PAY Sprint 14")),
      "2026-12-03"
    );
    // The two weeks between Sprints 10 and 12 were read as one sprint of four.
    expect(plan.lengthDays).toBe(14);
    expect(ws.days().slice(12)).toEqual([
      ["PAY Sprint 13", "2026-11-16", "2026-11-29"],
      ["PAY Sprint 14", "2026-11-30", "2026-12-13"],
    ]);
  });

  /** Three-week teams: the days of 2026 their work was finished on, by sprint. */
  type Work = Record<number, string[]>;
  const THREE_WEEKS: [string, number, string, Work, Work, string[][]][] = [
    [
      "looks like one-week sprints",
      7,
      "2026-03-24",
      {
        5: ["03-26", "03-27", "03-30", "04-03", "04-07", "04-10", "04-13", "04-13"],
        6: ["04-22", "04-24", "04-24", "04-29", "04-30", "04-30", "05-01", "05-04"],
        7: ["05-07"],
      },
      {
        7: ["05-15", "05-21", "05-21", "05-25", "05-25", "05-25", "05-26", "05-26"],
        8: ["05-28", "05-28", "06-02", "06-03", "06-03"],
      },
      [["PAY Sprint 8", "2026-05-26", "2026-06-15"]],
    ],
    [
      "has only the last finishes of a sprint that is here",
      14,
      "2026-01-19",
      {
        2: ["02-02", "02-05"],
        3: ["02-09", "02-12", "02-18", "02-19", "02-20", "02-23", "02-27"],
      },
      {
        3: ["03-02", "03-02", "03-02"],
        4: ["03-05", "03-11", "03-13", "03-13", "03-16", "03-17", "03-20"],
        5: ["03-23", "03-25", "03-31", "03-31"],
      },
      [
        ["PAY Sprint 4", "2026-03-02", "2026-03-22"],
        ["PAY Sprint 5", "2026-03-23", "2026-04-12"],
      ],
    ],
  ];

  it.each(THREE_WEEKS)(
    "are as long as the work here says, when a month's file %s",
    (_, alone, first, here, next, sprints) => {
      const rows = (work: Work) =>
        Object.entries(work).flatMap(([n, days]) =>
          days.map((day, i) => done(`T${n}-${day}-${i}`, `2026-${day}`, 5, `PAY Sprint ${n}`))
        );
      const numbers = Object.keys(here).map(Number);
      const start = (n: number) =>
        isoFromDayNumber((isoDayNumber(first) as number) + (n - numbers[0]) * 21);
      const dayBefore = (iso: string) => isoFromDayNumber((isoDayNumber(iso) as number) - 1);
      const ws = workspace();
      ws.bring(jira(...rows(here)), `2026-${here[numbers[numbers.length - 1]].slice(-1)[0]}`, {
        dates: Object.fromEntries(
          numbers.map((n) => [`pay sprint ${n}`, { start: start(n), end: dayBefore(start(n + 1)) }])
        ),
      });
      const day = sprints.slice(-1)[0][2];
      expect(workspace().plan(jira(...rows(next)), day).lengthDays).toBe(alone);
      const plan = ws.bring(jira(...rows(next)), day);
      expect(plan.lengthDays).toBe(21);
      expect(ws.days().slice(numbers.length)).toEqual(sprints);
    }
  );

  it("aren't as long as another team's sprints here", () => {
    const other = Array.from({ length: 6 }, (_, i) => ({
      id: `other${i}`,
      name: `Search Sprint ${i + 1}`,
      startDate: isoFromDayNumber((isoDayNumber("2026-08-03") as number) + i * 21),
      endDate: isoFromDayNumber((isoDayNumber("2026-08-03") as number) + i * 21 + 20),
      pointsPlanned: 0,
      status: "completed" as const,
    }));
    const two: Sprint[] = [1, 2].map((n) => ({
      ...other[0],
      id: `pay${n}`,
      name: `PAY Sprint ${n}`,
      startDate: n === 1 ? "2026-11-16" : "2026-11-30",
      endDate: n === 1 ? "2026-11-29" : "2026-12-13",
    }));
    const ws = workspace([...other, ...two]);
    const plan = ws.plan(jira(FIRST[4], active("A-9", "2026-12-29", "PAY Sprint 4")), "2026-12-29");
    expect(plan.sprints.map((s) => [s.name, s.start, s.end])).toEqual([
      ["PAY Sprint 3", "2026-12-14", "2026-12-27"],
      ["PAY Sprint 4", "2026-12-28", "2027-01-10"],
    ]);
  });

  it.each([
    ["only a number", "Sprint #", "Ops week #"],
    ["a number for the team too", "Team 1 Sprint #", "Team 2 Sprint #"],
    ["the year", "2026 S#", "PI 3 Sprint #"],
  ])("aren't as long as another team's here, for a team whose names have %s", (_, own, other) => {
    const run = (name: string, first: number, last: number, start: string, days: number) =>
      Array.from({ length: last - first + 1 }, (_, i): Sprint => {
        const from = (isoDayNumber(start) as number) + i * days;
        return {
          id: `${name} ${i}`,
          name: name.replace("#", `${first + i}`),
          startDate: isoFromDayNumber(from),
          endDate: isoFromDayNumber(from + days - 1),
          pointsPlanned: 0,
          status: "completed",
        };
      });
    const [sixth, seventh, eighth] = [6, 7, 8].map((n) => own.replace("#", `${n}`));
    const ws = workspace([
      ...run(own, 1, 6, "2026-09-14", 14),
      ...run(other, 40, 48, "2026-09-28", 7),
    ]);
    const days = ["2026-12-09", "2026-12-15", "2026-12-17"];
    const plan = ws.plan(
      jira(
        done("B-6", "2026-12-02", 5, sixth),
        ...days.map((day, i) => done(`B-7${i}`, day, 5, seventh)),
        active("B-8", "2026-12-21", eighth)
      ),
      "2026-12-23"
    );
    expect(plan.sprints.map((s) => [s.name, s.start, s.end])).toEqual([
      [sixth, "2026-11-23", "2026-12-06"],
      [seventh, "2026-12-07", "2026-12-20"],
      [eighth, "2026-12-21", "2027-01-03"],
    ]);
    // A file with open work only follows their own as well: it had no dates to give.
    const open = ws.plan(jira(active("B-7", "2026-12-08", seventh)), "2026-12-09");
    expect(open.sprints.map((s) => [s.name, s.start])).toEqual([[seventh, "2026-12-07"]]);
  });
});

describe("a sprint that is here under another name", () => {
  it("is known by the stories in it", () => {
    const ws = workspace();
    ws.bring(jira(...FIRST.slice(0, 4)), "2026-12-23");
    ws.sprints = ws.sprints.map((s) =>
      s.name === "PAY Sprint 2" ? { ...s, name: "Sprint 2 - Wallet" } : s
    );
    const plan = ws.bring(jira(...FIRST), "2026-12-23");
    expect(plan.sprints[1]).toMatchObject({
      name: "Sprint 2 - Wallet",
      fileName: "PAY Sprint 2",
      matchedBy: "stories",
    });
    expect(ws.sprints).toHaveLength(3);
    expect(ws.points().slice(0, 2)).toEqual([
      ["PAY Sprint 1", "completed", 10],
      ["Sprint 2 - Wallet", "completed", 10],
    ]);
  });

  const own = (n: number, start: string, end: string, status: Sprint["status"]): Sprint => ({
    id: `own${n}`,
    name: `Sprint ${n}`,
    startDate: start,
    endDate: end,
    pointsPlanned: 10,
    status,
    ...(status === "completed" ? { pointsCompleted: 10 } : {}),
  });
  const OWN = [
    own(1, "2026-11-16", "2026-11-29", "completed"),
    own(2, "2026-11-30", "2026-12-13", "completed"),
    own(3, "2026-12-14", "2026-12-27", "active"),
  ];

  it("is known by its days, so no sprint is counted twice", () => {
    const ws = workspace(OWN);
    const plan = ws.bring(jira(...FIRST), "2026-12-23");
    expect(plan.sprints.map((s) => [s.name, s.fileName, s.matchedBy])).toEqual([
      ["Sprint 1", "PAY Sprint 1", "days"],
      ["Sprint 2", "PAY Sprint 2", "days"],
      ["Sprint 3", "PAY Sprint 3", "days"],
    ]);
    expect(ws.sprints).toHaveLength(3);
    // The team closed them itself: their own numbers stand.
    expect(plan.sprints.map((s) => s.keeps)).toEqual([
      { points: 10 },
      { points: 10 },
      { points: null },
    ]);
  });

  it("is made new when the person says it is another one, and picked when they say which", () => {
    const ws = workspace(OWN);
    const plan = ws.plan(jira(...FIRST), "2026-12-23", {
      same: { "pay sprint 1": "", "pay sprint 2": "own2" },
    });
    expect(plan.sprints.map((s) => [s.name, s.matchedBy])).toEqual([
      ["PAY Sprint 1", undefined],
      ["Sprint 2", "picked"],
      ["Sprint 3", "days"],
    ]);
    expect(plan.sprints[0].overlaps).toMatchObject({ id: "own1", name: "Sprint 1" });
  });

  it("is made new on the person's word, even when its stories and its name are here", () => {
    const ws = workspace();
    ws.bring(jira(...FIRST), "2026-12-23");
    const plan = ws.plan(jira(...FIRST), "2026-12-23", { same: { "pay sprint 2": "" } });
    expect(plan.sprints.map((s) => s.matchedBy)).toEqual(["stories", undefined, "stories"]);
    expect(plan.sprints[1].existingId).toBeUndefined();
  });

  it("isn't taken for another team's on the same days", () => {
    const ws = workspace(OWN.map((s) => ({ ...s, name: `Search ${s.name}` })));
    const plan = ws.plan(jira(...FIRST), "2026-12-23");
    expect(plan.sprints.map((s) => s.existingId)).toEqual([undefined, undefined, undefined]);
    expect(plan.sprints.map((s) => s.overlaps?.name)).toEqual([
      "Search Sprint 1",
      "Search Sprint 2",
      "Search Sprint 3",
    ]);
  });

  it.each([
    ["Team 1", "Team 2"],
    ["PAY Web", "PAY App"],
  ])("isn't %s's on the same days when it is %s's", (first, second) => {
    const file = (team: string, key: string) =>
      jira(...FIRST.map((row) => row.replace("PAY Sprint", `${team} Sprint`).replace(/A-/g, key)));
    const ws = workspace();
    ws.bring(file(first, "A-"), "2026-12-23");
    ws.bring(file(second, "B-"), "2026-12-23");
    // All of the second team's work went into the first one's sprints, 20 points each.
    expect(ws.points()).toEqual(
      [first, second].flatMap((team) => [
        [`${team} Sprint 1`, "completed", 10],
        [`${team} Sprint 2`, "completed", 10],
        [`${team} Sprint 3`, "active", null],
      ])
    );
  });

  it("isn't the other team's where both have sprints here, with finished work or only open", () => {
    const pay = OWN.slice(0, 2).map((s) => ({ ...s, id: `pay-${s.id}`, name: `PAY ${s.name}` }));
    for (const rows of [FIRST, [active("A-5", "2026-12-16", "PAY Sprint 3")]]) {
      const next = (sprints: Sprint[]) =>
        workspace(sprints)
          .plan(jira(...rows), "2026-12-23")
          .sprints.slice(-1)[0];
      expect(next([...OWN, ...pay])).toMatchObject({
        name: "PAY Sprint 3",
        start: "2026-12-14",
        end: "2026-12-27",
        overlaps: { name: "Sprint 3" },
      });
      // With no other sprint of that kind here, it is the one the team planned by hand.
      expect(next([...pay, OWN[2]])).toMatchObject({ name: "Sprint 3", matchedBy: "days" });
    }
  });

  it("isn't last year's sprint of the same name", () => {
    const last = { ...own(1, "2025-11-17", "2025-11-30", "completed"), name: "PAY Sprint 1" };
    const ws = workspace([last]);
    ws.bring(jira(...FIRST.slice(0, 4)), "2026-12-23");
    expect(ws.days()).toEqual([
      ["PAY Sprint 1", "2025-11-17", "2025-11-30"],
      ["PAY Sprint 1 (Nov 2026)", "2026-11-16", "2026-11-29"],
      ["PAY Sprint 2", "2026-11-30", "2026-12-13"],
    ]);
    // Next month it is known by its stories.
    ws.bring(jira(...FIRST.slice(0, 4)), "2027-01-05");
    expect(ws.sprints).toHaveLength(3);
  });

  it("isn't last year's of the same name when only open work is in it yet", () => {
    // Twenty-five two-week sprints of 2026, and the names start again at 1.
    const year = Array.from({ length: 25 }, (_, i) =>
      [3, 8, 10].map((day) =>
        done(
          `A-${i}-${day}`,
          isoFromDayNumber((isoDayNumber("2026-01-05") as number) + i * 14 + day),
          5,
          `Sprint ${i + 1}`
        )
      )
    ).flat();
    const ws = workspace();
    ws.bring(jira(...year), "2026-12-21");
    const plan = ws.bring(
      jira(
        active("A-900", "2027-01-04", "Sprint 1"),
        active("A-901", "2027-01-05", "Sprint 1"),
        waiting("A-902", "Sprint 1")
      ),
      "2027-01-06"
    );
    expect(plan.sprints).toEqual([]);
    expect([ws.story("A-900").sprintId, ws.story("A-901").sprintId]).toEqual([
      undefined,
      undefined,
    ]);
    expect(ws.points()[0]).toEqual(["Sprint 1", "completed", 15]);
    ws.bring(
      jira(
        done("A-900", "2027-01-08", 5, "Sprint 1"),
        done("A-901", "2027-01-12", 3, "Sprint 1"),
        done("A-902", "2027-01-14", 3, "Sprint 1")
      ),
      "2027-01-20"
    );
    expect(ws.points().slice(-1)).toEqual([["Sprint 1 (Jan 2027)", "completed", 11]]);
  });

  it("isn't last year's when nothing in it has begun yet, by when its items were written", () => {
    const written = (row: string, day: string) => row.replace("2026-08-01", day);
    const planned = (...days: string[]) => {
      const ws = workspace([own(2, "2026-01-19", "2026-02-01", "completed")]);
      const rows = days.map((day, i) => written(waiting(`A-${i}`, "Sprint 2"), day));
      ws.bring(jira(...rows), "2027-01-06", { waiting: true });
      return ws.stories.map((s) => (s.sprintHistory ?? []).some((move) => move.carriedOver));
    };
    // One of them could have been in it. Both were carried over out of last January's sprint.
    expect(planned("2025-11-10", "2026-12-28")).toEqual([false, false]);
    // What must stay: work written before it was over is what was left in it.
    expect(planned("2025-11-10", "2026-01-20")).toEqual([true, true]);
    // An old item doesn't outweigh work that began this year.
    const begun = workspace([own(2, "2026-01-19", "2026-02-01", "completed")]);
    const old = written(waiting("A-1", "Sprint 2"), "2025-11-10");
    const plan = begun.plan(jira(active("A-0", "2027-01-05", "Sprint 2"), old), "2027-01-06");
    expect(plan.sprints).toEqual([]);
  });

  it.each([
    ["just after its last day", ["2026-12-29"]],
    ["before that and weeks later", ["2026-12-16", "2027-01-12"]],
  ])("is the one running late, by open work begun %s", (_, began) => {
    const ws = workspace([own(3, "2026-12-14", "2026-12-27", "active")]);
    const plan = ws.plan(
      jira(...began.map((day, i) => active(`B-${i}`, day, "Sprint 3"))),
      "2027-01-13"
    );
    expect(plan.sprints).toMatchObject([{ existingId: "own3", matchedBy: "name" }]);
  });
});

describe("sprints that share a name in the file", () => {
  const HEAD_AZURE =
    "ID,Work Item Type,Title,State,Story Points,Iteration Path,Created Date,Activated Date,Closed Date";
  const row = (id: number, points: number, path: string, closed: string) =>
    `${id},User Story,T${id},Closed,${points},Shop\\${path},2026-08-01,2026-08-20,${closed}`;
  const R3 = [
    row(1, 5, "R3\\Sprint 1", "2026-09-10"),
    row(2, 8, "R3\\Sprint 1", "2026-09-17"),
    row(3, 5, "R3\\Sprint 2", "2026-09-24"),
    row(4, 8, "R3\\Sprint 2", "2026-10-01"),
  ];
  const R4 = [
    row(5, 5, "R4\\Sprint 1", "2026-11-05"),
    row(6, 8, "R4\\Sprint 1", "2026-11-12"),
    row(7, 5, "R4\\Sprint 2", "2026-11-19"),
    row(8, 8, "R4\\Sprint 2", "2026-11-26"),
  ];

  it("are four sprints of 13 points, not two of 26", () => {
    const ws = workspace();
    ws.bring([HEAD_AZURE, ...R3, ...R4].join("\n"), "2026-12-23");
    expect(ws.points()).toEqual([
      ["R3 Sprint 1", "completed", 13],
      ["R3 Sprint 2", "completed", 13],
      ["R4 Sprint 1", "completed", 13],
      ["R4 Sprint 2", "completed", 13],
    ]);
    expect(velocity(ws.sprints)).toMatchObject({ average: 13, count: 3 });
  });

  it("are found again when a later file has one release only, and need no long name", () => {
    const ws = workspace();
    ws.bring([HEAD_AZURE, ...R3, ...R4.slice(0, 2)].join("\n"), "2026-11-16");
    expect(ws.days().map(([name]) => name)).toEqual(["R3 Sprint 1", "Sprint 2", "R4 Sprint 1"]);
    // The next file names it "Sprint 1", and has a story that isn't here yet.
    ws.bring(
      [HEAD_AZURE, row(9, 2, "R4\\Sprint 1", "2026-11-13"), ...R4.slice(2)].join("\n"),
      "2026-12-23"
    );
    expect(ws.points()).toEqual([
      ["R3 Sprint 1", "completed", 13],
      ["Sprint 2", "completed", 13],
      ["R4 Sprint 1", "completed", 15],
      ["R4 Sprint 2", "completed", 13],
    ]);
  });
});

describe("a table without ticket keys", () => {
  const rows = [
    "Title,Started,Done,Points",
    "Login,2026-11-02,2026-11-05,3",
    "Search,2026-11-03,2026-11-10,5",
    "Cart,2026-11-09,2026-11-12,2",
  ];

  it("adds nothing twice, and next month only what is new", () => {
    const ws = workspace();
    ws.bring(rows.join("\n"), "2026-12-23");
    const again = ws.plan(rows.join("\n"), "2026-12-23");
    expect([again.add.length, again.unchanged]).toEqual([0, 3]);
    const next = ws.bring([...rows, "Checkout,2026-12-01,2026-12-04,3"].join("\n"), "2026-12-23");
    expect(next.add.map((i) => i.title)).toEqual(["Checkout"]);
    expect(ws.stories).toHaveLength(4);
  });

  it("finishes the work it saw begin, one story to one row", () => {
    const ws = workspace();
    ws.bring("Title,Started,Done\nLogin,2026-11-02,\nLogin,2026-11-09,", "2026-11-10");
    const plan = ws.bring(
      "Title,Started,Done\nLogin,2026-11-02,2026-11-20\nLogin,2026-11-09,",
      "2026-11-23"
    );
    expect([plan.add.length, plan.update.length, plan.unchanged]).toEqual([0, 1, 1]);
    expect(ws.stories.map((s) => s.status)).toEqual(["done", "in_progress"]);
  });

  it("counts the same title done on another day as other work", () => {
    const ws = workspace();
    ws.bring("Title,Done\nRelease,2026-11-06", "2026-12-23");
    expect(
      ws.plan("Title,Done\nRelease,2026-11-06\nRelease,2026-11-20", "2026-12-23").add
    ).toHaveLength(1);
    // Nor is an open story the one that was done before anybody wrote it here.
    const own = workspace(
      [],
      [{ id: "s", title: "Release", status: "todo", createdAt: "2026-12-20T09:00:00.000Z" }]
    );
    expect(own.plan("Title,Done\nRelease,2026-11-06", "2026-12-23").update).toEqual([]);
  });
});

describe("a start nobody saw", () => {
  it("isn't the day of the import", () => {
    const planned: Story = {
      id: "s2",
      title: "Refund",
      status: "todo",
      ticketKey: "A-2",
      createdAt: "2026-12-01T09:00:00.000Z",
      statusHistory: [{ status: "todo", from: "backlog", at: "2026-12-01T09:00:00.000Z" }],
    };
    const head = "Issue Type,Issue key,Summary,Status,Resolution,Created,Resolved,Story Points";
    const ws = workspace([], [planned]);
    ws.bring(`${head}\nStory,A-2,Refund,In Progress,,2026-12-01,,3`, "2026-12-23");
    expect(ws.story("A-2").status).toBe("in_progress");
    expect(ws.story("A-2").startedAt).toBeUndefined();
    expect(ws.story("A-2").statusHistory?.at(-1)).toMatchObject({ seen: true });
    // Neither here, on the way, …
    expect(storyItems(ws.stories)[0].startedOn).toBeNull();
    ws.bring(`${head}\nStory,A-2,Refund,Done,Done,2026-12-01,2027-01-05,3`, "2027-01-06");
    // … nor as a cycle time of 14 days counted from it.
    expect(ws.story("A-2").status).toBe("done");
    expect(finishedItems(storyItems(ws.stories))).toEqual([]);
  });
});

describe("the same work exported again with a column that was missing", () => {
  it("gets its size, and its sprint the points", () => {
    const ws = workspace();
    ws.bring(
      jira(...FIRST.slice(0, 4).map((row) => row.replace(/,\d+,PAY/, ",,PAY"))),
      "2026-12-23"
    );
    expect(ws.points()).toEqual([
      ["PAY Sprint 1", "completed", null],
      ["PAY Sprint 2", "completed", null],
    ]);
    const plan = ws.bring(jira(...FIRST.slice(0, 4)), "2026-12-23");
    expect(plan.update.map((u) => u.to)).toEqual(["filled", "filled", "filled", "filled"]);
    expect(ws.points()).toEqual([
      ["PAY Sprint 1", "completed", 10],
      ["PAY Sprint 2", "completed", 10],
    ]);
  });

  it("gets its size in the sprint it was finished in here, though it is open again in the next", () => {
    const ws = workspace();
    ws.bring(jira(...FIRST.slice(0, 3), sized(FIRST[3], "")), "2026-12-14");
    expect(ws.points()[1]).toEqual(["PAY Sprint 2", "completed", 5]);
    const next = [FIRST[2], FIRST[4], active("A-4", "2026-12-16", "PAY Sprint 2", "PAY Sprint 3")];
    ws.bring(jira(...next), "2026-12-23");
    expect(ws.story("A-4")).toMatchObject({ status: "done", points: 5 });
    expect(ws.points()[1]).toEqual(["PAY Sprint 2", "completed", 10]);
  });

  it("gets the day it started, and so a cycle time", () => {
    const ws = workspace();
    ws.bring("Title,Done\nLogin,2026-11-05\nSearch,2026-11-10", "2026-12-23");
    expect(finishedItems(storyItems(ws.stories))).toEqual([]);
    ws.bring(
      "Title,Started,Done\nLogin,2026-11-02,2026-11-05\nSearch,2026-11-03,2026-11-10",
      "2026-12-23"
    );
    expect(finishedItems(storyItems(ws.stories)).map((i) => [i.startedOn, i.doneOn])).toEqual([
      ["2026-11-02", "2026-11-05"],
      ["2026-11-03", "2026-11-10"],
    ]);
  });

  it("gives work in progress the start that wasn't in the first file, as the page advises", () => {
    const head = "Issue Type,Issue key,Summary,Status,Resolution,Created,Resolved,Story Points";
    const ws = workspace(
      [],
      [{ id: "s", title: "Refund", status: "todo", ticketKey: "A-2", points: 3 }]
    );
    ws.bring(`${head}\nStory,A-2,Refund,In Progress,,2026-12-01,,3`, "2026-12-21");
    expect(ws.story("A-2").startedAt).toBeUndefined();
    ws.bring(
      `${head},Status Category,Status Category Changed\nStory,A-2,Refund,In Progress,,2026-12-01,,3,In Progress,2026-12-15`,
      "2026-12-22"
    );
    expect(ws.story("A-2").startedAt?.slice(0, 10)).toBe("2026-12-15");
    // On the board and in the flow it has been in progress since then, not since it was seen.
    expect(ws.story("A-2").statusHistory).toEqual([
      { status: "in_progress", from: "todo", at: ws.story("A-2").startedAt },
    ]);
    ws.bring(`${head}\nStory,A-2,Refund,Done,Done,2026-12-01,2026-12-23,3`, "2026-12-24");
    expect(finishedItems(storyItems(ws.stories))[0]).toMatchObject({
      startedOn: "2026-12-15",
      doneOn: "2026-12-23",
    });
  });
});

describe("the time asked for", () => {
  /** A steady team: five 4-point stories in every two-week sprint from Monday 1 September 2025. */
  const steady = () => {
    const start = isoDayNumber("2025-09-01") as number;
    const rows: string[] = [];
    for (let s = 0; s < 34; s++) {
      [3, 7, 9, 10, 11].forEach((d, i) => {
        rows.push(
          done(`P-${s * 5 + i}`, isoFromDayNumber(start + s * 14 + d), 4, `PAY Sprint ${s + 1}`)
        );
      });
    }
    return jira(...rows);
  };

  it.each([
    ["2026-09-24", 28, 3],
    ["2026-06-26", 22, 1],
  ])("takes the sprint %s falls in whole, not with the points after it", (since, first, early) => {
    const ws = workspace();
    const plan = ws.bring(steady(), "2026-12-23", { since });
    expect(plan.sprints[0].name).toBe(`PAY Sprint ${first}`);
    expect(
      ws.sprints.filter((s) => s.status === "completed").map((s) => s.pointsCompleted)
    ).toEqual(ws.sprints.filter((s) => s.status === "completed").map(() => 20));
    expect(plan.early).toBe(early);
  });

  it("doesn't count work that is here already as older work that comes along", () => {
    const ws = workspace();
    ws.bring(steady(), "2026-12-23");
    expect(ws.plan(steady(), "2026-12-23", { since: "2026-09-24" })).toMatchObject({
      add: [],
      early: 0,
    });
  });

  it("takes the newest whole sprints when there is more than one import holds, and says how many are older", () => {
    const rows: string[] = [];
    const start = isoDayNumber("2023-01-02") as number;
    // 100 sprints of 50 finished stories, oldest first.
    for (let s = 0; s < 100; s++) {
      for (let i = 0; i < 50; i++) {
        rows.push(
          done(
            `Q-${s * 50 + i}`,
            isoFromDayNumber(start + s * 14 + (i % 11)),
            1,
            `Q Sprint ${s + 1}`
          )
        );
      }
    }
    const ws = workspace();
    const plan = ws.bring(jira(...rows), "2026-12-23");
    expect(plan.add).toHaveLength(HISTORY_MAX_ITEMS);
    expect(plan.left.overMost).toBe(3000);
    expect([plan.sprints.length, plan.sprints[0].name, plan.sprints.at(-1)?.name]).toEqual([
      40,
      "Q Sprint 61",
      "Q Sprint 100",
    ]);
    expect(new Set(ws.sprints.map((s) => s.pointsCompleted))).toEqual(new Set([50]));
    // The same file again brings the next ones.
    expect(ws.plan(jira(...rows), "2026-12-23").sprints[0].name).toBe("Q Sprint 21");
  });

  it("doesn't take a sprint of last year for the one running now, because an item was left in it", () => {
    const ws = workspace();
    const plan = ws.bring(
      jira(
        ...FIRST,
        active("A-90", "2026-02-02", "PAY Sprint 0"),
        active("A-91", "2026-12-28", "PAY Sprint 4")
      ),
      "2026-12-29"
    );
    expect(plan.sprints.map((s) => s.name)).toEqual([
      "PAY Sprint 1",
      "PAY Sprint 2",
      "PAY Sprint 3",
      "PAY Sprint 4",
    ]);
    expect(ws.days().at(-1)).toEqual(["PAY Sprint 4", "2026-12-28", "2027-01-10"]);
    expect(ws.story("A-90").sprintId).toBeUndefined();
  });
});

describe("two teams in one file", () => {
  it("are dated each on their own", () => {
    const rows: string[] = [];
    const start = isoDayNumber("2026-09-28") as number;
    for (let s = 0; s < 6; s++) {
      for (const d of [3, 8, 10, 11]) {
        rows.push(
          done(`P-${s}-${d}`, isoFromDayNumber(start + s * 14 + d), 3, `Pay Sprint ${s + 1}`)
        );
        rows.push(
          done(`S-${s}-${d}`, isoFromDayNumber(start + s * 14 + d), 5, `Search Sprint ${s + 1}`)
        );
      }
    }
    const ws = workspace();
    const plan = ws.bring(jira(...rows), "2026-12-23");
    expect(plan.lengthDays).toBe(14);
    expect(ws.days().filter(([name]) => String(name).endsWith(" 1"))).toEqual([
      ["Pay Sprint 1", "2026-09-28", "2026-10-11"],
      ["Search Sprint 1", "2026-09-28", "2026-10-11"],
    ]);
  });
});
