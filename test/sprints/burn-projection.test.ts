import { describe, expect, it } from "vitest";
import type { Sprint, SprintSeries, Story } from "@/lib/stores/workspace-types";
import { noDay } from "@/app/(tools)/burndown/markdown";
import { burndownTiles } from "@/app/(tools)/burndown/tiles";
import { burnupTiles } from "@/app/(tools)/burnup/tiles";
import { burnSeries, burnStatus } from "@/lib/sprints/burn";
import { DEFAULT_CALENDAR } from "@/lib/sprints/calendar";
import { averageVelocity, completedSprints, hubTiles } from "@/lib/sprints/hub-view";
import { noProjectionYet, projectFinish, sprintStatus, stalledFor } from "@/lib/sprints/metrics";
import { sprintRisk } from "@/lib/sprints/risk";

/**
 * A finish day is where the pace so far leads from today, never a place on
 * a line that has already been passed. Read on Thursday 17 December, a
 * sprint with 3 of 40 points left and nothing finished for six working
 * days was told "at this pace it finishes on day 9, inside the sprint":
 * yesterday.
 */

const SPRINT: Sprint = {
  id: "s",
  name: "Sprint 9",
  startDate: "2026-12-07", // Monday
  endDate: "2026-12-18", // Friday
  pointsPlanned: 40,
  status: "active",
};

/** One reading each working day from the Monday, as calendar days. */
function log(values: number[], key: "remaining" | "completed"): SprintSeries {
  const days = values.map((v, i) => ({ day: i + 2 * Math.floor(i / 5), [key]: v }));
  return { id: "s", days } as SprintSeries;
}

function read(values: number[], key: "remaining" | "completed" = "remaining") {
  const series = log(values, key);
  const day = series.days?.[values.length - 1]?.day ?? 0;
  const today = `2026-12-${String(7 + day).padStart(2, "0")}`;
  const burn = burnSeries({
    sprint: SPRINT,
    series,
    stories: [],
    calendar: DEFAULT_CALENDAR,
    today,
  });
  return { burn, status: burnStatus(burn, SPRINT), series, today };
}

const STALLED = [40, 4, 3, 3, 3, 3, 3, 3, 3];
const STALLED_HIGHER = [40, 20, 8, 7, 7, 7, 7, 7, 7];

describe("projectFinish", () => {
  it("carries the pace on from the latest reading", () => {
    // A straight burn reads as it always did.
    expect(projectFinish([40, 36, 32, 28])).toBe(10);
    expect(projectFinish([0, 5, 10], { target: 30 })).toBe(6);
  });

  it("never names a day that has passed while points are left", () => {
    // The fitted line met 0 on day 2.9; one point was still open on day 3.
    expect(projectFinish([100, 60, 20, 1])).toBe(3.1);
    let seed = 7;
    const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    for (let i = 0; i < 2000; i++) {
      const values = [30 + Math.floor(next() * 40)];
      const n = 2 + Math.floor(next() * 9);
      while (values.length < n) {
        const burned = next() < 0.4 ? 0 : Math.floor(next() * 14);
        values.push(Math.max(1, values[values.length - 1] - burned));
      }
      const day = projectFinish(values);
      if (day !== null) expect(day, JSON.stringify(values)).toBeGreaterThan(values.length - 1);
    }
  });

  it("names none once nothing has moved for three days and half the time so far", () => {
    expect(stalledFor(STALLED)).toBe(6);
    expect(projectFinish(STALLED)).toBeNull();
    expect(projectFinish(STALLED_HIGHER)).toBeNull();
    // The same sprint as points done, against its scope.
    expect(projectFinish([0, 36, 37, 37, 37, 37, 37, 37, 37], { target: 40 })).toBeNull();
    // Two quiet days, or three in a longer run, are a pause and not a stall.
    expect(stalledFor([40, 30, 20, 20, 20])).toBeNull();
    expect(stalledFor([40, 36, 32, 28, 24, 20, 20, 20, 20])).toBeNull();
    // Never moved is "no trend", and all done is done.
    expect(stalledFor([40, 40, 40, 40, 40])).toBeNull();
    expect(stalledFor([40, 0, 0, 0, 0])).toBeNull();
  });

  it("waits for as many days as any other forecast takes", () => {
    const at = (values: number[]) => values.map((y, x) => ({ x, y }));
    expect(noProjectionYet(at([40, 32]))).toMatchObject({ why: "early", days: 2 });
    expect(noProjectionYet(at([40, 32, 30]))).toMatchObject({ why: "early", days: 1 });
    expect(noProjectionYet(at([40, 32, 30, 25]))).toBeNull();
    // A weekend's readings are one working day, not three.
    expect(
      noProjectionYet([
        { x: 0, y: 40 },
        { x: 1, y: 32 },
        { x: 1, y: 32 },
        { x: 1, y: 32 },
      ])
    ).toMatchObject({ why: "early", days: 2 });
  });
});

describe.each([
  ["3 points left, nothing finished for six working days", STALLED, 6, 3],
  ["7 points left, nothing finished for five", STALLED_HIGHER, 5, 7],
])("a stalled sprint: %s", (_name, values, days, left) => {
  const { burn, status, series } = read(values);

  it("gives no finish day and says how long nothing has been finished", () => {
    expect(status.projectedFinishDay).toBeNull();
    expect(status.willFinishOnTime).toBeNull();
    expect(status.verdict).toContain(
      `; nothing has been finished for ${days} working days, so there's no pace to project from.`
    );
    expect(status.verdict).not.toMatch(/finishes/);
  });

  it("says so on both charts' tiles, in the export and on the hub", () => {
    for (const tiles of [
      burndownTiles(SPRINT, burn, status),
      burnupTiles(SPRINT, burn, status),
      hubTiles(
        SPRINT,
        sprintStatus(SPRINT, series, { calendar: DEFAULT_CALENDAR }),
        averageVelocity(completedSprints([]))
      ),
    ]) {
      expect(tiles.find((t) => t.id === "finish" || t.id === "meet")).toMatchObject({
        value: "Stalled",
        hint: `Nothing finished for ${days} working days`,
        tone: "warning",
      });
    }
    expect(noDay(burn, status)).toBe(`Stalled (nothing finished for ${days} working days)`);
  });

  it("puts the goal at risk, though the points left are under the ideal line", () => {
    const risk = sprintRisk({
      sprint: SPRINT,
      burn,
      status,
      blockedStories: 0,
      impediments: { open: 0, severe: 0, critical: 0, escalated: 0, overdue: 0 },
    });
    expect(risk.level).toBe("at_risk");
    expect(risk.reasons[0].text).toBe(
      `Nothing has been finished for ${days} working days, with ${left} points still to do.`
    );
  });
});

describe("the first days of a sprint", () => {
  it("names no finish day from one or two days' burn", () => {
    // Read "finishes on day 5, inside the sprint".
    const { burn, status } = read([40, 32]);
    expect(status.projectedFinishDay).toBeNull();
    expect(status.verdict).toMatch(/too early to project a finish \(2 more working days to go\)/);
    expect(burndownTiles(SPRINT, burn, status).find((t) => t.id === "finish")).toMatchObject({
      value: "Too early to say",
      hint: "Needs 2 more working days",
      empty: true,
    });
    // The pace against the ideal line is a fact, and is still there.
    expect(status.gapLabel).toBe("Ahead by 3.6 points");
  });

  it("names one from the fourth day on", () => {
    const { status } = read([40, 32, 30, 25]);
    expect(status.noProjection).toBeNull();
    // 25 left on day 3 at about 5 a working day: Thursday the 17th.
    expect(status.verdict).toMatch(/at this pace it finishes on day 10, inside the sprint\.$/);
  });
});

/**
 * Ten 4-point stories, one finished every working day and the last on the
 * last day: the plan, kept. The weekend and today's unfinished hours were
 * read as days without progress, so every morning of it said the sprint
 * would be late, and the goal check said "At risk".
 */
describe("a team that finishes the same amount every working day", () => {
  const WORKDAYS = [0, 1, 2, 3, 4, 7, 8, 9, 10, 11];
  const iso = (day: number) => `2026-12-${String(7 + day).padStart(2, "0")}`;
  const NO_IMPEDIMENTS = { open: 0, severe: 0, critical: 0, escalated: 0, overdue: 0 };

  function board(now: number, evening: boolean): Story[] {
    return WORKDAYS.map((day, i) => {
      const done = day < now || (evening && day === now);
      return {
        id: `st${i}`,
        title: `Story ${i}`,
        points: 4,
        sprintId: "s",
        status: done ? "done" : "todo",
        ...(done ? { doneAt: new Date(2026, 11, 7 + day, 16).toISOString() } : {}),
      } as Story;
    });
  }

  function readBoard(sprint: Sprint, now: number, evening: boolean) {
    const today = iso(now);
    const burn = burnSeries({
      sprint,
      series: undefined,
      stories: board(now, evening),
      calendar: DEFAULT_CALENDAR,
      today,
    });
    const status = burnStatus(burn, sprint);
    const risk = sprintRisk({
      sprint,
      burn,
      status,
      blockedStories: 0,
      impediments: NO_IMPEDIMENTS,
    });
    return { status, risk };
  }

  const DAYS = [3, 4, 7, 8, 9, 10, 11];

  it.each(DAYS)("is told on day %i that it finishes on the last day", (now) => {
    for (const evening of [false, true]) {
      if (evening && now === 11) continue; // all done by then
      const { status, risk } = readBoard(SPRINT, now, evening);
      expect(status.projectedFinishDay, evening ? "evening" : "morning").toBe(11);
      expect(status.projectedMeetDay).toBe(11);
      expect(status.willFinishOnTime).toBe(true);
      expect(risk.level).not.toBe("at_risk");
    }
  });

  it("is told the same when the sprint runs to the Monday after", () => {
    // The last work is done on Friday the 18th, day 11 of 14. On the ideal
    // line, this read "finishes on day 17, 3 days late".
    const sprint = { ...SPRINT, endDate: "2026-12-21" };
    for (const now of DAYS) {
      const { status } = readBoard(sprint, now, false);
      expect(status.projectedFinishDay, `day ${now}`).toBe(11);
      expect(status.gapLabel, `day ${now}`).toBe("On the ideal line");
    }
  });

  it("reads the typed log the same way: the number each day starts with", () => {
    const { status } = read([40, 36, 32, 28, 24, 20, 16]);
    expect(status.projectedFinishDay).toBe(11);
    expect(status.willFinishOnTime).toBe(true);
  });

  it("a day's work done today leaves the finish where it was, and more brings it closer", () => {
    const week = [40, 36, 32, 28].map((y, x) => ({ x, y }));
    expect(projectFinish(week, { from: { x: 3, y: 28 } })).toBe(10);
    expect(projectFinish(week, { from: { x: 3, y: 24 } })).toBe(10);
    expect(projectFinish(week, { from: { x: 3, y: 26 } })).toBe(10);
    expect(projectFinish(week, { from: { x: 3, y: 16 } })).toBe(8);
  });

  it("one working day over is a watch, not at risk", () => {
    // 4 points more than the plan holds: the Monday after.
    const over = readBoard(SPRINT, 8, false);
    expect(over.risk.level).not.toBe("at_risk");
    const more = [...board(8, false), { ...board(8, false)[9], id: "extra" }] as Story[];
    const muchMore = [...more, { ...more[9], id: "extra-2" }, { ...more[9], id: "extra-3" }];
    const levelOf = (stories: Story[]) => {
      const burn = burnSeries({
        sprint: SPRINT,
        series: undefined,
        stories,
        calendar: DEFAULT_CALENDAR,
        today: iso(8),
      });
      const status = burnStatus(burn, SPRINT);
      const risk = sprintRisk({
        sprint: SPRINT,
        burn,
        status,
        blockedStories: 0,
        impediments: NO_IMPEDIMENTS,
      });
      return [status.projectedFinishDay, risk.reasons.find((r) => r.id === "finish-late")?.level];
    };
    expect(levelOf(more)).toEqual([14, "watch"]);
    expect(levelOf(muchMore)).toEqual([16, "at_risk"]);
  });
});

describe("Burnup", () => {
  it("gives no day for meeting the scope once nothing is being finished", () => {
    // Read "the work meets the scope on day 9, inside the sprint", on day 10.
    const { status } = read([0, 36, 37, 37, 37, 37, 37, 37, 37], "completed");
    expect(status.projectedMeetDay).toBeNull();
    expect(status.scopeVerdict).toMatch(/nothing has been finished for 6 working days/);
  });
});
